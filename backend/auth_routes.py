"""
Authentication routes: local email/password and Google ID token.

Endpoints (each mounted under `/auth` and `/api/v1/auth`):
- POST .../login   — email + password → JWT (provider must be `local`).
- POST .../register — create local user, hash password with passlib/bcrypt.
- POST .../google  — verify Google ID token (audience = Google OAuth client id), upsert user.

Google client id resolution (first match wins):
1. Environment variable `GOOGLE_CLIENT_ID`.
2. JSON file from `GOOGLE_OAUTH_CLIENT_JSON` (path to downloaded client_secret*.json).
3. Any `client_secret*.json` in the backend package directory.

Google path:
1. `verify_oauth2_token` checks signature, `exp`, and `aud`.
2. Require a verified email when Google sends `email_verified`.
3. If the row exists, issue JWT; else insert `provider='google'`, `password=NULL`.
"""
import json
import os
import random
import smtplib
import time
from email.mime.text import MIMEText
from pathlib import Path

import requests

from dotenv import load_dotenv

load_dotenv()


from fastapi import APIRouter, Depends, HTTPException
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy.orm import Session

from db import get_db
from db_table import OtpRecord, User
from deps import get_current_user
from models import AuthResponse, GoogleTokenBody, LoginBody, RegisterBody, UserPublic, SendOTPBody, VerifyOTPBody, ForgotPasswordOTPBody, ResetPasswordBody, ChangePassword
from security import create_access_token, hash_password, log_security_event, verify_password

router = APIRouter(tags=["Authentication"])

_json_client_id_cache: str | None = None

# Maximum wrong attempts allowed before the OTP is locked (brute-force guard)
OTP_MAX_ATTEMPTS = 5


def _purge_expired_otps(db: Session) -> None:
    """Delete all OTP rows whose expiry has passed. Called opportunistically on every send."""
    db.query(OtpRecord).filter(OtpRecord.otp_expiry < time.time()).delete()
    db.commit()


def send_otp_email(email: str, otp: str):
    sender = os.getenv("EMAIL_USER", "").strip()
    password = os.getenv("EMAIL_PASS", "").strip()
    if not sender or not password:
        raise ValueError("SMTP credentials (EMAIL_USER, EMAIL_PASS) not configured")

    msg = MIMEText(f"Your verification code is: {otp}")
    msg["Subject"] = "Your SkillPilot Verification Code"
    msg["From"] = sender
    msg["To"] = email

    with smtplib.SMTP("smtp.gmail.com", 587) as server:
        server.starttls()
        server.login(sender, password)
        server.send_message(msg)



def _google_credentials_from_json(path: Path) -> dict:
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}
    web = data.get("web") or data.get("installed")
    if not isinstance(web, dict):
        return {}
    return web

def get_google_client_secret() -> str:
    env = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
    if env:
        return env
    backend_dir = Path(__file__).resolve().parent
    explicit = os.getenv("GOOGLE_OAUTH_CLIENT_JSON", "").strip()
    candidates: list[Path] = []
    if explicit:
        candidates.append(Path(explicit))
    candidates.extend(sorted(backend_dir.glob("client_secret*.json")))
    for p in candidates:
        if p.is_file():
            creds = _google_credentials_from_json(p)
            if "client_secret" in creds:
                return str(creds["client_secret"]).strip()
    return ""

def _client_id_from_google_json_file(path: Path) -> str:
    creds = _google_credentials_from_json(path)
    return str(creds.get("client_id", "")).strip()


def get_google_client_id() -> str:
    """
    Public OAuth client id for ID token verification (not the client secret).
    Env `GOOGLE_CLIENT_ID` overrides; otherwise load from Google client JSON.
    """
    env = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if env:
        return env
    global _json_client_id_cache
    if _json_client_id_cache is not None:
        return _json_client_id_cache
    backend_dir = Path(__file__).resolve().parent
    explicit = os.getenv("GOOGLE_OAUTH_CLIENT_JSON", "").strip()
    candidates: list[Path] = []
    if explicit:
        candidates.append(Path(explicit))
    candidates.extend(sorted(backend_dir.glob("client_secret*.json")))
    for p in candidates:
        if p.is_file():
            cid = _client_id_from_google_json_file(p)
            if cid:
                _json_client_id_cache = cid
                return cid
    _json_client_id_cache = ""
    return ""


