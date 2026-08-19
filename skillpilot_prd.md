# SkillPilot — Product Requirements Document

> **Stack:** FastAPI + PostgreSQL (backend) · Vanilla HTML/CSS/JS (frontend)  
> **Domains supported:** Web Development, UI/UX Design  
> **As of:** July 2026

---

## 🧭 Product Vision

SkillPilot is a **human-centered, AI-assisted learning OS** that helps users build skills intentionally through personalized roadmaps, daily focused tasks, adaptive planning, and reflection-based analytics — all in a calm "deep work" aesthetic.

---

## ✅ Feature Status Overview

| # | Feature | Status |
|---|---------|--------|
| 1 | Login (Email + Password) | ✅ Done |
| 2 | Signup with Email OTP Verification | ✅ Done |
| 3 | Forgot Password / Reset via OTP | ✅ Done |
| 4 | Google OAuth (backend) | ✅ Done |
| 5 | Google Sign-In (frontend flow) | ❌ Not Done |
| 6 | Onboarding Wizard | ✅ Done |
| 7 | Dashboard — Today's Tasks | ✅ Done |
| 8 | Dashboard — Streak / Focus Stats | ⚠️ Partial |
| 9 | Daily Task Generation from Roadmap | ✅ Done |
| 10 | Task Completion & Progress Tracking | ✅ Done |
| 11 | Focus Timer (in-dashboard) | ✅ Done |
| 12 | Plan Management API | ✅ Done (but unused by frontend) |
| 13 | Roadmap Viewer | ❌ Hardcoded / Not integrated |
| 14 | Planner Page | 🐛 Broken (hardcoded date bug) |
| 15 | Reports / Analytics Page | ⚠️ Partial (mock data only) |
| 16 | Reports Backend Endpoints | ❌ Not Done |
| 17 | Reflection Journaling | ❌ Not Done |
| 18 | Profile Page | 🐛 Broken (all actions mocked) |
| 19 | AI Insights / Coaching | ❌ Not Done |
| 20 | Multi-Domain Guide Content | ⚠️ Partial (Web Dev only complete) |
| 21 | Password Reset Requirements UI | 🐛 Broken (DOM elements missing) |
| 22 | Mobile Responsiveness | ❌ Not Done |
| 23 | Push Notifications / Reminders | ❌ Not Done |

---

## 📋 Feature Deep Dive

---

### 1. Authentication — Login
**Status: ✅ DONE**

**What's built:**
- `POST /api/v1/auth/login` — Email + bcrypt password verify → JWT issued
- Google account vs local account conflict detection (tells user to use Google button)
- Email enumeration mitigation — same `401` for missing user or wrong password
- `login.html` + `login.css` + `login.js` — Full UI with animated slideshow, toast messages, password visibility toggle, doodle background

**Known issues:**
- SMTP credentials are printed to console in `auth_routes.py` lines 51–52 (security leak — remove before production)

---

### 2. Signup with Email OTP
**Status: ✅ DONE**

**What's built:**
- `POST /auth/send-verification-otp` — Generates 6-digit OTP, sends via Gmail SMTP, 10-min expiry
- `POST /auth/verify-otp` — Validates OTP, creates user, issues JWT atomically
- `signup.html` + `signup.js` — Real-time password strength meter (4 bars), match validation, OTP modal step
- Duplicate email detection (409)

**Critical issue:**
- OTP is stored in a Python in-memory `dict` (`_otp_store`) — **wiped every time the server restarts**. Any user mid-signup loses their OTP. Fix: move to Redis or a DB table.
- No rate-limiting on OTP send endpoint — can spam SMTP

---

### 3. Forgot Password / Reset
**Status: ✅ DONE**

**What's built:**
- `POST /auth/forgot-password/send-otp` — Validates account exists, sends OTP
- `POST /auth/forgot-password/reset` — Validates OTP, updates hashed password
- `reset_pass.html` — OTP entry + new password with strength bar

