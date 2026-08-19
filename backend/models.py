from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

PreferredStudyMethod = Literal["articles", "videos", "hands_on_practice", "mixed"]


class LoginBody(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class RegisterBody(BaseModel):
    """Registration uses `full_name` as the initial unique `username` (see auth_routes)."""

    full_name: str = Field(min_length=2)
    email: EmailStr
    password: str = Field(min_length=6)


class SendOTPBody(BaseModel):
    email: EmailStr


class VerifyOTPBody(BaseModel):
    full_name: str = Field(min_length=2)
    email: EmailStr
    password: str = Field(min_length=6)
    otp: str = Field(min_length=6, max_length=6)


class OTPState(BaseModel):
    email_verified: bool = False
    otp_code: str
    otp_expiry: float


class ForgotPasswordOTPBody(BaseModel):
    email: EmailStr


class ResetPasswordBody(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=6)


class GoogleTokenBody(BaseModel):
    """Credential from the Google Identity Services client (JWT `credential` string)."""

    id_token: str | None = None
    code: str | None = None


class UserPublic(BaseModel):
    id: int
    email: str
    username: str
    full_name: str | None = None
    bio: str | None = None
    avatar_url: str | None = None
    theme: str | None = None
    notifications_enabled: bool | None = None
    timezone: str | None = None
    preferences: dict | None = None

class UserSettingsUpdate(BaseModel):
    username: str | None = None
    full_name: str | None = None
    bio: str | None = None
    theme: str | None = None
    notifications_enabled: bool | None = None
    timezone: str | None = None
    preferences: dict | None = None

class ChangePassword(BaseModel):
    current_password: str
    new_password: str

class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class MessageResponse(BaseModel):
    message: str


class OnboardingUpsert(BaseModel):
    domain: str | None = None
    skill_level: str | None = None
    duration_months: int = Field(default=6, ge=1, le=12)
    goal: str = Field(default="Placement", min_length=1)
    preferred_study_method: PreferredStudyMethod = "mixed"
    hours_per_day: float = Field(default=2.0, ge=0.5, le=24)
    days_per_week: int = Field(default=5, ge=1, le=7)
    constraints: list[str] = Field(default_factory=list)

    @field_validator("constraints")
    @classmethod
    def at_most_one_constraint(cls, v: list[str]) -> list[str]:
        if len(v) > 1:
            raise ValueError("Select at most one constraint")
        return v


class OnboardingOut(BaseModel):
    email: str
    domain: str | None = None
    skill_level: str | None = None
    duration_months: int
    goal: str
    preferred_study_method: str
    hours_per_day: float
    days_per_week: int
    constraints: list[str]

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------
class TaskCreate(BaseModel):
    title: str = Field(min_length=1)
    plan_id: int | None = None
    topic_id: str | None = None
    topic: str = "General"
    subtopic_id: str | None = None
    domain: str | None = None
    level: str | None = None
    learning_type: str | None = None
    description: str | None = None
    time_estimate: int = Field(default=30, ge=1)
    priority: str = "medium"
    resources: list[dict] | None = None
    completed_steps: list[str] | None = None
    tips: str | None = None
    assigned_date: date | None = None


class TaskUpdate(BaseModel):
    title: str | None = None
    plan_id: int | None = None
    topic_id: str | None = None
    topic: str | None = None
    subtopic_id: str | None = None
    domain: str | None = None
    level: str | None = None
    learning_type: str | None = None
    description: str | None = None
    time_estimate: int | None = None
    status: str | None = None
    priority: str | None = None
    progress_spent: int | None = None
    resources: list[dict] | None = None
    completed_steps: list[str] | None = None
    tips: str | None = None
    assigned_date: date | None = None


class TaskOut(BaseModel):
    id: int
    plan_id: int | None = None
    topic_id: str | None = None
    title: str
    topic: str
    subtopic_id: str | None = None
    domain: str | None = None
    level: str | None = None
    learning_type: str | None = None
    description: str | None = None
    time_estimate: int
    status: str
    priority: str
    progress_spent: int
    resources: list[dict] | None = None
    completed_steps: list[str] | None = None
    tips: str | None = None
    created_at: datetime
    assigned_date: date | None = None

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Dashboard State
# ---------------------------------------------------------------------------
class DashboardStateUpdate(BaseModel):
    streak_days: int | None = None
    focus_time_minutes: int | None = None
    consistency_score: int | None = None
    burnout_score: int | None = None


class DashboardStateOut(BaseModel):
    streak_days: int
    focus_time_minutes: int
    consistency_score: int
    burnout_score: int

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# TodayPlan — links a topic to a daily plan
# ---------------------------------------------------------------------------
class PlanCreate(BaseModel):
    topic_id: str = Field(min_length=1)
    topic_name: str = Field(default="General", min_length=1)


class PlanTaskOut(BaseModel):
    """Compact task representation for embedding inside a plan response."""
    id: int
    title: str
    topic: str
    status: str
    priority: str
    time_estimate: int
    progress_spent: int

    model_config = ConfigDict(from_attributes=True)


class PlanOut(BaseModel):
    id: int
    topic_id: str
    topic_name: str
    plan_date: date
    status: str
    tasks: list[PlanTaskOut] = []

    model_config = ConfigDict(from_attributes=True)


class SwitchTopicBody(BaseModel):
    """Request body for mid-day topic switch."""
    new_topic_id: str = Field(min_length=1)
    new_topic_name: str = Field(default="General", min_length=1)


# ---------------------------------------------------------------------------
# Reflections & AI Coaching
# ---------------------------------------------------------------------------
class ReflectionCreate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)


class ReflectionUpdate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)


class ReflectionOut(BaseModel):
    id: int
    content: str
    ai_feedback: str | None = None
    created_at: datetime
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class CoachingOut(BaseModel):
    coaching: str
    cached: bool = False

