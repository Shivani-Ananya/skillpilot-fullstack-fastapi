"""
Reflections & AI Coaching endpoints.

Routes:
    POST   /api/v1/reflections                          -- save new reflection
    GET    /api/v1/reflections                          -- paginated history
    PUT    /api/v1/reflections/{id}                     -- edit, invalidates AI cache
    DELETE /api/v1/reflections/{id}                     -- delete
    GET    /api/v1/reflections/{id}/coaching            -- cached or generate coaching
    POST   /api/v1/reflections/{id}/coaching/regenerate -- force fresh AI response

Schema
------
Reflection table columns:
    id          INT  PK
    user_email  TEXT FK -> users.email
    content     TEXT(5000) - the journal entry
    ai_feedback TEXT(5000) - human-readable coaching
    ai_cache    JSON       - {"coaching": str, "generated_at": ISO str}
    created_at  TIMESTAMP
    updated_at  TIMESTAMP (nullable, set on edit)

Prompt Design
-------------
A structured context block is sent to the LLM with:
  - learner name, domain, level, and goal
  - current streak and productivity score
  - recently completed tasks and the reflection text
The model is instructed to acknowledge achievements, name one strength,
suggest one concrete next step, and stay under 200 words. Generic advice is
explicitly prohibited.
"""
from __future__ import annotations

import os
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from db import get_db
from db_table import DashboardState, Reflection, User, UserOnboarding, UserTask
from deps import get_current_user
from models import CoachingOut, ReflectionCreate, ReflectionOut, ReflectionUpdate

router = APIRouter(prefix="/api/v1/reflections", tags=["Reflections"])


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _reflection_to_out(r: Reflection) -> ReflectionOut:
    return ReflectionOut(
        id=r.id,
        content=r.content,
        ai_feedback=r.ai_feedback,
        created_at=r.created_at,
        updated_at=r.updated_at,
    )


def _get_owned(reflection_id: int, user: User, db: Session) -> Reflection:
    r = (
        db.query(Reflection)
        .filter(Reflection.id == reflection_id, Reflection.user_email == user.email)
        .first()
    )
    if not r:
        raise HTTPException(status_code=404, detail="Reflection not found")
    return r


def _estimate_productivity_score(
    state: DashboardState | None,
    completed_tasks: list[UserTask],
) -> int:
    streak_bonus = min(getattr(state, "streak_days", 0) * 5, 30)
    completion_bonus = min(len(completed_tasks) * 6, 30)
    focus_bonus = min(int((getattr(state, "focus_time_minutes", 0) or 0) / 60 * 10), 20)
    return min(100, round(completion_bonus + streak_bonus + focus_bonus))


def _build_prompt(
    user: User,
    onboarding: UserOnboarding | None,
    state: DashboardState | None,
    completed_tasks: list[UserTask],
    content: str,
) -> str:
    goal = getattr(onboarding, "goal", "Skill Development") or "Skill Development"
    domain = getattr(onboarding, "domain", "General") or "General"
    level = getattr(onboarding, "skill_level", "Beginner") or "Beginner"
    streak = getattr(state, "streak_days", 0) or 0
    productivity_score = _estimate_productivity_score(state, completed_tasks)
    titles = [t.title for t in completed_tasks if getattr(t, "title", "")]

    n = len(titles)
    lines = "\n".join(f"  - {t}" for t in titles[:10]) if titles else "  (None recently)"
    streak_label = "days" if streak != 1 else "day"

    prompt = (
        "You are a supportive, personalized AI learning coach for SkillPilot.\n\n"
        "=== LEARNER CONTEXT ===\n"
        f"Name: {user.username}\n"
        f"Domain: {domain} - {level} level\n"
        f"Primary Goal: {goal}\n"
        f"Current Streak: {streak} {streak_label}\n"
        f"Productivity score: {productivity_score}/100\n"
        f"Recently completed tasks ({n} total):\n"
        f"{lines}\n\n"
        "=== TODAY'S REFLECTION ===\n"
        f"{content}\n\n"
        "=== YOUR TASK ===\n"
        "Provide personalized, actionable coaching based on the reflection above.\n"
        "Your response MUST:\n"
        "1. Acknowledge what the learner accomplished specifically (mention tasks by name if present).\n"
        "2. Identify one clear strength shown in the reflection.\n"
        "3. Suggest one concrete, specific next step for tomorrow.\n"
        "4. If streak is 0 or the learner sounds discouraged, add a brief motivational sentence.\n"
        "5. Stay under 200 words.\n\n"
        "STRICT RULES:\n"
        "- Do NOT give generic advice that ignores the context.\n"
        "- Do NOT ask for more information.\n"
        "- Do NOT use empty filler like 'Great job!' without being specific.\n"
        "- Plain text only. Bullet points are fine. No markdown headers.\n"
    )
    return prompt