**Bug found:**
- Password requirement items (`#req-len`, `#req-upper`, `#req-num`, `#req-special`) are referenced in JS but **the matching HTML elements don't exist** in `reset_pass.html`. The requirements display is completely invisible — `setReq()` silently fails on null. The requirements CSS is defined but no HTML to attach to.

---

### 4. Google OAuth
**Status: Backend ✅ Done / Frontend ❌ Not Done**

**What's built (backend):**
- `POST /api/v1/auth/google` — Verifies Google ID token via `google.oauth2.id_token`, upserts user with `provider='google'`, issues JWT
- Client ID auto-discovered from `GOOGLE_CLIENT_ID` env or `client_secret*.json` file

**What's missing (frontend):**
- The "Continue with Google" button in `login.html` shows a hint message ("Google Sign-In will connect here once OAuth is configured") — **no actual OAuth redirect or credential flow is triggered**
- `google-sign-in.js` exists but the credential callback is never wired for the real One Tap / redirect flow
- Authorized JavaScript origins not configured in Google Cloud Console for `localhost:1234`

---

### 5. Onboarding Wizard
**Status: ✅ DONE**

**What's built:**
- `onboarding.html` (36-line shell) + `onboarding.js` (683 lines, all UI dynamically generated)
- 4 steps: Domain picker → Skill level → Goal & timeline → Daily rhythm
- `POST /api/v1/onboarding/me` saves all preferences
- `GET /api/v1/onboarding/me` hydrates the form on revisit
- Redirects to dashboard on completion

**Gap:**
- The domain grid shows **16 domains** (AI/ML, Data Science, Cybersecurity, Cloud, DevOps, IoT, Game Dev, Blockchain, etc.) but only **Web Dev and UI/UX have guide content** in `guides/`. Selecting any other domain will generate empty task lists.

---

### 6. Dashboard — Today's Tasks
**Status: ✅ DONE**

**What's built:**
- `GET /api/tasks/generate/{domain}` — Reads guide JSON files, finds next uncompleted topic in learning order, creates tasks for today automatically
- `GET /api/tasks/today/{user_id}` — Returns today's tasks from DB
- `PUT /api/v1/tasks/{task_id}` — Syncs task status + progress_spent to backend
- `GET /api/resources?domain=&level=&topic=` — Loads resource links per task
- `dashboard-app.js` (752 lines) — Renders Current Focus / Upcoming / Completed sections, task card expansion, resource panel
- LocalStorage fallback — tasks cached per user ID for offline resilience

**What's missing:**
- Manual task creation from the UI
- "Attend Quiz" button exists in expanded task view but has **no event handler** — pure stub
- Task drag-and-drop reordering

---

### 7. Dashboard — Focus Timer
**Status: ✅ DONE**

**What's built:**
- Full-screen focus mode (blur overlay) accessible per task
- Start / Pause / Exit timer
- On pause/exit, syncs elapsed seconds to `progress_spent` via `PUT /api/v1/tasks/{task_id}`
- Visual progress bar per task computed from `progress_spent / (time_estimate * 60)`

---

### 8. Dashboard — Streak & Consistency Stats
**Status: ⚠️ PARTIAL**

**What's built:**
- DB table `DashboardState` stores `streak_days`, `focus_time_minutes`, `consistency_score`, `burnout_score`
- `GET /api/v1/dashboard/me` and `PATCH /api/v1/dashboard/update` endpoints exist and work
- UI widgets display streak, consistency, focus time

**What's missing:**
- **No server-side streak calculation** — `streak_days` is never auto-incremented. It can only be changed by manually calling `PATCH /dashboard/update`.
- `weeklyConsistency` in the dashboard JS falls back to a computed formula when `consistency_score` is 0 — so the widget looks populated even with no real data
- Burnout score is computed client-side from pending task count, not from real activity history

---

### 9. Plan Management (API)
**Status: ✅ Done (API) / ⚠️ Orphaned (Frontend)**

