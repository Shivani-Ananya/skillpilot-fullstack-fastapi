"""
Reports API: real analytics computed from user_tasks and dashboard_state.

Endpoints:
- GET  /api/reports/dashboard   — focus time, tasks done, consistency, burnout,
                                   daily focus per weekday, burnout trend (last 7 days),
                                   task category breakdown, AI insights.
- POST /api/reports/reflection  — save weekly reflection text (well / slow).
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from db import get_db
from db_table import DashboardState, User, UserTask, Reflection
from deps import get_current_user

router = APIRouter(prefix="/api/reports", tags=["Reports"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _week_bucket(assigned: date | None, today: date) -> int | None:
    """Return 0-6 weekday index if within last 7 days, else None."""
    if not assigned:
        return None
    delta = (today - assigned).days
    if 0 <= delta <= 6:
        return assigned.weekday()  # 0=Mon, 6=Sun
    return None


def _ai_insights(
    completed: int,
    total: int,
    focus_hours: float,
    daily_focus: list[float],
    burnout: int,
) -> list[str]:
    import os
    try:
        import google.generativeai as genai
    except ImportError:
        genai = None

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    
    if genai and api_key:
        try:
            genai.configure(api_key=api_key)
            model = genai.GenerativeModel("gemini-1.5-flash")
            prompt = f"""
            Act as an encouraging AI learning coach. Based on this student's weekly data:
            - Completed {completed} out of {total} tasks.
            - Total focus hours: {focus_hours:.1f}
            - Daily focus hours (Mon-Sun): {daily_focus}
            - Burnout risk score: {burnout}/100
            
            Give 3 short, punchy, encouraging bullet points with an emoji at the start of each.
            Keep them very concise (max 15 words each). Format as plain text list.
            """
            response = model.generate_content(prompt)
            if response and response.text:
                return [line.strip().lstrip("-*123. ") for line in response.text.split("\n") if line.strip()]
        except Exception as e:
            print(f"[AI Coaching Error]: {e}")
            pass # Fallback to local logic
            
    # Fallback to local logic if no API key or API fails
    insights: list[str] = []
    if total == 0:
        insights.append("No tasks recorded yet — start your first session from the Dashboard!")
        return insights

    rate = round((completed / total) * 100) if total else 0
    if rate >= 80:
        insights.append(f"🔥 Excellent completion rate ({rate}%) — keep the momentum!")
    elif rate >= 50:
        insights.append(f"📈 Solid progress ({rate}% completion) — aim for 80% next week.")
    else:
        insights.append(f"⚠️ Only {rate}% tasks completed — try breaking tasks into smaller chunks.")

    max_focus = max(daily_focus) if daily_focus else 0
    if max_focus > 0:
        best_day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][daily_focus.index(max_focus)]
        insights.append(f"🎯 Your best focus day was {best_day} ({max_focus:.1f}h) — protect that slot.")

    if burnout > 70:
        insights.append("😰 Burnout score is high — schedule lighter days and take breaks.")
    elif burnout > 40:
        insights.append("⚡ Moderate burnout detected — balance deep work with recovery.")
    else:
        insights.append("💚 Burnout under control — sustainable pace, great work!")

    return insights


# ---------------------------------------------------------------------------
# GET /api/reports/dashboard
# ---------------------------------------------------------------------------

@router.get("/dashboard")
def get_reports_dashboard(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = date.today()
    seven_days_ago = today - timedelta(days=7)

    # Fetch all user tasks
    all_tasks: list[UserTask] = (
        db.query(UserTask)
        .filter(UserTask.user_email == user.email)
        .all()
    )

    completed_tasks = [t for t in all_tasks if (t.status or "").lower() == "completed"]
    total_tasks = len(all_tasks)
    num_completed = len(completed_tasks)

    # Total focus time from progress_spent (seconds → hours)
    total_seconds = sum(t.progress_spent or 0 for t in all_tasks)
    focus_hours = round(total_seconds / 3600, 1)

    # Daily focus per weekday (last 7 days)
    daily_focus_seconds: list[float] = [0.0] * 7  # index 0=Mon
    for t in all_tasks:
        bucket = _week_bucket(t.assigned_date, today)
        if bucket is not None:
            daily_focus_seconds[bucket] += t.progress_spent or 0
    daily_focus = [round(s / 3600, 2) for s in daily_focus_seconds]

    # Burnout trend (approximate: pending tasks per day last 7 days)
    burnout_trend: list[int] = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        pending = sum(
            1 for t in all_tasks
            if t.assigned_date == day and (t.status or "").lower() == "pending"
        )
        burnout_trend.append(min(100, pending * 12))  # scale: 0-8 pending → 0-100

    # Consistency (% days in last 7 where at least 1 task was completed)
    days_with_completion = set()
    for t in completed_tasks:
        if t.assigned_date and (today - t.assigned_date).days <= 7:
            days_with_completion.add(t.assigned_date)
    consistency_pct = round(len(days_with_completion) / 7 * 100)

    # Task category breakdown by domain/topic
    category_count: dict[str, int] = defaultdict(int)
    for t in all_tasks:
        label = t.domain or t.topic or "General"
        # Shorten to first 20 chars for display
        category_count[label[:20]] += 1
    # Top 4 categories
    sorted_cats = sorted(category_count.items(), key=lambda x: x[1], reverse=True)[:4]
    category_labels = [c[0] for c in sorted_cats]
    category_values = [c[1] for c in sorted_cats]

    # Skipped tasks (pending + past assigned date)
    skipped = sum(
        1 for t in all_tasks
        if (t.status or "").lower() == "pending"
        and t.assigned_date
        and t.assigned_date < today
    )

    # Dashboard state for stored stats
    state = db.query(DashboardState).filter(DashboardState.email == user.email).first()
    burnout_score = state.burnout_score if state else 0
    streak = state.streak_days if state else 0
    stored_consistency = state.consistency_score if state else 0
    # Prefer computed if we have data, else stored
    final_consistency = consistency_pct if total_tasks > 0 else stored_consistency

    # Delta for burnout tile
    current_burnout = burnout_trend[-1] if burnout_trend else burnout_score
    prev_burnout = burnout_trend[-2] if len(burnout_trend) >= 2 else burnout_score
    delta = current_burnout - prev_burnout
    burnout_delta_str = f"{abs(delta)}%" if delta == 0 else (f"-{abs(delta)}%" if delta < 0 else f"+{abs(delta)}%")

    # Radial consistency matrix (4 weeks × 7 days)
    radial_matrix: list[list[float]] = []
    for week_offset in range(3, -1, -1):  # week_offset 3 = oldest, 0 = current
        week_row: list[float] = []
        for day_idx in range(7):
            target_day = today - timedelta(weeks=week_offset) + timedelta(days=day_idx - today.weekday())
            done_that_day = sum(
                1 for t in completed_tasks if t.assigned_date == target_day
            )
            total_that_day = sum(
                1 for t in all_tasks if t.assigned_date == target_day
            )
            intensity = (done_that_day / total_that_day) if total_that_day > 0 else 0.0
            week_row.append(round(intensity, 2))
        radial_matrix.append(week_row)

    ai_insights = _ai_insights(
        num_completed, total_tasks, focus_hours, daily_focus, current_burnout
    )

    # Productivity score: weighted composite (0-100)
    # 50% completion rate + 30% streak bonus + 20% focus ratio
    completion_rate = round((num_completed / total_tasks) * 100) if total_tasks else 0
    streak_bonus = min(streak * 5, 30)  # every streak day = 5pts, cap at 30
    focus_ratio = min(int((focus_hours / 2.0) * 20), 20)  # 2h/day target = 20pts, cap at 20
    productivity_score = min(100, round(completion_rate * 0.5 + streak_bonus + focus_ratio))
    pending_tasks = sum(1 for t in all_tasks if (t.status or "").lower() != "completed")

    return {
        "focusTimeTotal": str(focus_hours),
        "tasksDone": str(num_completed),
        "consistencyPct": final_consistency,  # int, not string — % sign added by frontend
        "burnoutDelta": burnout_delta_str,
        "streakDays": streak,
        "productivityScore": productivity_score,
        "pendingTasks": pending_tasks,
        "weeklySummary": (
            f"✨ {num_completed} tasks completed this week · "
            f"{focus_hours}h focused · "
            f"{final_consistency}% consistency"
        ),
        "dailyFocus": daily_focus,
        "burnoutTrend": burnout_trend,
        "radialMatrix": radial_matrix,
        "categoryLabels": category_labels or ["Tasks"],
        "categoryValues": category_values or [total_tasks or 1],
        "completedTasks": num_completed,
        "skippedTasks": skipped,
        "highPriorityCompletion": round(
            sum(1 for t in completed_tasks if (t.priority or "").lower() == "high")
            / max(sum(1 for t in all_tasks if (t.priority or "").lower() == "high"), 1)
            * 100
        ),
        "lowPrioritySkipRate": round(
            sum(1 for t in all_tasks if (t.priority or "").lower() == "low" and (t.status or "").lower() != "completed")
            / max(sum(1 for t in all_tasks if (t.priority or "").lower() == "low"), 1)
            * 100
        ),
        "aiInsights": ai_insights,
        "extraInsight": (
            f"You have completed {num_completed} out of {total_tasks} tasks. "
            f"Total time studied: {focus_hours}h."
        ),
    }


# ---------------------------------------------------------------------------
# POST /api/reports/reflection
# ---------------------------------------------------------------------------

class ReflectionBody(BaseModel):
    went_well: str = ""
    slowed_down: str = ""


@router.post("/reflection", status_code=201)
def save_reflection(
    body: ReflectionBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not body.went_well.strip() and not body.slowed_down.strip():
        raise HTTPException(status_code=422, detail="Please provide at least one reflection entry.")

    today = date.today()
    content_combined = f"Went well: {body.went_well}\nSlowed down: {body.slowed_down}"
    
    # Try real LLM if configured
    import os
    try:
        import google.generativeai as genai
    except ImportError:
        genai = None

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    ai_feedback = "Great reflection. Keep focusing on what went well and try to mitigate the friction you experienced."
    if "distract" in body.slowed_down.lower():
        ai_feedback = "Consider using the Dashboard Focus mode more often to eliminate distractions."
        
    if genai and api_key:
        try:
            genai.configure(api_key=api_key)
            model = genai.GenerativeModel("gemini-1.5-flash")
            prompt = f"""
            A student has written a weekly reflection on their learning:
            What went well: "{body.went_well}"
            What slowed them down: "{body.slowed_down}"
            
            Give a very short, compassionate 1-sentence response (max 20 words) with actionable advice for next week.
            """
            response = model.generate_content(prompt)
            if response and response.text:
                ai_feedback = response.text.strip()
        except Exception as e:
            print(f"[AI Reflection Error]: {e}")
            pass
            
    reflection = Reflection(
        user_email=user.email,
        content=content_combined.strip(),
        ai_feedback=ai_feedback
    )
    db.add(reflection)
    db.commit()

    print(f"[Reflection Saved] user={user.email} date={today}")

    return {
        "message": "Reflection saved successfully.",
        "date": today.isoformat(),
        "ai_feedback": ai_feedback
    }


# ---------------------------------------------------------------------------
# GET /api/reports/analytics
# Extended analytics: daily/weekly/monthly completion, streak history,
# productivity score, pending/completed counts, focus hours, category dist.
# All computed directly from user_tasks — no extra tables needed.
# ---------------------------------------------------------------------------

@router.get("/analytics")
def get_analytics(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = date.today()

    all_tasks: list[UserTask] = (
        db.query(UserTask)
        .filter(UserTask.user_email == user.email)
        .all()
    )

    completed_tasks = [t for t in all_tasks if (t.status or "").lower() == "completed"]
    pending_tasks  = [t for t in all_tasks if (t.status or "").lower() != "completed"]
    total_tasks    = len(all_tasks)
    num_completed  = len(completed_tasks)

    # ---- Focus hours (all time) ----
    total_seconds = sum(t.progress_spent or 0 for t in all_tasks)
    focus_hours = round(total_seconds / 3600, 1)

    # ---- Streak & streak history (last 14 calendar days) ----
    state = db.query(DashboardState).filter(DashboardState.email == user.email).first()
    streak_days = state.streak_days if state else 0

    streak_history: list[int] = []
    for offset in range(13, -1, -1):  # oldest → today
        day = today - timedelta(days=offset)
        had_completion = any(t.assigned_date == day for t in completed_tasks)
        streak_history.append(1 if had_completion else 0)

    # ---- Productivity score ----
    completion_rate = round((num_completed / total_tasks) * 100) if total_tasks else 0
    streak_bonus    = min(streak_days * 5, 30)   # 5pts/day, max 30
    focus_ratio     = min(int((focus_hours / 2.0) * 20), 20)  # 2h target/day = 20pts
    productivity_score = min(100, round(completion_rate * 0.5 + streak_bonus + focus_ratio))

    # ---- Daily completion — last 30 days ----
    daily_completion: dict[str, dict] = {}
    for offset in range(29, -1, -1):
        day = today - timedelta(days=offset)
        day_str = day.isoformat()
        day_total = sum(1 for t in all_tasks if t.assigned_date == day)
        day_done  = sum(1 for t in completed_tasks if t.assigned_date == day)
        daily_completion[day_str] = {"done": day_done, "total": day_total}

    # ---- Weekly completion — last 12 ISO weeks ----
    weekly_completion: list[dict] = []
    seen_weeks: set[str] = set()
    for offset in range(83, -1, -1):  # 12 weeks = 84 days
        day = today - timedelta(days=offset)
        iso_year, iso_week, _ = day.isocalendar()
        week_key = f"{iso_year}-W{iso_week:02d}"
        if week_key in seen_weeks:
            continue
        seen_weeks.add(week_key)
        # Collect all tasks assigned during this ISO week
        week_tasks     = [t for t in all_tasks     if t.assigned_date and t.assigned_date.isocalendar()[1] == iso_week and t.assigned_date.year == iso_year]
        week_completed = [t for t in completed_tasks if t.assigned_date and t.assigned_date.isocalendar()[1] == iso_week and t.assigned_date.year == iso_year]
        weekly_completion.append({
            "week":  week_key,
            "done":  len(week_completed),
            "total": len(week_tasks),
        })

    # ---- Monthly completion — last 6 months ----
    monthly_completion: list[dict] = []
    seen_months: set[str] = set()
    for offset in range(179, -1, -1):  # 6 months ≈ 180 days
        day = today - timedelta(days=offset)
        month_key = f"{day.year}-{day.month:02d}"
        if month_key in seen_months:
            continue
        seen_months.add(month_key)
        month_tasks     = [t for t in all_tasks     if t.assigned_date and t.assigned_date.year == day.year and t.assigned_date.month == day.month]
        month_completed = [t for t in completed_tasks if t.assigned_date and t.assigned_date.year == day.year and t.assigned_date.month == day.month]
        monthly_completion.append({
            "month": month_key,
            "done":  len(month_completed),
            "total": len(month_tasks),
        })

    # ---- Category distribution (all tasks) ----
    cat_count: dict[str, int] = defaultdict(int)
    for t in all_tasks:
        label = (t.domain or t.topic or "General")[:20]
        cat_count[label] += 1
    category_distribution = dict(sorted(cat_count.items(), key=lambda x: x[1], reverse=True))

    return {
        "productivityScore":  productivity_score,
        "streakDays":         streak_days,
        "streakHistory":      streak_history,       # list[int] 0/1, last 14 days oldest→newest
        "dailyCompletion":    daily_completion,      # {date: {done, total}}, last 30 days
        "weeklyCompletion":   weekly_completion,     # [{week, done, total}], last 12 weeks
        "monthlyCompletion":  monthly_completion,    # [{month, done, total}], last 6 months
        "pendingTasks":       len(pending_tasks),
        "completedTasks":     num_completed,
        "focusHours":         focus_hours,
        "categoryDistribution": category_distribution,
    }