def _fallback_coaching(
    user: User,
    onboarding: UserOnboarding | None,
    state: DashboardState | None,
    completed_tasks: list[UserTask],
    content: str,
) -> str:
    goal = getattr(onboarding, "goal", "Skill Development") or "Skill Development"
    streak = getattr(state, "streak_days", 0) or 0
    titles = [t.title for t in completed_tasks if getattr(t, "title", "")][:3]
    task_text = ", ".join(titles) if titles else "your plan"
    if streak > 0:
        return (
            f"{user.username}, you kept momentum going with {task_text}. "
            f"Your {streak}-day streak shows discipline, and your reflection suggests you are building a strong rhythm. "
            f"For tomorrow, protect one focused block around your most important goal: {goal}."
        )
    return (
        f"{user.username}, your reflection shows a thoughtful review of your learning. "
        f"You already made progress through {task_text}, and the next step is to keep the effort small and consistent. "
        f"Aim for one focused session tomorrow to rebuild momentum toward {goal}."
    )


def _call_gemini(prompt: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return ""
    try:
        import google.generativeai as genai  # type: ignore[import]

        genai.configure(api_key=api_key)
        model = genai.GenerativeModel(os.getenv("GEMINI_MODEL", "gemini-1.5-flash"))
        response = model.generate_content(prompt)
        text = getattr(response, "text", "")
        return text.strip() if text else ""
    except ImportError:
        return ""
    except Exception:
        return ""


def _generate_and_cache(r: Reflection, user: User, db: Session) -> str:
    """Build prompt, call Gemini if configured, persist to db, return text."""
    onboarding = (
        db.query(UserOnboarding).filter(UserOnboarding.email == user.email).first()
    )
    state = (
        db.query(DashboardState).filter(DashboardState.email == user.email).first()
    )
    completed_tasks = (
        db.query(UserTask)
        .filter(
            UserTask.user_email == user.email,
            UserTask.status == "completed",
            UserTask.assigned_date == date.today(),
        )
        .all()
    )

    prompt = _build_prompt(user, onboarding, state, completed_tasks, r.content)
    text = _call_gemini(prompt)
    if not text:
        text = _fallback_coaching(user, onboarding, state, completed_tasks, r.content)

    r.ai_feedback = text
    r.ai_cache = {"coaching": text, "generated_at": datetime.now(timezone.utc).isoformat()}
    db.commit()
    return text


# ---------------------------------------------------------------------------
# CRUD
# ---------------------------------------------------------------------------

@router.post("", response_model=ReflectionOut, status_code=201)
def create_reflection(
    body: ReflectionCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Save a new reflection entry."""
    r = Reflection(user_email=user.email, content=body.content)
    db.add(r)
    db.commit()
    db.refresh(r)
    return _reflection_to_out(r)


@router.get("", response_model=list[ReflectionOut])
def list_reflections(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Paginated reflection history, newest first."""
    rows = (
        db.query(Reflection)
        .filter(Reflection.user_email == user.email)
        .order_by(Reflection.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return [_reflection_to_out(r) for r in rows]


@router.put("/{reflection_id}", response_model=ReflectionOut)
def update_reflection(
    reflection_id: int,
    body: ReflectionUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Edit content. Invalidates the AI cache so coaching stays accurate."""
    r = _get_owned(reflection_id, user, db)
    r.content = body.content
    r.updated_at = datetime.now(timezone.utc)
    r.ai_cache = None  # force regeneration next time
    r.ai_feedback = None
    db.commit()
    db.refresh(r)
    return _reflection_to_out(r)


@router.delete("/{reflection_id}", status_code=204)
def delete_reflection(
    reflection_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a reflection and its cached AI response."""
    r = _get_owned(reflection_id, user, db)
    db.delete(r)
    db.commit()


# ---------------------------------------------------------------------------
# AI Coaching
# ---------------------------------------------------------------------------

@router.get("/{reflection_id}/coaching", response_model=CoachingOut)
def get_coaching(
    reflection_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return cached coaching instantly if present; generate and cache on first call."""
    r = _get_owned(reflection_id, user, db)
    cache = r.ai_cache
    if cache and isinstance(cache, dict) and cache.get("coaching"):
        return CoachingOut(coaching=cache["coaching"], cached=True)
    text = _generate_and_cache(r, user, db)
    return CoachingOut(coaching=text, cached=False)


@router.post("/{reflection_id}/coaching/regenerate", response_model=CoachingOut)
def regenerate_coaching(
    reflection_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Force a fresh AI response regardless of what is cached."""
    r = _get_owned(reflection_id, user, db)
    r.ai_cache = None
    db.commit()
    text = _generate_and_cache(r, user, db)
    return CoachingOut(coaching=text, cached=False)