**What's built (backend):**
- `GET /api/v1/today-plan` — Active plan + tasks
- `POST /api/v1/create-plan` — Topic-linked plan creation
- `POST /api/v1/create-task` — Task requiring plan_id + topic_id
- `PATCH /api/v1/complete-task/{id}` — Individual task completion
- `PATCH /api/v1/complete-plan/{id}` — Plan completion (blocked until all tasks done)
- `POST /api/v1/switch-topic` — Archives current plan, starts new one

**Critical gap:**
- **No frontend page calls these endpoints.** `dashboard-app.js` uses the `/api/tasks/generate/` and `/api/tasks/today/` routes from `dynamic_routes.py` instead. The entire Plan API is functional but unreachable from the UI.

---

### 10. Roadmap Viewer
**Status: ❌ HARDCODED / NOT INTEGRATED**

**What appears built:**
- `roadmap.html` — Beautiful curved SVG Bezier path with 10 milestone nodes, completion animations, confetti on final node, right-side info panel with steps

**Reality:**
- **All 10 nodes are hardcoded for an AI/ML learning path** inside an inline `<script>` tag — not loaded from any backend
- Steps 0 and 1 are hardcoded `status: "completed"`, step 2 as `"current"`, rest `"locked"`
- Step completion is saved only to localStorage (`skillpilot_steps_v2`)
- **Zero API endpoints called** — the page is completely static
- **No connection to the user's actual domain** (a Web Dev student sees the AI roadmap)
- `GET /api/v1/roadmap/me` exists and returns the correct data but `roadmap.html` ignores it

---

### 11. Planner Page
**Status: 🐛 BROKEN**

**What appears built:**
- `planner.html` (1,015 lines) — Full month calendar, task badges per day, task add/edit/delete modal, past date protection

**Critical bugs:**
- **Hardcoded "today" date**: `getTodayKey()` returns the string `'2026-04-28'` — a hardcoded literal, not `new Date()`. So "today" is always **April 28, 2026** regardless of the real date. Current date is July 2026, so "today" appears in the past and shows as locked.
- **No backend connection**: All tasks are saved to `localStorage` key `skillpilot_planner_fixed_final` — completely decoupled from the `user_tasks` DB table
- Tasks planned in the Planner and tasks generated in the Dashboard are **two completely separate data systems** that don't talk to each other

---

### 12. Reports & Analytics Page
**Status: ⚠️ PARTIAL (UI only, all mock data)**

**What's built:**
- `reports.html` — Full analytics UI: 4 stat tiles, focus bar chart, burnout trend line, 4-week radial heatmap (canvas), task completion donut, AI insight cards, reflection text areas

**Critical finding:**
- `reports.html` contains an **inline `<script>` block** that uses a hardcoded `mockData` object and never calls any API. The external `reports.js` file is **not imported** by `reports.html` — it exists but is unused.
- Neither `GET /api/reports/dashboard` nor `POST /api/reports/reflection` exist in the backend (not in `dynamic_routes.py`, `dashboard_routes.py`, or any other file)
- Reflection submit button shows a toast but **POSTs nowhere** — data is discarded
- All numbers (focus hours, tasks done, consistency, burnout) are hardcoded demo values

---

### 13. Profile Page
**Status: 🐛 BROKEN / ALL MOCKED**

**What appears built:**
- `profile.html` (902 lines) — Avatar, inline name/email/bio edit, dark/light mode toggle, focus session slider, notification toggles, change password, logout, session revocation, delete account

**Reality:**
- **Zero API calls anywhere in the file**
- Name/email edit saves to the DOM only (not persisted anywhere)
- Photo upload uses FileReader for local preview only — never uploaded to server
- Change password → `alert('✅ Password updated (demo)')` — no API call
- Logout → `alert('🔓 Logged out (demo)')` — does NOT clear `authToken` from localStorage
- Delete account → `confirm()` + `alert()` mock
- Page displays hardcoded placeholder user: **"Alex Johnson"** / **"alex.johnson@edustudy.me"** — not the logged-in user's data
- Appearance/notifications/productivity settings saved only to localStorage

---

## 🗄️ Database Tables

