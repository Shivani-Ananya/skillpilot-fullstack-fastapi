"""
Dashboard dynamic APIs backed by `guides/` folder layout and PostgreSQL tasks.

Layout:
  guides/{Domain}/{Basics|Intermediate|Advanced}/[{topic}/...]|*.json

Public paths (relative to repo root) match static mount `/guides/...` from main.py.
"""
from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from db import get_db
from db_table import TodayPlan, User, UserOnboarding, UserTask
from deps import get_current_user

router = APIRouter(prefix="/api", tags=["Dynamic Dashboard"])

GUIDES_DIR = Path(__file__).resolve().parent.parent / "guides"

COURSE_INDEX_CACHE: list[dict] | None = None

def build_course_index() -> list[dict]:
    global COURSE_INDEX_CACHE
    if COURSE_INDEX_CACHE is not None:
        return COURSE_INDEX_CACHE

    index = []
    if not GUIDES_DIR.is_dir():
        COURSE_INDEX_CACHE = []
        return []

    for domain_dir in GUIDES_DIR.iterdir():
        if not domain_dir.is_dir() or domain_dir.name.startswith("."):
            continue
            
        meta_path = domain_dir / "meta.json"
        if meta_path.is_file():
            try:
                with open(meta_path, encoding="utf-8") as f:
                    meta = json.load(f)
            except json.JSONDecodeError:
                print(f"[Index] Skipping {domain_dir.name}: Malformed meta.json")
                continue
        else:
            meta = {
                "id": domain_dir.name,
                "name": domain_dir.name.replace("_", " ").title(),
                "desc": f"Explore {domain_dir.name}",
                "icon": "📚",
                "color": "#4A6E87",
                "levels": []
            }
            
        # Validate levels
        valid_levels = []
        for level in meta.get("levels", []):
            level_dir = domain_dir / level
            if level_dir.is_dir():
                # Check if it has at least one valid JSON roadmap
                has_valid_json = False
                for json_file in level_dir.glob("*.json"):
                    try:
                        with open(json_file, encoding="utf-8") as f:
                            data = json.load(f)
                            if data:
                                has_valid_json = True
                                break
                    except json.JSONDecodeError:
                        print(f"[Index] Warning: {json_file.name} in {domain_dir.name}/{level} is malformed.")
                
                if has_valid_json:
                    valid_levels.append(level)
                else:
                    print(f"[Index] Skipping level {level} in {domain_dir.name}: No valid JSON roadmap found.")
        
        meta["levels"] = valid_levels
        index.append(meta)
        
    COURSE_INDEX_CACHE = index
    return index

@router.get("/domains")
def get_domains():
    return build_course_index()


LEVEL_ORDER = {"Basics": 1, "Intermediate": 2, "Advanced": 3}

DOMAIN_ALIASES = {
    "webdevelopment": "Web_dev",
    "webdev": "Web_dev",
    "webdevelopmentfullstack": "Web_dev",
    "uideuxdesign": "Ui_Ux",
    "uiuxdesign": "Ui_Ux",
    "uiux": "Ui_Ux",
}


