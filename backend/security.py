"""
JWT (python-jose) and password hashing (passlib + bcrypt).

Flow:
1. Registration / login verify credentials, then `create_access_token` builds a JWT.
2. Protected routes use `HTTPBearer` + `get_current_user_email` to read `sub` from the token.
3. `deps.get_current_user` loads the full SQLAlchemy `User` row for that email.

- Access tokens include `sub` (email, standard JWT claim) and `username`.
- Passwords are never stored in plain text; OAuth users have `password=None` in the DB.
"""
import json
import logging
import os
import time
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext

load_dotenv()

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
logger = logging.getLogger("skillpilot.security")
JWT_SECRET = os.getenv("JWT_SECRET", "").strip()
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "10080"))  # 7 days


def _is_production_environment() -> bool:
    return os.getenv("ENVIRONMENT", "development").lower() in {"prod", "production", "live"}


def _google_oauth_credentials_present() -> bool:
    env_client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    env_client_secret = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
    if env_client_id and env_client_secret:
        return True

    explicit_json = os.getenv("GOOGLE_OAUTH_CLIENT_JSON", "").strip()
    candidates: list[Path] = []
    if explicit_json:
        candidates.append(Path(explicit_json))
    backend_dir = Path(__file__).resolve().parent
    candidates.extend(sorted(backend_dir.glob("client_secret*.json")))

    for path in candidates:
        if not path.is_file():
            continue
        try:
            with path.open(encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, json.JSONDecodeError):
            continue
        web = data.get("web") or data.get("installed")
        if not isinstance(web, dict):
            continue
        client_id = str(web.get("client_id", "")).strip()
        client_secret = str(web.get("client_secret", "")).strip()
        if client_id and client_secret:
            return True
    return False


def validate_runtime_config() -> str:
    """Validate required runtime config and return the DB mode for the current environment."""
    environment = os.getenv("ENVIRONMENT", "development").lower()
    is_prod = environment in {"prod", "production", "live"}

    missing: list[str] = []
    if not JWT_SECRET:
        if is_prod:
            missing.append("JWT_SECRET")
        else:
            globals()["JWT_SECRET"] = "dev-secret-change-in-production"

    database_url = os.getenv("DATABASE_URL", "").strip()
    db_host = os.getenv("DB_HOST", "").strip()
    db_user = os.getenv("DB_USER", "").strip()
    db_name = os.getenv("DB_NAME", "").strip()
    db_password = os.getenv("DB_PASSWORD", "").strip()
    db_vars_present = bool(db_host and db_user and db_name and db_password)
    if is_prod and not database_url and not db_vars_present:
        missing.append("DATABASE_URL or DB_HOST/DB_USER/DB_NAME/DB_PASSWORD")

    if is_prod and not _google_oauth_credentials_present():
        missing.append("Google OAuth credentials")

    if missing:
        raise ValueError(f"Missing required configuration: {', '.join(missing)}")

    if database_url:
        return "postgresql"
    if is_prod:
        return "postgresql"
    return "sqlite"


if not JWT_SECRET:
    if _is_production_environment():
        raise RuntimeError("JWT_SECRET must be configured in the environment for production safety")
    JWT_SECRET = "dev-secret-change-in-production"

# passlib: bcrypt backend (replaces storing plain text; compatible with common bcrypt hashes)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

http_bearer = HTTPBearer(auto_error=False)


# ---------------------------------------------------------------------------
# Passwords (passlib)
# ---------------------------------------------------------------------------
def hash_password(plain: str) -> str:
    """Hash a plaintext password for storage (bcrypt via passlib)."""
    return pwd_context.hash(plain)


def verify_password(plain: str, hashed: str | None) -> bool:
    """Verify plaintext against stored hash; False if user has no password (OAuth-only)."""
    if not hashed:
        return False
    return pwd_context.verify(plain, hashed)


def _mask_email(email: str | None) -> str | None:
    if not email:
        return None
    value = str(email).strip()
    if "@" not in value:
        return "***"
    local, _, domain = value.partition("@")
    if not local:
        return f"***@{domain}"
    return f"{local[:2]}***@{domain}"


def log_security_event(
    event: str,
    *,
    user_id: int | None = None,
    email: str | None = None,
    provider: str | None = None,
    detail: str | None = None,
) -> None:
    """Emit security-relevant events without exposing secrets or full personal data."""
    safe_detail = None
    if detail:
        lowered = str(detail).lower()
        if any(token in lowered for token in {"password", "token", "secret", "authorization", "bearer"}):
            safe_detail = "redacted"
        else:
            safe_detail = str(detail)

    level = "warning" if event.endswith("_failed") else "info"
    getattr(logger, level)(
        "security_event event=%s user_id=%s provider=%s email=%s detail=%s",
        event,
        user_id if user_id is not None else "-",
        provider or "-",
        _mask_email(email) or "-",
        safe_detail or "-",
    )


# ---------------------------------------------------------------------------
# JWT (python-jose)
# ---------------------------------------------------------------------------
def create_access_token(
    *, subject_email: str, username: str, user_id: int | None = None
) -> str:
    """Build a signed JWT; `sub` is the standard claim for the subject (email here)."""
    exp = int(time.time()) + ACCESS_TOKEN_EXPIRE_MINUTES * 60
    payload = {
        "sub": subject_email,
        "username": username,
        "exp": exp,
    }
    if user_id is not None:
        payload["user_id"] = user_id
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate JWT signature and expiry."""
    return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])


# ---------------------------------------------------------------------------
# FastAPI dependencies
# ---------------------------------------------------------------------------
def get_current_user_email(
    creds: HTTPAuthorizationCredentials | None = Depends(http_bearer),
) -> str:
    """Return the authenticated user's email from the Bearer JWT (`sub`)."""
    if not creds or creds.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = decode_access_token(creds.credentials)
        sub = payload.get("sub")
        if not sub or not isinstance(sub, str):
            raise HTTPException(status_code=401, detail="Invalid token")
        return sub
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
