"""
One-shot SQL migrations for evolving the schema without Alembic.

Execution order (see `main.lifespan`):
1. `Base.metadata.create_all` creates `users` and related tables from ORM.
2. This module runs raw SQL that is safe to repeat:
   - Add `preferred_study_method` to `user_onboarding` if missing.
   - If legacy table `Login_credential` exists, copy rows into `users` (provider=local).
     Usernames are `full_name` + `_` + first 8 chars of md5(email) so duplicates like two
     "Shivani" rows do not violate `ix_users_username`.
   - Drop/recreate `user_onboarding` FK so `email` references `users.email` (not the legacy table).
"""
from sqlalchemy import text
from sqlalchemy.engine import Engine


def run_auth_migrations(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE user_onboarding ADD COLUMN IF NOT EXISTS preferred_study_method VARCHAR(32)"
            )
        )
        
        # User settings
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS bio VARCHAR(1000)"))
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(1000)"))
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS theme VARCHAR(32) DEFAULT 'light'"))
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_enabled INTEGER DEFAULT 1"))
        
        # Add new columns to user_tasks for robust resource mapping
        conn.execute(text("ALTER TABLE user_tasks ADD COLUMN IF NOT EXISTS subtopic_id VARCHAR(255)"))
        conn.execute(text("ALTER TABLE user_tasks ADD COLUMN IF NOT EXISTS domain VARCHAR(255)"))
        conn.execute(text("ALTER TABLE user_tasks ADD COLUMN IF NOT EXISTS level VARCHAR(255)"))
        conn.execute(text("ALTER TABLE user_tasks ADD COLUMN IF NOT EXISTS learning_type VARCHAR(255)"))

        # Legacy table name from previous SQLAlchemy model
        legacy_exists = conn.execute(
            text(
                """
                SELECT EXISTS (
                    SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_name = 'Login_credential'
                )
                """
            )
        ).scalar()

        if legacy_exists:
            conn.execute(
                text(
                    """
                    INSERT INTO users (email, username, password, provider)
                    SELECT lc.email,
                           LEFT(
                               COALESCE(
                                   NULLIF(TRIM(lc.full_name), ''),
                                   split_part(lc.email::text, '@', 1)
                               )
                               || '_' || SUBSTRING(MD5(lc.email::text) FROM 1 FOR 8),
                               255
                           ),
                           lc.password,
                           'local'
                    FROM "Login_credential" AS lc
                    ON CONFLICT (email) DO NOTHING
                    """
                )
            )

        # Repoint user_onboarding to users.email (idempotent if already correct)
        conn.execute(text("ALTER TABLE user_onboarding DROP CONSTRAINT IF EXISTS user_onboarding_email_fkey"))
        conn.execute(
            text(
                """
                ALTER TABLE user_onboarding
                ADD CONSTRAINT user_onboarding_email_fkey
                FOREIGN KEY (email) REFERENCES users (email) ON DELETE CASCADE
                """
            )
        )

        # ---------------------------------------------------------------
        # TodayPlan ↔ Task synchronization tables (Rule 1–7)
        # ---------------------------------------------------------------
        # Create today_plans table if it doesn't exist
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS today_plans (
                    id SERIAL PRIMARY KEY,
                    user_email VARCHAR(320) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
                    topic_id VARCHAR(255) NOT NULL,
                    topic_name VARCHAR(500) NOT NULL DEFAULT 'General',
                    plan_date DATE NOT NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'active',
                    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
                    archived_at TIMESTAMP
                )
                """
            )
        )
        # Index for fast lookup by user + date
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_today_plans_user_date "
                "ON today_plans (user_email, plan_date)"
            )
        )

        # Add plan_id and topic_id columns to user_tasks
        conn.execute(
            text("ALTER TABLE user_tasks ADD COLUMN IF NOT EXISTS plan_id INTEGER")
        )
        conn.execute(
            text("ALTER TABLE user_tasks ADD COLUMN IF NOT EXISTS topic_id VARCHAR(255)")
        )

        # Add FK constraint for plan_id → today_plans.id (idempotent)
        conn.execute(
            text(
                "ALTER TABLE user_tasks DROP CONSTRAINT IF EXISTS fk_user_tasks_plan_id"
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE user_tasks
                ADD CONSTRAINT fk_user_tasks_plan_id
                FOREIGN KEY (plan_id) REFERENCES today_plans (id) ON DELETE SET NULL
                """
            )
        )
        
        # Index for plan_id lookups
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_user_tasks_plan_id "
                "ON user_tasks (plan_id)"
            )
        )
        
        conn.execute(
            text("ALTER TABLE user_tasks ADD COLUMN IF NOT EXISTS assigned_date DATE")
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_user_tasks_assigned_date "
                "ON user_tasks (user_email, assigned_date)"
            )
        )

        # ---------------------------------------------------------------
        # OTP persistence (replaces volatile in-memory _otp_store dict)
        # ---------------------------------------------------------------
        # No FK to users.email: signup OTP is issued BEFORE the user row
        # is created, so a FK would violate referential integrity.
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS otp_records (
                    email       VARCHAR(320) NOT NULL,
                    purpose     VARCHAR(32)  NOT NULL DEFAULT 'signup',
                    otp_code    VARCHAR(10)  NOT NULL,
                    otp_expiry  FLOAT        NOT NULL,
                    attempts    INTEGER      NOT NULL DEFAULT 0,
                    created_at  TIMESTAMP    NOT NULL DEFAULT NOW(),
                    PRIMARY KEY (email, purpose)
                )
                """
            )
        )
        # Add attempts column to existing tables that predate this migration
        conn.execute(
            text(
                "ALTER TABLE otp_records ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0"
            )
        )
        # Migrate from single-column PK to composite PK (email, purpose).
        # This is safe because we drop + recreate only if it's still the old single PK.
        # We check via information_schema whether purpose is already a PK column.
        purpose_is_pk = conn.execute(
            text(
                """
                SELECT COUNT(*) FROM information_schema.key_column_usage
                WHERE table_name = 'otp_records'
                  AND constraint_name LIKE '%pkey%'
                  AND column_name = 'purpose'
                """
            )
        ).scalar()
        if not purpose_is_pk:
            # Drop and recreate the primary key to make it composite
            conn.execute(text("ALTER TABLE otp_records DROP CONSTRAINT IF EXISTS otp_records_pkey"))
            conn.execute(text("ALTER TABLE otp_records ADD PRIMARY KEY (email, purpose)"))
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_otp_records_expiry "
                "ON otp_records (otp_expiry)"
            )
        )
        # Purge all already-expired OTP rows on startup (safe house-keeping)
        conn.execute(
            text(f"DELETE FROM otp_records WHERE otp_expiry < {__import__('time').time()}")
        )

        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS streak_history (
                    id          SERIAL       PRIMARY KEY,
                    user_email  VARCHAR(320) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
                    date        DATE         NOT NULL,
                    completed   INTEGER      NOT NULL DEFAULT 1,
                    created_at  TIMESTAMP    NOT NULL DEFAULT NOW(),
                    UNIQUE(user_email, date)
                )
                """
            )
        )

        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS reflections (
                    id          SERIAL       PRIMARY KEY,
                    user_email  VARCHAR(320) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
                    content     VARCHAR(2000) NOT NULL,
                    ai_feedback VARCHAR(2000),
                    created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
                )
                """
            )
        )