| Table | Status | Notes |
|-------|--------|-------|
| `users` | ✅ Complete | `password` nullable for Google users |
| `user_onboarding` | ✅ Complete | One row per user (email PK) |
| `today_plans` | ✅ Complete | Statuses: active / completed / archived |
| `user_tasks` | ✅ Complete | `resources` stored as JSON array |
| `dashboard_state` | ✅ Exists | Fields only updated manually via API, never auto-calculated |
| `reflections` | ❌ Missing | No table, no route, no model |
| OTP persistence table | ❌ Missing | OTPs currently in-memory Python dict |

---

## 🗺️ Guide Content Coverage

| Domain | Basics | Intermediate | Advanced |
|--------|--------|-------------|----------|
| Web Dev | ✅ (4 types) | ⚠️ Needs verification | ⚠️ Needs verification |
| UI/UX | ⚠️ Folder exists (no JSON files confirmed) | ❌ Missing | ❌ Missing |
| All other domains | ❌ | ❌ | ❌ |

---

## 🚦 Priority Roadmap (Suggested Next Steps)

### 🔴 Must Fix First (Blocking bugs)
| # | Fix | File |
|---|-----|------|
| 1 | Fix hardcoded `'2026-04-28'` in Planner | `planner.html` `getTodayKey()` |
| 2 | Add missing `req-len/upper/num/special` DOM elements | `reset_pass.html` |
| 3 | Remove `print(EMAIL_USER / EMAIL_PASS)` from auth | `auth_routes.py` L51–52 |
| 4 | Wire Profile page to `GET /api/v1/user/me` + logout that clears token | `profile.html` |

### 🟡 High Priority (Core features incomplete)
| # | Feature | Work needed |
|---|---------|-------------|
| 5 | Roadmap Viewer | Load from `GET /api/v1/roadmap/me` instead of hardcoded data |
| 6 | Reports backend | Build `GET /api/reports/dashboard` computing real stats from task data |
| 7 | Import `reports.js` in `reports.html` | Or merge inline script with real API call |
| 8 | Auto streak calculation | Increment `streak_days` server-side on daily task completion |
| 9 | OTP persistence | Move `_otp_store` to DB table or Redis |
| 10 | Connect Plan API to frontend | Dashboard should call `create-plan` + `complete-task` routes |

### 🟢 Nice to Have
| # | Feature |
|---|---------|
| 11 | Google Sign-In frontend (OAuth redirect flow) |
| 12 | Reflections backend endpoint + DB table |
| 13 | UI/UX guide content for Intermediate + Advanced |
| 14 | More domain guides (Data Science, AI/ML, etc.) |
| 15 | AI coaching integration (LLM API) |
| 16 | Mobile-responsive CSS breakpoints |
| 17 | Real avatar upload (multipart/form-data endpoint) |
| 18 | Push notification reminders |
| 19 | Quiz functionality (currently a button stub with no handler) |

---

## ⚙️ Technical Debt Summary

| Issue | File | Severity |
|-------|------|----------|
| OTP in-memory — lost on restart | `auth_routes.py` | 🔴 High |
| Planner "today" hardcoded to `'2026-04-28'` | `planner.html` | 🔴 High |
| `reports.js` not imported by `reports.html` | `reports.html` | 🔴 High |
| Profile page shows hardcoded "Alex Johnson" | `profile.html` | 🔴 High |
| Password reset requirement DOM elements missing | `reset_pass.html` | 🔴 High |
| Roadmap shows hardcoded AI/ML path for all users | `roadmap.html` | 🔴 High |
| Plan API (6 endpoints) unreachable from any frontend | Backend | 🟡 Medium |
| SMTP credentials printed to console | `auth_routes.py` | 🟡 Medium |
| Streak never auto-computed server-side | `dashboard_routes.py` | 🟡 Medium |
| Reports charts = 100% hardcoded mock data | `reports.html` | 🟡 Medium |
| Quiz button has no event handler | `dashboard-app.js` | 🟢 Low |
| 14 domains in onboarding but only 2 have guide content | `guides/` | 🟡 Medium |