def _user_public(user: User) -> UserPublic:
    """API user shape; `full_name` mirrors `username` for older UI code."""
    return UserPublic(
        id=user.id,
        email=user.email,
        username=user.username,
        full_name=user.username,
    )


def _allocate_username(db: Session, preferred: str, email: str) -> str:
    """Pick a unique username from Google display name or email local-part."""
    base = (preferred or email.split("@")[0]).strip()[:200]
    if not base:
        base = "user"
    candidate = base
    n = 0
    while db.query(User).filter(User.username == candidate).first():
        n += 1
        candidate = f"{base[:180]}_{n}"
    return candidate


@router.post("/login", response_model=AuthResponse)
def login_local(body: LoginBody, db: Session = Depends(get_db)):
    """
    Local login: verify email + bcrypt password, issue JWT with email in `sub`.
    """
    user = db.query(User).filter(User.email == str(body.email)).first()
    if not user:
        log_security_event("login_failed", email=str(body.email), provider="local", detail="invalid_credentials")
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if user.provider == "google":
        log_security_event("login_failed", user_id=user.id, email=user.email, provider="local", detail="google_account")
        raise HTTPException(
            status_code=401,
            detail="This account uses Google sign-in. Use Continue with Google.",
        )
    if not verify_password(body.password, user.password):
        log_security_event("login_failed", user_id=user.id, email=user.email, provider="local", detail="invalid_password")
        raise HTTPException(status_code=401, detail="Invalid email or password")

    log_security_event("login_success", user_id=user.id, email=user.email, provider="local")
    token = create_access_token(
        subject_email=user.email, username=user.username, user_id=user.id
    )
    return AuthResponse(access_token=token, token_type="bearer", user=_user_public(user))


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(body: RegisterBody, db: Session = Depends(get_db)):
    """Create a local user (provider=local) with hashed password."""
    email = str(body.email)
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    username = _allocate_username(db, body.full_name.strip(), email)
    user = User(
        email=email,
        username=username,
        password=hash_password(body.password),
        provider="local",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    log_security_event("register_success", user_id=user.id, email=user.email, provider="local")
    token = create_access_token(
        subject_email=user.email, username=user.username, user_id=user.id
    )
    return AuthResponse(access_token=token, token_type="bearer", user=_user_public(user))


@router.post("/send-verification-otp")
def send_verification_otp(body: SendOTPBody, db: Session = Depends(get_db)):
    email = str(body.email)
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    existing_otp = db.query(OtpRecord).filter(OtpRecord.email == email).first()
    if existing_otp:
        # Prevent generating a new OTP if the current one was created less than 60 seconds ago
        # (Since expiry is set to time.time() + 600, checking if expiry > time.time() + 540 works)
        if existing_otp.otp_expiry > time.time() + 540:
            raise HTTPException(status_code=429, detail="Please wait before requesting another OTP.")

    otp = f"{random.randint(0, 999999):06d}"
    expiry = time.time() + 600  # 10 minutes

    # Purge expired rows from other users opportunistically on every send
    _purge_expired_otps(db)

    # Upsert: remove any existing record for this email then insert fresh
    db.query(OtpRecord).filter(OtpRecord.email == email, OtpRecord.purpose == "signup").delete()
    db.add(OtpRecord(email=email, otp_code=otp, otp_expiry=expiry, purpose="signup", attempts=0))
    db.commit()

    try:
        send_otp_email(email, otp)
    except Exception as e:
        log_security_event("otp_send_failed", email=email, provider="local", detail="smtp_error")
        db.query(OtpRecord).filter(OtpRecord.email == email).delete()
        db.commit()
        raise HTTPException(status_code=500, detail="Failed to send verification email. Please try again later.")

    log_security_event("otp_send_success", email=email, provider="local")
    return {"message": "OTP sent successfully"}


@router.post("/verify-otp", response_model=AuthResponse, status_code=201)
def verify_otp(body: VerifyOTPBody, db: Session = Depends(get_db)):
    email = str(body.email)

    otp_record = (
        db.query(OtpRecord)
        .filter(OtpRecord.email == email, OtpRecord.purpose == "signup")
        .first()
    )
    if not otp_record:
        raise HTTPException(status_code=400, detail="No pending verification for this email")

    if time.time() > otp_record.otp_expiry:
        db.delete(otp_record)
        db.commit()
        raise HTTPException(status_code=400, detail="OTP has expired")

    if otp_record.otp_code != body.otp:
        otp_record.attempts += 1
        if otp_record.attempts >= OTP_MAX_ATTEMPTS:
            db.delete(otp_record)
            db.commit()
            raise HTTPException(
                status_code=400,
                detail="Too many incorrect attempts. Please request a new OTP.",
            )
        db.commit()
        raise HTTPException(
            status_code=400,
            detail=f"Invalid OTP. {OTP_MAX_ATTEMPTS - otp_record.attempts} attempt(s) remaining.",
        )

    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    username = _allocate_username(db, body.full_name.strip(), email)
    user = User(
        email=email,
        username=username,
        password=hash_password(body.password),
        provider="local",
    )
    db.add(user)
    # Consume the OTP record — prevents replay
    db.delete(otp_record)
    db.commit()
    db.refresh(user)

    token = create_access_token(
        subject_email=user.email, username=user.username, user_id=user.id
    )
    return AuthResponse(access_token=token, token_type="bearer", user=_user_public(user))


@router.post("/forgot-password/send-otp")
def forgot_password_send_otp(body: ForgotPasswordOTPBody, db: Session = Depends(get_db)):
    email = str(body.email)
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found. Please sign up.")

    existing_otp = db.query(OtpRecord).filter(OtpRecord.email == email, OtpRecord.purpose == "forgot_password").first()
    if existing_otp:
        if existing_otp.otp_expiry > time.time() + 540:
            raise HTTPException(status_code=429, detail="Please wait before requesting another OTP.")

    otp = f"{random.randint(0, 999999):06d}"
    expiry = time.time() + 600  # 10 minutes

    # Purge expired rows from other users opportunistically on every send
    _purge_expired_otps(db)

    # Upsert: remove any existing record then insert fresh
    db.query(OtpRecord).filter(OtpRecord.email == email, OtpRecord.purpose == "forgot_password").delete()
    db.add(OtpRecord(email=email, otp_code=otp, otp_expiry=expiry, purpose="forgot_password", attempts=0))
    db.commit()

    try:
        send_otp_email(email, otp)
    except Exception as e:
        log_security_event("otp_send_failed", email=email, provider="local", detail="smtp_error")
        db.query(OtpRecord).filter(OtpRecord.email == email).delete()
        db.commit()
        raise HTTPException(status_code=500, detail="Failed to send verification email. Please try again later.")

    log_security_event("otp_send_success", email=email, provider="local")
    return {"message": "OTP sent successfully"}


@router.post("/forgot-password/reset")
def forgot_password_reset(body: ResetPasswordBody, db: Session = Depends(get_db)):
    email = str(body.email)

    otp_record = (
        db.query(OtpRecord)
        .filter(OtpRecord.email == email, OtpRecord.purpose == "forgot_password")
        .first()
    )
    if not otp_record:
        raise HTTPException(status_code=400, detail="No pending password reset for this email")

    if time.time() > otp_record.otp_expiry:
        db.delete(otp_record)
        db.commit()
        raise HTTPException(status_code=400, detail="OTP has expired")

    if otp_record.otp_code != body.otp:
        otp_record.attempts += 1
        if otp_record.attempts >= OTP_MAX_ATTEMPTS:
            db.delete(otp_record)
            db.commit()
            raise HTTPException(
                status_code=400,
                detail="Too many incorrect attempts. Please request a new OTP.",
            )
        db.commit()
        raise HTTPException(
            status_code=400,
            detail=f"Invalid OTP. {OTP_MAX_ATTEMPTS - otp_record.attempts} attempt(s) remaining.",
        )

    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.password = hash_password(body.new_password)
    # Consume the OTP record — prevents replay
    db.delete(otp_record)
    db.commit()

    return {"message": "Password updated successfully"}


@router.post("/google", response_model=AuthResponse)
def login_google(body: GoogleTokenBody, db: Session = Depends(get_db)):
    """
    Google Sign-In: verify ID token against GOOGLE_CLIENT_ID, then upsert user.

    - Uses google.oauth2.id_token.verify_oauth2_token (signature + aud + exp).
    - New users: password=NULL, provider='google'.
    """
    client_id = get_google_client_id()
    if not client_id:
        raise HTTPException(
            status_code=503,
            detail="Google Sign-In is not configured."
        )

    if body.id_token is None and not body.code:
        raise HTTPException(status_code=400, detail="Provide either id_token or authorization code")

    id_token_to_verify = body.id_token

    if body.code:
        client_secret = get_google_client_secret()
        if not client_secret:
            raise HTTPException(status_code=503, detail="Server missing Google client secret to exchange code.")
        
        try:
            token_response = requests.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": body.code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": "postmessage",
                    "grant_type": "authorization_code"
                }
            )
        except requests.RequestException as exc:
            log_security_event("google_exchange_failed", detail=f"request_error:{exc.__class__.__name__}", provider="google")
            raise HTTPException(status_code=502, detail="Google sign-in failed") from exc

        if not token_response.ok:
            log_security_event("google_exchange_failed", provider="google", detail="token_exchange_failed")
            raise HTTPException(status_code=401, detail="Failed to exchange authorization code")
        
        token_data = token_response.json()
        id_token_to_verify = token_data.get("id_token")
        
    if not id_token_to_verify:
        raise HTTPException(status_code=400, detail="Missing id_token or authorization code")

    try:
        idinfo = google_id_token.verify_oauth2_token(
            id_token_to_verify,
            google_requests.Request(),
            client_id,
        )
    except ValueError as exc:
        log_security_event("google_login_failed", provider="google", detail="invalid_id_token")
        raise HTTPException(status_code=401, detail="Invalid or expired Google ID token") from exc

    # Double-check audience (library validates; explicit for clarity)
    if idinfo.get("aud") != client_id:
        raise HTTPException(status_code=401, detail="Invalid token audience")

    email = idinfo.get("email")
    if not email or not isinstance(email, str):
        raise HTTPException(status_code=401, detail="Google did not return an email")

    # Prefer verified emails only when Google sends the flag
    if idinfo.get("email_verified") is False:
        raise HTTPException(status_code=401, detail="Google email is not verified")

    user = db.query(User).filter(User.email == email).first()
    if user:
        log_security_event("google_login_success", user_id=user.id, email=user.email, provider="google")
        token = create_access_token(
            subject_email=user.email, username=user.username, user_id=user.id
        )
        return AuthResponse(access_token=token, token_type="bearer", user=_user_public(user))

    display = (idinfo.get("name") or email.split("@")[0]).strip()
    username = _allocate_username(db, display, email)
    user = User(email=email, username=username, password=None, provider="google")
    db.add(user)
    db.commit()
    db.refresh(user)

    log_security_event("google_register_success", user_id=user.id, email=user.email, provider="google")
    token = create_access_token(
        subject_email=user.email, username=user.username, user_id=user.id
    )
    return AuthResponse(access_token=token, token_type="bearer", user=_user_public(user))


@router.post("/change-password", status_code=200)
def change_password(
    body: ChangePassword,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Allows a logged-in user to change their password securely.
    Fails if they signed up with Google and have no password.
    """
    if user.provider != "local" or not user.password:
        log_security_event("password_change_failed", user_id=user.id, email=user.email, provider=user.provider, detail="oauth_account")
        raise HTTPException(status_code=400, detail="Cannot change password for OAuth accounts.")

    if not verify_password(body.current_password, user.password):
        log_security_event("password_change_failed", user_id=user.id, email=user.email, provider=user.provider, detail="incorrect_current_password")
        raise HTTPException(status_code=400, detail="Incorrect current password.")

    user.password = hash_password(body.new_password)
    log_security_event("password_change_success", user_id=user.id, email=user.email, provider=user.provider)
    db.commit()
    
    return {"message": "Password updated successfully."}
