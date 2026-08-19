from datetime import date, datetime

from sqlalchemy import JSON, UniqueConstraint, Date, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class User(Base):
    """
    Application user: local (email + password) or Google OAuth.
    Google accounts have password=NULL and provider='google'.
    """

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    username: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password: Mapped[str | None] = mapped_column(String(255), nullable=True)
    provider: Mapped[str] = mapped_column(String(32), nullable=False, default="local")
    bio: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    theme: Mapped[str | None] = mapped_column(String(32), nullable=True, default="light")
    notifications_enabled: Mapped[bool] = mapped_column(Integer, nullable=False, default=1)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="UTC")
    preferences: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class UserOnboarding(Base):
    """Learning preferences collected after signup; one row per user (email)."""

    __tablename__ = "user_onboarding"

    email: Mapped[str] = mapped_column(
        String(320),
        ForeignKey("users.email", ondelete="CASCADE"),
        primary_key=True,
    )
    domain: Mapped[str | None] = mapped_column(String, nullable=True)
    skill_level: Mapped[str | None] = mapped_column(String, nullable=True)
    duration_months: Mapped[int] = mapped_column(Integer, nullable=False, default=6)
    goal: Mapped[str] = mapped_column(String, nullable=False, default="Placement")
    hours_per_day: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    days_per_week: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    constraints: Mapped[list | None] = mapped_column(JSON, nullable=True)
    preferred_study_method: Mapped[str | None] = mapped_column(String(32), nullable=True)


class TodayPlan(Base):
    """A daily plan linked to a specific topic for a user."""

    __tablename__ = "today_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_email: Mapped[str] = mapped_column(
        String(320),
        ForeignKey("users.email", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[str] = mapped_column(String(255), nullable=False)
    topic_name: Mapped[str] = mapped_column(String(500), nullable=False, default="General")
    plan_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # relationship
    tasks: Mapped[list["UserTask"]] = relationship("UserTask", back_populates="plan", lazy="selectin")


class UserTask(Base):
    """A learning task belonging to a user, synced with the dashboard."""

    __tablename__ = "user_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_email: Mapped[str] = mapped_column(
        String(320),
        ForeignKey("users.email", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    plan_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("today_plans.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    topic_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    topic: Mapped[str] = mapped_column(String(255), nullable=False, default="General")
    subtopic_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    domain: Mapped[str | None] = mapped_column(String(255), nullable=True)
    level: Mapped[str | None] = mapped_column(String(255), nullable=True)
    learning_type: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    time_estimate: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    priority: Mapped[str] = mapped_column(String(32), nullable=False, default="medium")
    progress_spent: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    resources: Mapped[list | None] = mapped_column(JSON, nullable=True)
    completed_steps: Mapped[list | None] = mapped_column(JSON, nullable=True)
    tips: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )
    assigned_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)

    # relationship
    plan: Mapped["TodayPlan | None"] = relationship("TodayPlan", back_populates="tasks")


class DashboardState(Base):
    """User persistent dashboard state."""

    __tablename__ = "dashboard_state"

    email: Mapped[str] = mapped_column(
        String(320),
        ForeignKey("users.email", ondelete="CASCADE"),
        primary_key=True,
    )
    streak_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    focus_time_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    consistency_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    burnout_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class OtpRecord(Base):
    """
    Persistent OTP storage — replaces the volatile in-memory ``_otp_store`` dict.

    One row per (email, purpose) composite primary key. Callers must DELETE
    the row after a successful verification to prevent replay. Expired rows are
    also safe to overwrite (upsert = DELETE + INSERT).

    ``purpose`` discriminates between the two OTP flows:
      - ``'signup'``          — email-verification before account creation.
      - ``'forgot_password'`` — password-reset flow.

    ``attempts`` counts failed verifications. Requests are rejected after
    OTP_MAX_ATTEMPTS to prevent brute-force attacks.
    """

    __tablename__ = "otp_records"

    email: Mapped[str] = mapped_column(
        String(320),
        primary_key=True,
        nullable=False,
        index=True,
        comment="The email address this OTP was issued for",
    )
    purpose: Mapped[str] = mapped_column(
        String(32),
        primary_key=True,
        nullable=False,
        default="signup",
        comment="'signup' or 'forgot_password'",
    )
    otp_code: Mapped[str] = mapped_column(String(10), nullable=False)
    # Unix timestamp (float) when the OTP expires
    otp_expiry: Mapped[float] = mapped_column(Float, nullable=False)
    attempts: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        comment="Number of failed verification attempts for this OTP",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )


class Reflection(Base):
    """Stores user daily/weekly reflection journal entries."""
    __tablename__ = "reflections"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_email: Mapped[str] = mapped_column(
        String(320), ForeignKey("users.email", ondelete="CASCADE"), index=True
    )
    content: Mapped[str] = mapped_column(String(5000), nullable=False)
    ai_feedback: Mapped[str | None] = mapped_column(String(5000), nullable=True)
    ai_cache: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class StreakHistory(Base):
    """Logs daily completion status for the streak system."""
    __tablename__ = "streak_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_email: Mapped[str] = mapped_column(
        String(320), ForeignKey("users.email", ondelete="CASCADE"), index=True
    )
    date: Mapped[date] = mapped_column(Date, nullable=False)
    completed: Mapped[bool] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )

    __table_args__ = (UniqueConstraint("user_email", "date"),)
