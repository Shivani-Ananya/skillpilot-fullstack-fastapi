"""
Dashboard API: user profile, personalized roadmap, and task CRUD/seeding.
"""

from datetime import date, timedelta
import json
from pathlib import Path
import re
import shutil
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from db import get_db
from db_table import DashboardState, User, UserOnboarding, UserTask
from deps import get_current_user
from models import (
    DashboardStateOut,
    DashboardStateUpdate,
    TaskCreate,
    TaskOut,
    TaskUpdate,
    UserPublic,
    UserSettingsUpdate,
)

router = APIRouter(tags=["Dashboard"])


# ---------------------------------------------------------------------------
# User profile
# ---------------------------------------------------------------------------
@router.get("/user/me", response_model=UserPublic)
def get_my_profile(user: User = Depends(get_current_user)):
    return UserPublic(
        id=user.id,
        email=user.email,
        username=user.username,
        full_name=user.username,
        bio=user.bio,
        avatar_url=user.avatar_url,
        theme=user.theme,
        notifications_enabled=user.notifications_enabled,
        timezone=user.timezone,
        preferences=user.preferences,
    )


@router.put("/user/me", response_model=UserPublic)
def update_my_profile(
    body: UserSettingsUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    updates = body.model_dump(exclude_unset=True)
    
    # Handle username uniqueness
    if "username" in updates:
        new_username = updates["username"]
        if new_username != user.username:
            existing = db.query(User).filter(User.username == new_username).first()
            if existing:
                raise HTTPException(status_code=409, detail="Username is already taken")
    
    # Ignore full_name (legacy field)
    if "full_name" in updates:
        updates.pop("full_name")
        
    for key, val in updates.items():
        setattr(user, key, val)
        
    db.commit()
    db.refresh(user)
    return UserPublic(
        id=user.id,
        email=user.email,
        username=user.username,
        full_name=user.username,
        bio=user.bio,
        avatar_url=user.avatar_url,
        theme=user.theme,
        notifications_enabled=user.notifications_enabled,
        timezone=user.timezone,
        preferences=user.preferences,
    )


@router.delete("/user/me", status_code=204)
def delete_my_account(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Deletes the currently authenticated user's account and cascades down to all associated data
    (tasks, onboarding, plans, reflections, etc.).
    """
    db.delete(user)
    db.commit()
    return


@router.post("/user/avatar", response_model=UserPublic)
async def upload_avatar(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image.")

    upload_dir = Path("uploads/avatars")
    upload_dir.mkdir(parents=True, exist_ok=True)
    
    ext = file.filename.split(".")[-1] if "." in file.filename else "jpg"
    filename = f"{user.id}_{uuid.uuid4().hex}.{ext}"
    file_path = upload_dir / filename
    
    with file_path.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    user.avatar_url = f"/uploads/avatars/{filename}"
    db.commit()
    db.refresh(user)
    
    return UserPublic(
        id=user.id,
        email=user.email,
        username=user.username,
        full_name=user.username,
        bio=user.bio,
        avatar_url=user.avatar_url,
        theme=user.theme,
        notifications_enabled=user.notifications_enabled,
    )


@router.post("/user/push-token")
def update_push_token(
    token: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Saves FCM/APNS push token for the user."""
    if not token or len(token) > 512:
        raise HTTPException(status_code=400, detail="Invalid push token")
    user.preferences = user.preferences or {}
    user.preferences["push_token"] = token
    db.commit()
    return {"message": "Push token registered successfully."}


# ---------------------------------------------------------------------------
# Tasks CRUD
# ---------------------------------------------------------------------------
def _task_to_out(t: UserTask) -> TaskOut:
    return TaskOut(
        id=t.id,
        plan_id=t.plan_id,
        topic_id=t.topic_id,
        title=t.title,
        topic=t.topic,
        subtopic_id=t.subtopic_id,
        domain=t.domain,
        level=t.level,
        learning_type=t.learning_type,
        description=t.description,
        time_estimate=t.time_estimate,
        status=t.status,
        priority=t.priority,
        progress_spent=t.progress_spent,
        resources=t.resources or [],
        completed_steps=t.completed_steps or [],
        tips=t.tips,
        assigned_date=t.assigned_date,
    )


def _normalize_domain_key(domain_name: str | None) -> str:
    raw = (domain_name or "").strip().lower()
    normalized = []
    for ch in raw:
        if ch.isalnum():
            normalized.append(ch)
        else:
            normalized.append("_")
    key = "".join(normalized)
    while "__" in key:
        key = key.replace("__", "_")
    return key.strip("_")



def _fuzzy_match_dir(base_path: Path, target: str) -> str | None:
    if not base_path.exists():
        return None
    target_clean = re.sub(r"[^a-z0-9]", "", target.lower())
    for item in base_path.iterdir():
        if item.is_dir():
            item_clean = re.sub(r"[^a-z0-9]", "", item.name.lower())
            if target_clean == item_clean or target_clean in item_clean or item_clean in target_clean:
                return item.name
    return None

def _fuzzy_match_file(base_path: Path, target: str) -> str | None:
    if not base_path.exists():
        return None
    target_clean = re.sub(r"[^a-z0-9]", "", target.lower())
    target_singular = target_clean[:-1] if target_clean.endswith("s") else target_clean
    target_clean = target_clean.replace("mixed", "hybrid")
    target_singular = target_singular.replace("mixed", "hybrid")
    
    for item in base_path.iterdir():
        if item.is_file() and item.suffix == ".json":
            item_clean = re.sub(r"[^a-z0-9]", "", item.stem.lower())
            if target_clean == item_clean or target_singular == item_clean:
                return item.name
    return None

def load_roadmap_json(domain: str | None, level: str | None, learning_type: str | None) -> dict:
    domain_str = domain or "web_development"
    level_str = level or "beginner"
    lt_str = learning_type or "mixed"
    
    base_dir = Path(__file__).resolve().parent.parent / "guides"
    
    # 1. Fuzzy match domain
    matched_domain = _fuzzy_match_dir(base_dir, domain_str)
    if not matched_domain:
        return {"error": "not_found", "message": f"Domain '{domain_str}' not found in guides directory.", "domain": domain_str}
        
    domain_dir = base_dir / matched_domain
    
    # 2. Fuzzy match level
    matched_level = _fuzzy_match_dir(domain_dir, level_str)
    if not matched_level:
        # Some guides might not have level folders, check if files are directly inside
        if any(f.suffix == ".json" for f in domain_dir.iterdir() if f.is_file()):
            level_dir = domain_dir
            matched_level = level_str # Mock
        else:
            return {"error": "not_found", "message": f"Level '{level_str}' not found for domain '{matched_domain}'.", "domain": domain_str}
    else:
        level_dir = domain_dir / matched_level
        
    # 3. Fuzzy match learning type file
    matched_file = _fuzzy_match_file(level_dir, lt_str)
    if not matched_file:
        return {"error": "not_found", "message": f"Learning type '{lt_str}' not found.", "domain": domain_str}
        
    json_path = level_dir / matched_file
    
    try:
        import json
        with open(json_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            if not data or "roadmap" not in data or len(data["roadmap"]) == 0:
                return {"error": "empty_roadmap", "message": "The roadmap is empty.", "domain": domain_str}
            data["domain"] = matched_domain
            data["level"] = matched_level
            data["learning_type"] = matched_file.replace(".json", "")
            data["schema_version"] = data.get("schema_version", "1.0")
            return data
    except json.JSONDecodeError as e:
        print(f"[Backend Error] Malformed JSON in {json_path}: {e}")
        return {"error": "malformed_json", "message": f"Malformed JSON in {matched_file}.", "domain": domain_str}
    except Exception as e:
        print(f"[Backend Error] Failed to load JSON from {json_path}: {e}")
        return {"error": "roadmap_missing", "message": str(e), "domain": domain_str}



def _seed_tasks_from_roadmap(
    user: User,
    db: Session,
    data: dict,
) -> list[UserTask]:
    existing_rows = (
        db.query(UserTask)
        .filter(UserTask.user_email == user.email)
        .order_by(UserTask.id)
        .all()
    )
    if existing_rows:
        return existing_rows

    created: list[UserTask] = []
    roadmap_items = data.get("roadmap", [])
    
    if not roadmap_items:
        roadmap_items = [
            {"title": "Explore SkillPilot", "subtopic_id": "default_1"}
        ]
        
    domain_val = data.get("domain", "web_dev")
    level_val = data.get("level", "basics")
    lt_val = data.get("learning_type", "hybrid")

    for item in roadmap_items:
        task = UserTask(
            user_email=user.email,
            title=item.get("title", "Learning task"),
            topic=domain_val,
            subtopic_id=item.get("subtopic_id"),
            domain=domain_val,
            level=level_val,
            learning_type=lt_val,
            description=item.get("title"),
            time_estimate=30,
            status="pending",
            priority="medium",
            progress_spent=0,
            resources=[],
            tips=None,
        )
        db.add(task)
        created.append(task)

    db.commit()
    for task in created:
        db.refresh(task)
    return created


@router.get("/roadmap/me")
def get_my_roadmap(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    onboarding = (
        db.query(UserOnboarding)
        .filter(UserOnboarding.email == user.email)
        .first()
    )
    domain = onboarding.domain if onboarding else None
    level = onboarding.skill_level if onboarding else None
    learning_type = onboarding.preferred_study_method if onboarding else None
    
    return load_roadmap_json(domain, level, learning_type)


@router.get("/roadmap/progress")
def get_roadmap_progress(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tasks = db.query(UserTask).filter(UserTask.user_email == user.email).all()
    progress = {}
    for t in tasks:
        if t.subtopic_id:
            progress[t.subtopic_id] = {
                "task_id": t.id,
                "status": t.status,
                "completed_steps": t.completed_steps or []
            }
    return progress

@router.get("/tasks", response_model=list[TaskOut])
def list_tasks(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(UserTask)
        .filter(UserTask.user_email == user.email)
        .order_by(UserTask.id)
        .all()
    )
    return [_task_to_out(r) for r in rows]


@router.get("/tasks/today/{user_id}", response_model=list[TaskOut])
def list_tasks_today(
    user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Returns today's active tasks. Matches frontend spec /api/tasks/today/{user_id}.
    For security, ensures the requested user_id matches the authenticated user.
    """
    if user.id != user_id:
        raise HTTPException(status_code=403, detail="Forbidden: You can only fetch your own tasks.")
        
    rows = (
        db.query(UserTask)
        .filter(
            UserTask.user_email == user.email,
            # We return tasks that are either pending, or assigned/completed today
            # Simplified for now: just return all active tasks since the UI filters them
        )
        .order_by(UserTask.id)
        .all()
    )
    return [_task_to_out(r) for r in rows]


@router.post("/tasks", response_model=TaskOut, status_code=201)
def create_task(
    body: TaskCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = UserTask(
        user_email=user.email,
        plan_id=body.plan_id,
        topic_id=body.topic_id,
        title=body.title,
        topic=body.topic,
        subtopic_id=body.subtopic_id,
        domain=body.domain,
        level=body.level,
        learning_type=body.learning_type,
        description=body.description,
        time_estimate=body.time_estimate,
        priority=body.priority,
        resources=body.resources or [],
        tips=body.tips,
        assigned_date=body.assigned_date,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return _task_to_out(task)


@router.put("/tasks/{task_id}", response_model=TaskOut)
def update_task(
    task_id: int,
    body: TaskUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(UserTask)
        .filter(UserTask.id == task_id, UserTask.user_email == user.email)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    updates = body.model_dump(exclude_unset=True)
    for key, val in updates.items():
        setattr(task, key, val)
    db.commit()
    db.refresh(task)
    
    # Streak Calculation Hook
    task_date = task.assigned_date or date.today()
    all_tasks = db.query(UserTask).filter(
        UserTask.user_email == user.email, 
        UserTask.assigned_date == task_date
    ).all()
    
    all_completed = len(all_tasks) > 0 and all(t.status == "completed" for t in all_tasks)
    
    from backend.db_table import StreakHistory, DashboardState
    history_row = db.query(StreakHistory).filter_by(user_email=user.email, date=task_date).first()
    if all_completed:
        if not history_row:
            history_row = StreakHistory(user_email=user.email, date=task_date, completed=True)
            db.add(history_row)
        else:
            history_row.completed = True
    else:
        if history_row:
            history_row.completed = False
            
    db.commit()
    
    state = db.query(DashboardState).filter(DashboardState.email == user.email).first()
    if state:
        state.streak_days = _calculate_streak(db, user.email, date.today())
        db.commit()

    return _task_to_out(task)


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(UserTask)
        .filter(UserTask.id == task_id, UserTask.user_email == user.email)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    db.delete(task)
    db.commit()


@router.post("/tasks/seed", response_model=list[TaskOut])
def seed_demo_tasks(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Seed user tasks from personalized roadmap if none exist (idempotent)."""
    onboarding = (
        db.query(UserOnboarding)
        .filter(UserOnboarding.email == user.email)
        .first()
    )
    domain = onboarding.domain if onboarding else None
    level = onboarding.skill_level if onboarding else None
    learning_type = onboarding.preferred_study_method if onboarding else None
    
    data = load_roadmap_json(domain, level, learning_type)
    rows = _seed_tasks_from_roadmap(user, db, data)
    return [_task_to_out(t) for t in rows]


# ---------------------------------------------------------------------------
# Dashboard State
# ---------------------------------------------------------------------------
@router.get("/dashboard/me", response_model=DashboardStateOut)
def get_dashboard_state(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # 1. Fetch all completed tasks to dynamically calculate stats
    completed_tasks = (
        db.query(UserTask)
        .filter(UserTask.user_email == user.email, UserTask.status == "completed")
        .all()
    )

    # Calculate Total Focus Time
    total_focus_minutes = sum((t.progress_spent or 0) for t in completed_tasks) // 60

    # Calculate Consistency (completed vs total)
    total_tasks = db.query(UserTask).filter(UserTask.user_email == user.email).count()
    consistency_score = int((len(completed_tasks) / total_tasks * 100)) if total_tasks > 0 else 0
    
    # Calculate Streak
    active_dates = sorted(
        {t.assigned_date for t in completed_tasks if t.assigned_date},
        reverse=True
    )
    
    streak = 0
    today = date.today()
    current_check_date = today

    # If the user hasn't done anything today, they can still maintain their streak 
    # if they completed a task yesterday. So we check if today is in active dates;
    # if not, we start checking from yesterday.
    if today not in active_dates:
        current_check_date = today - timedelta(days=1)

    for active_d in active_dates:
        if active_d == current_check_date:
            streak += 1
            current_check_date -= timedelta(days=1)
        elif active_d > current_check_date:
            continue # ignore future dated completed tasks for streak calculation
        else:
            break

    # 2. Update persistent state
    state = db.query(DashboardState).filter(DashboardState.email == user.email).first()
    if not state:
        state = DashboardState(email=user.email)
        db.add(state)
        
    state.streak_days = streak
    state.focus_time_minutes = total_focus_minutes
    state.consistency_score = consistency_score
    
    db.commit()
    db.refresh(state)

    return state


@router.patch("/dashboard/update", response_model=DashboardStateOut)
def update_dashboard_state(
    body: DashboardStateUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    state = db.query(DashboardState).filter(DashboardState.email == user.email).first()
    if not state:
        state = DashboardState(
            email=user.email,
            streak_days=0,
            focus_time_minutes=0,
            consistency_score=0,
            burnout_score=0,
        )
        db.add(state)

    updates = body.model_dump(exclude_unset=True)
    for key, val in updates.items():
        setattr(state, key, val)
    db.commit()
    db.refresh(state)
    return state