def _compact_alnum(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def resolve_domain_folder(domain: str) -> Path | None:
    """Resolve onboarding/API domain string to a folder under guides/."""
    if not domain or not GUIDES_DIR.is_dir():
        return None
    key = _compact_alnum(domain)
    folder_name = DOMAIN_ALIASES.get(key)
    if folder_name:
        p = GUIDES_DIR / folder_name
        if p.is_dir():
            return p
    for p in GUIDES_DIR.iterdir():
        if not p.is_dir():
            continue
        if p.name.startswith("."):
            continue
        n = _compact_alnum(p.name)
        if n == key or n.replace("_", "") == key.replace("_", ""):
            return p
    return None


def skill_level_to_folder(skill: str | None) -> str:
    if not skill:
        return "Basics"
    s = skill.strip().lower()
    if s in ("beginner", "basics", "basic"):
        return "Basics"
    if s == "intermediate":
        return "Intermediate"
    if s in ("advanced", "expert"):
        return "Advanced"
    for name in ("Basics", "Intermediate", "Advanced"):
        if name.lower() == s:
            return name
    return "Basics"


def resolve_level_dir(domain_folder: Path, level_hint: str | None) -> tuple[Path, str]:
    hint = skill_level_to_folder(level_hint)
    for cand in (hint, hint[:1] + hint[1:]):  # Basics as-is
        p = domain_folder / cand
        if p.is_dir():
            return p, cand
    for child in domain_folder.iterdir():
        if child.is_dir() and child.name.lower() == hint.lower():
            return child, child.name
    return domain_folder / hint, hint


def pick_roadmap_json(level_dir: Path, preferred_study: str | None) -> Path | None:
    if not level_dir.is_dir():
        return None
    pref = (preferred_study or "mixed").lower().strip()
    chains: dict[str, list[str]] = {
        "mixed": ["Hybrid.json", "hybrid.json"],
        "articles": ["Article.json", "article.json", "Hybrid.json", "hybrid.json"],
        "videos": ["Video.json", "video.json", "Hybrid.json", "hybrid.json"],
        "hands_on_practice": ["Project.json", "project.json", "Hybrid.json", "hybrid.json"],
    }
    for fname in chains.get(pref, chains["mixed"]):
        p = level_dir / fname
        if p.is_file():
            return p
    jsons = sorted(level_dir.glob("*.json"))
    return jsons[0] if jsons else None


def _load_ordered_roadmap_topics(level_dir: Path, roadmap_json: Path | None) -> list[dict]:
    """
    Load roadmap topics in strict learning order.
    """
    if not roadmap_json or not roadmap_json.is_file():
        raise HTTPException(status_code=404, detail="roadmap_missing")
        
    try:
        with open(roadmap_json, encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError:
        raise HTTPException(status_code=500, detail="malformed_json")
        
    topics = data.get("roadmap") or []
    if not isinstance(topics, list) or len(topics) == 0:
        raise HTTPException(status_code=404, detail="empty_roadmap")
        
    topics = [t for t in topics if isinstance(t, dict)]
    topics.sort(key=lambda x: x.get("order", 999))
    return topics


def _extract_subtopics(topic: dict) -> list[dict]:
    """
    Extract subtopics dynamically from any list field in topic.
    Supports: articles, steps, videos, resources, etc.
    """
    subtopics = None
    for key, value in topic.items():
        if key == "roadmap":
            continue
        if isinstance(value, list):
            subtopics = value
            break
    if not subtopics:
        return []
    return [s for s in subtopics if isinstance(s, dict)]


def _build_tasks_for_active_topic(active_topic: dict) -> list[dict]:
    """
    Build tasks from ONE active topic only.
    Topic is group header; articles are tasks.
    """
    tasks: list[dict] = []
    main_topic = str(active_topic.get("title") or "Topic").strip()
    topic_id = str(active_topic.get("subtopic_id") or main_topic).strip()
    subtopics = _extract_subtopics(active_topic)

    if subtopics:
        for idx, sub in enumerate(subtopics):
            title = str(sub.get("title") or main_topic).strip()
            sub_id = sub.get("id") or sub.get("subtopic_id") or title or f"{topic_id}_{idx + 1}"
            time_estimate = (
                sub.get("read_time")
                or sub.get("duration")
                or sub.get("minutes")
                or 15
            )
            try:
                minutes = int(time_estimate)
            except (TypeError, ValueError):
                minutes = 15

            resource_url = sub.get("url")
            tasks.append(
                {
                    "title": title,
                    "topic": main_topic,
                    "topic_id": topic_id,
                    "subtopic_id": str(sub_id),
                    "time_estimate": max(minutes, 1),
                    "resources": (
                        [
                            {
                                "type": "resource",
                                "title": title,
                                "url": resource_url,
                            }
                        ]
                        if resource_url
                        else []
                    ),
                }
            )
    else:
        # Edge case: topic has no articles -> fallback single topic task
        tasks.append(
            {
                "title": main_topic,
                "topic": main_topic,
                "topic_id": topic_id,
                "subtopic_id": topic_id,
                "time_estimate": 15,
                "resources": [],
            }
        )
    return tasks


def _ensure_same_user(user_id: str, user: User) -> None:
    if user_id in ("me", str(user.id)):
        return
    raise HTTPException(status_code=403, detail="Not allowed to access this user")


def _tasks_for_today(db: Session, user: User, today: date) -> list[UserTask]:
    by_assigned = (
        db.query(UserTask)
        .filter(
            UserTask.user_email == user.email,
            UserTask.assigned_date == today,
        )
        .order_by(UserTask.id)
        .all()
    )
    if by_assigned:
        return by_assigned

    return (
        db.query(UserTask)
        .join(TodayPlan, UserTask.plan_id == TodayPlan.id)
        .filter(
            UserTask.user_email == user.email,
            TodayPlan.plan_date == today,
        )
        .order_by(UserTask.id)
        .all()
    )


def _serialize_task(t: UserTask) -> dict:
    completed = (t.status or "").lower() == "completed"
    return {
        "id": t.id,
        "plan_id": t.plan_id,
        "topic_id": t.topic_id,
        "title": t.title,
        "topic": t.topic,
        "domain": t.domain,
        "level": t.level,
        "status": t.status,
        "completed": completed,
        "time_estimate": t.time_estimate,
        "priority": t.priority,
        "progress_spent": t.progress_spent,
        "description": t.description,
        "resources": t.resources or [],
    }


@router.get("/user/{user_id}")
def get_user_profile(
    user_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _ensure_same_user(user_id, user)
    onboarding = db.query(UserOnboarding).filter(UserOnboarding.email == user.email).first()
    domain = onboarding.domain if onboarding else None
    return {
        "id": user.id,
        "name": user.username,
        "username": user.username,
        "domain": domain,
        "email": user.email,
    }


@router.get("/tasks/today/{user_id}")
def get_today_tasks(
    user_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _ensure_same_user(user_id, user)
    today = date.today()
    rows = _tasks_for_today(db, user, today)
    return [_serialize_task(t) for t in rows]


@router.get("/roadmap/{domain}")
def get_roadmap_levels(
    domain: str,
    user: User = Depends(get_current_user),
):
    _ = user  # require login
    folder = resolve_domain_folder(domain)
    if not folder:
        return {"domain": domain, "levels": []}

    levels: list[str] = []
    for child in folder.iterdir():
        if child.is_dir() and not child.name.startswith("."):
            levels.append(child.name)

    levels.sort(key=lambda x: LEVEL_ORDER.get(x, 99))
    return {"domain": domain, "levels": levels, "guides_folder": folder.name}


@router.get("/tasks/generate/{domain}")
def generate_today_tasks(
    domain: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    level: str | None = Query(default=None, description="Basics | Intermediate | Advanced"),
    force: bool = Query(default=False),
):
    """Create today's tasks from strict Topic->Articles roadmap order."""
    onboarding = db.query(UserOnboarding).filter(UserOnboarding.email == user.email).first()
    domain_display = domain
    if onboarding and onboarding.domain:
        domain_display = onboarding.domain

    folder = resolve_domain_folder(domain_display)
    if not folder:
        raise HTTPException(
            status_code=404,
            detail=f"No guides found for domain '{domain_display}'. Add guides/{domain}/…",
        )

    level_dir, level_name = resolve_level_dir(folder, level or (onboarding.skill_level if onboarding else None))
    if not level_dir.is_dir():
        raise HTTPException(
            status_code=404,
            detail=f"Level folder missing: {folder.name}/{level_name}",
        )

    pref = onboarding.preferred_study_method if onboarding else "mixed"
    roadmap_json = pick_roadmap_json(level_dir, pref)
    topics = _load_ordered_roadmap_topics(level_dir, roadmap_json)
    if not topics:
        raise HTTPException(
            status_code=404,
            detail=f"No roadmap topics found under {folder.name}/{level_name}.",
        )

    today = date.today()
    existing = _tasks_for_today(db, user, today)
    if existing and not force:
        return [_serialize_task(t) for t in existing]

    if force and existing:
        plan_ids = {t.plan_id for t in existing if t.plan_id}
        for t in existing:
            db.delete(t)
        for pid in plan_ids:
            if pid:
                pl = db.query(TodayPlan).filter(TodayPlan.id == pid).first()
                if pl:
                    db.delete(pl)
        db.flush()

    all_user_tasks = (
        db.query(UserTask)
        .filter(UserTask.user_email == user.email)
        .all()
    )
    completed_titles = {
        t.title for t in all_user_tasks if t.title and (t.status or "").lower() == "completed"
    }

    active_topic = None
    for topic in topics:
        subtopics = _extract_subtopics(topic)
        if subtopics:
            titles = [str(s.get("title") or "").strip() for s in subtopics if str(s.get("title") or "").strip()]
            if not titles:
                active_topic = topic
                break
            if not all(t in completed_titles for t in titles):
                active_topic = topic
                break
        else:
            fallback_title = str(topic.get("title") or "").strip()
            if fallback_title and fallback_title not in completed_titles:
                active_topic = topic
                break

    if not active_topic:
        active_topic = topics[0]

    topic_tasks = _build_tasks_for_active_topic(active_topic)
    remaining_tasks = [t for t in topic_tasks if t["title"] not in completed_titles]
    picked = remaining_tasks
    if not picked:
        return []

    plan_key = f"daily_{folder.name}_{level_name}_{today.isoformat()}"
    plan = TodayPlan(
        user_email=user.email,
        topic_id=plan_key,
        topic_name=f"Today's plan · {folder.name} · {level_name}",
        plan_date=today,
        status="active",
    )
    db.add(plan)
    db.flush()

    created: list[UserTask] = []
    for task_item in picked:
        row = UserTask(
            user_email=user.email,
            plan_id=plan.id,
            topic_id=str(task_item["topic_id"]),
            title=str(task_item["title"]),
            topic=str(task_item["topic"]),
            subtopic_id=str(task_item["subtopic_id"]),
            domain=folder.name,
            level=level_name,
            learning_type=pref,
            description=f"{level_name}: {task_item['title']}",
            time_estimate=int(task_item["time_estimate"]),
            status="pending",
            priority="medium",
            progress_spent=0,
            resources=task_item["resources"],
            tips=None,
            assigned_date=today,
        )
        db.add(row)
        created.append(row)

    db.commit()
    for r in created:
        db.refresh(r)
    return [_serialize_task(t) for t in created]


def _collect_folder_resources(topic_dir: Path, guides_root: Path) -> list[dict]:
    out: list[dict] = []
    video_ext = {".mp4", ".webm", ".mov", ".mkv"}
    for f in sorted(topic_dir.iterdir(), key=lambda p: p.name.lower()):
        if not f.is_file() or f.name.startswith("."):
            continue
        ext = f.suffix.lower()
        try:
            rel = f.relative_to(guides_root).as_posix()
        except ValueError:
            rel = f.name
        url = f"/guides/{rel}"
        if ext in video_ext:
            kind = "video"
        elif ext == ".pdf":
            kind = "pdf"
        elif ext in (".html", ".htm"):
            kind = "link"
        elif ext in (".md", ".txt"):
            kind = "article"
        else:
            kind = "file"
        out.append({"type": kind, "title": f.stem.replace("_", " "), "url": url, "source": "file"})
    return out


def _steps_as_resources(raw_topic: dict | None) -> list[dict]:
    if not raw_topic:
        return []
    steps = raw_topic.get("steps") or []
    articles = raw_topic.get("articles") or []
    if not steps and isinstance(articles, list):
        steps = articles
    out: list[dict] = []
    for step in steps:
        if not isinstance(step, dict):
            continue
        out.append(
            {
                "type": step.get("type") or ("article" if step.get("read_time") else "resource"),
                "title": step.get("title") or "Resource",
                "url": step.get("url"),
                "duration": step.get("duration"),
                "read_time": step.get("read_time"),
                "goal": step.get("goal"),
                "source": "roadmap",
            }
        )
    return out


@router.get("/resources")
def list_resources(
    domain: str = Query(..., min_length=1),
    level: str = Query(..., min_length=1),
    topic: str = Query(..., min_length=1),
    user: User = Depends(get_current_user),
):
    _ = user
    folder = resolve_domain_folder(domain)
    if not folder:
        return []

    level_dir, level_name = resolve_level_dir(folder, level)
    if not level_dir.is_dir():
        return []

    topic_clean = topic.strip()
    topic_norm = _compact_alnum(topic_clean)

    for child in level_dir.iterdir():
        if not child.is_dir():
            continue
        if (
            child.name == topic_clean
            or child.name.lower() == topic_clean.lower()
            or _compact_alnum(child.name) == topic_norm
        ):
            return _collect_folder_resources(child, GUIDES_DIR)

    onboarding = None  # optional json fallback — use Hybrid-style discovery
    roadmap_json = pick_roadmap_json(level_dir, "mixed")
    topics = _load_ordered_roadmap_topics(level_dir, roadmap_json)

    raw_match = None
    for row in topics:
        title = str(row.get("title") or "")
        sid = str(row.get("subtopic_id") or title)
        if (
            title == topic_clean
            or sid == topic_clean
            or title.lower() == topic_clean.lower()
            or _compact_alnum(title) == topic_norm
            or _compact_alnum(sid) == topic_norm
        ):
            raw_match = row
            break

    return _steps_as_resources(raw_match if isinstance(raw_match, dict) else None)


@router.get("/quiz/{domain}")
def get_quiz_questions(domain: str, user: User = Depends(get_current_user)):
    """
    Returns a dynamic quiz for the domain based on user's current progress.
    Stub implementation: returns dummy questions for the demo.
    """
    return {
        "domain": domain,
        "questions": [
            {
                "id": 1,
                "question": "What is a core principle of this domain?",
                "options": ["Performance", "Security", "Scalability", "All of the above"],
                "answer": "All of the above"
            },
            {
                "id": 2,
                "question": "Which tool is commonly used here?",
                "options": ["Webpack", "Git", "Docker", "VS Code"],
                "answer": "Git"
            },
            {
                "id": 3,
                "question": "How do you optimize assets?",
                "options": ["Caching", "Lazy loading", "Minification", "All of the above"],
                "answer": "All of the above"
            }
        ]
    }
