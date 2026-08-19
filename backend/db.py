import os
import urllib.parse
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from security import validate_runtime_config

load_dotenv()


def _resolve_database_url() -> str:
    db_url = os.getenv("DATABASE_URL", "").strip()
    if db_url:
        return db_url

    db_host = os.getenv("DB_HOST", "").strip()
    db_port = os.getenv("DB_PORT", "5432")
    db_user = os.getenv("DB_USER", "").strip()
    db_name = os.getenv("DB_NAME", "").strip()
    db_password = os.getenv("DB_PASSWORD", "").strip()

    environment = os.getenv("ENVIRONMENT", "development").lower()
    is_prod = environment in {"prod", "production", "live"}

    if db_host and db_user and db_name and db_password:
        db_pass = urllib.parse.quote_plus(db_password)
        return f"postgresql://{db_user}:{db_pass}@{db_host}:{db_port}/{db_name}?sslmode=require"

    if is_prod:
        raise ValueError("Production requires DATABASE_URL or DB_HOST/DB_USER/DB_NAME/DB_PASSWORD")

    return "sqlite:///./skillpilot_dev.db"


validate_runtime_config()
db_url = _resolve_database_url()
engine = create_engine(db_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    """FastAPI dependency: one SQLAlchemy session per request, then close."""
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()
