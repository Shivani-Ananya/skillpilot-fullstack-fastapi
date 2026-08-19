import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

import db_table
from auth_routes import router as auth_router
from dashboard_routes import router as dashboard_router
from db import SessionLocal, engine, get_db
from db_table import User, UserOnboarding
from deps import get_current_user
from migrations import run_auth_migrations
from models import OnboardingOut, OnboardingUpsert
from security import get_current_user_email, hash_password, validate_runtime_config


@asynccontextmanager
async def lifespan(app: FastAPI):
    validate_runtime_config()
    # Create / update tables from ORM models
    db_table.Base.metadata.create_all(bind=engine)
    # Legacy `Login_credential` → `users`, fix FKs, optional columns
    run_auth_migrations(engine)

    db = SessionLocal()
    try:
        seed_if_empty(db)
    finally:
        db.close()
    yield


app = FastAPI(title="SkillPilot API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:1234",
        "http://localhost:1234",
        "https://skillpilot-fullstack-fastapi.onrender.com",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Same auth handlers at /auth/* (spec) and /api/v1/auth/* (existing frontend)
app.include_router(auth_router, prefix="/auth")
app.include_router(auth_router, prefix="/api/v1/auth")

# Dashboard: user profile, task CRUD, seed
app.include_router(dashboard_router, prefix="/api/v1")

# Plans are handled dynamically via dynamic_routes and dashboard_routes.

# Dynamic UI API
from dynamic_routes import router as dynamic_router
app.include_router(dynamic_router)

# Reports: real analytics from task data
from reports_routes import router as reports_router
app.include_router(reports_router)

# Reflections + AI Coaching
from reflection_routes import router as reflection_router
app.include_router(reflection_router)



def should_seed_demo_users() -> bool:
    """Only seed demo accounts in non-production environments."""
    environment = os.getenv("ENVIRONMENT", "development").lower()
    return environment not in {"prod", "production", "live"}


def seed_if_empty(db: Session) -> None:
    """Demo local users when the database is empty (development convenience)."""
    if db.query(User).count() > 0:
        return
    if not should_seed_demo_users():
        return
    demo_users = [
        ("datch@gmail.com", "Datch", "dat123"),
        ("john@gmail.com", "John", "john123"),
        ("alice@gmail.com", "Alice", "alice123"),
        ("bob@gmail.com", "Bob", "bob123"),
    ]
    for email, username, plain in demo_users:
        db.add(
            User(
                email=email,
                username=username,
                password=hash_password(plain),
                provider="local",
            )
        )
    db.commit()


def _onboarding_to_out(row: UserOnboarding) -> OnboardingOut:
    return OnboardingOut(
        email=row.email,
        domain=row.domain,
        skill_level=row.skill_level,
        duration_months=row.duration_months,
        goal=row.goal,
        preferred_study_method=row.preferred_study_method or "mixed",
        hours_per_day=row.hours_per_day,
        days_per_week=row.days_per_week,
        constraints=row.constraints or [],
    )


@app.get("/api/v1/onboarding/me", response_model=OnboardingOut | None)
def get_my_onboarding(
    email: str = Depends(get_current_user_email),
    db: Session = Depends(get_db),
):
    row = db.query(UserOnboarding).filter(UserOnboarding.email == email).first()
    if not row:
        return None
    return _onboarding_to_out(row)


@app.post("/api/v1/onboarding/me", response_model=OnboardingOut)
def upsert_my_onboarding(
    body: OnboardingUpsert,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(UserOnboarding).filter(UserOnboarding.email == user.email).first()
    payload = body.model_dump()
    cons = payload.pop("constraints") or []

    if row:
        row.domain = payload["domain"]
        row.skill_level = payload["skill_level"]
        row.duration_months = payload["duration_months"]
        row.goal = payload["goal"]
        row.preferred_study_method = payload["preferred_study_method"]
        row.hours_per_day = payload["hours_per_day"]
        row.days_per_week = payload["days_per_week"]
        row.constraints = cons
    else:
        row = UserOnboarding(
            email=user.email,
            domain=payload["domain"],
            skill_level=payload["skill_level"],
            duration_months=payload["duration_months"],
            goal=payload["goal"],
            preferred_study_method=payload["preferred_study_method"],
            hours_per_day=payload["hours_per_day"],
            days_per_week=payload["days_per_week"],
            constraints=cons,
        )
        db.add(row)

    db.commit()
    db.refresh(row)
    return _onboarding_to_out(row)


FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
GUIDES_DIR = Path(__file__).resolve().parent.parent / "guides"

if FRONTEND_DIR.is_dir():
    @app.get("/Dashboard.html", include_in_schema=False)
    def dashboard_legacy_page():
        return RedirectResponse(url="/dashboard.html", status_code=307)

    @app.get("/dashboard", include_in_schema=False)
    def dashboard_shortcut():
        return RedirectResponse(url="/dashboard.html", status_code=307)

    if GUIDES_DIR.is_dir():
        app.mount("/guides", StaticFiles(directory=str(GUIDES_DIR)), name="guides")

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
