# SkillPilot — App Flow Document

> Complete user journey map for every screen, decision point, and API call.  
> 🟢 Working · ⚠️ Partial · 🔴 Broken / Not implemented

---

## 1. Overall App Flow

```mermaid
flowchart TD
    A([User visits app]) --> B{Has auth token?}
    B -- No --> C[Login Page]
    B -- Yes --> D{Onboarding complete?}

    C --> E{New user?}
    E -- No --> F[Enter email + password]
    E -- Yes --> G[Signup Page]

    F --> H{Credentials valid?}
    H -- Invalid --> F
    H -- Valid --> D

    G --> I[Email OTP Verification]
    I --> J{OTP correct?}
    J -- No --> I
    J -- Yes --> K[Account created + JWT stored]
    K --> L[Onboarding Wizard]

    D -- No --> L
    D -- Yes --> M[Dashboard]

    L --> N[Finish Onboarding]
    N --> M

    M --> O{User navigates to...}
    O --> P[Roadmap]
    O --> Q[Planner]
    O --> R[Reports]
    O --> S[Profile]
    O --> T[Logout]

    T --> C
```

---

## 2. Authentication Flow

```mermaid
flowchart TD
    START([Open login.html]) --> CHK{authToken in\nlocalStorage?}
    CHK -- Yes --> ONB{GET /api/v1/onboarding/me\nreturns domain?}
    ONB -- Yes --> DASH[Redirect → dashboard.html]
    ONB -- No --> ONBOARD[Redirect → onboarding.html]
    CHK -- No --> SHOW[Show Login Form]

    SHOW --> INPUT[User enters email + password]
    INPUT --> SUBMIT[Click 'Log in']
    SUBMIT --> VALIDATE{Client-side\nvalidation}
    VALIDATE -- Fail --> TOAST1[🍞 Toast error message]
    TOAST1 --> INPUT
    VALIDATE -- Pass --> API[POST /api/v1/auth/login]

    API --> RESP{HTTP Response}
    RESP -- 401 --> TOAST2[🍞 Invalid email or password]
    TOAST2 --> INPUT
    RESP -- 200 --> STORE[Store access_token\nin localStorage]
    STORE --> ONBCHECK{GET /api/v1/onboarding/me}
    ONBCHECK -- has domain --> DASH
    ONBCHECK -- no domain / 4xx --> ONBOARD

    subgraph Forgot Password
        FP[Click 'Forgot?'] --> FPEMAIL{Email filled in?}
        FPEMAIL -- No --> EMAILERR[Show email error]
        FPEMAIL -- Yes --> FPOTP[POST /auth/forgot-password/send-otp]
        FPOTP --> REDIR[Redirect → reset_pass.html?email=...]
        REDIR --> RESETFORM[Enter OTP + new password]
        RESETFORM --> RESETAPI[POST /auth/forgot-password/reset]
        RESETAPI -- 200 --> SUCCESS[Show success → redirect to login]
        RESETAPI -- 400 --> OTPERR[🍞 Invalid or expired OTP]
    end

    subgraph Google Sign-In
        GOOGLE[Click 'Continue with Google'] --> HINT[⚠️ Shows config hint only\nNot implemented yet]
    end
```

---

## 3. Signup Flow

```mermaid
flowchart TD
    START([Open signup.html]) --> FORM[Fill: Full name, Email, Password, Confirm]

    FORM --> STRENGTH[Real-time password strength meter]
    FORM --> MATCH[Real-time password match check]

    FORM --> SEND[Click 'Create Account']
    SEND --> CLIENTVAL{Client validation:\nname, email format,\npassword ≥6, match}
    CLIENTVAL -- Fail --> TOAST[🍞 Error toast]
    TOAST --> FORM

    CLIENTVAL -- Pass --> OTP_SEND[POST /auth/send-verification-otp]
    OTP_SEND --> OTPRESP{Response}
    OTPRESP -- 409 --> EXIST[🍞 Email already exists]
    EXIST --> FORM
    OTPRESP -- 500 --> SMTP[🍞 Failed to send email\nCheck SMTP config]
    SMTP --> FORM
    OTPRESP -- 200 --> MODAL[Show OTP Modal\nEnter 6-digit code]

    MODAL --> VERIFY[Click 'Verify & Create Account']
    VERIFY --> OTP_API[POST /auth/verify-otp]
    OTP_API --> VERRESP{Response}
    VERRESP -- 400 --> OTPWRONG[🍞 Invalid or expired OTP]
    OTPWRONG --> MODAL
    VERRESP -- 201 --> CREATED[User created\nJWT stored in localStorage]
    CREATED --> ONBOARD[Redirect → onboarding.html]
```

---

## 4. Onboarding Flow

```mermaid
flowchart TD
    START([Open onboarding.html]) --> LOAD[GET /api/v1/onboarding/me]
    LOAD -- Has data --> HYDRATE[Pre-fill form with existing prefs]
    LOAD -- Empty --> FRESH[Fresh wizard]

    HYDRATE --> STEP1
    FRESH --> STEP1

    STEP1[Step 1: Pick Domain\n16 options shown in grid] --> STEP1VAL{Domain selected?}
    STEP1VAL -- No → can't proceed --> STEP1
    STEP1VAL -- Yes --> STEP2

    STEP2[Step 2: Pick Skill Level\nBeginner / Intermediate / Advanced] --> STEP2VAL{Level selected?}
    STEP2VAL -- No → can't proceed --> STEP2
    STEP2VAL -- Yes --> STEP3

    STEP3[Step 3: Goal + Timeline\nGoal type, 1–12 months slider,\nStudy method] --> STEP4

    STEP4[Step 4: Daily Rhythm\nHours/day, Days/week,\nConstraints optional] --> FINISH

    FINISH[Click 'Launch My Journey'] --> API[POST /api/v1/onboarding/me]
    API --> RESP{Response}
    RESP -- Error --> TOAST[🍞 Error message]
    RESP -- 200 --> STORE[Save domain to localStorage]
    STORE --> DASH[Redirect → dashboard.html]

    subgraph Warning
        WARN[⚠️ Only Web Dev and UI/UX\nhave guide content.\nAll other domains → empty tasks]
    end
```

---

## 5. Daily Learning Loop (Dashboard)

```mermaid
flowchart TD
    START([Open dashboard.html]) --> AUTH{authToken exists?}
    AUTH -- No --> LOGIN[Redirect → login.html]
    AUTH -- Yes --> PROFILE[GET /api/user/me\nLoad user name + domain]

    PROFILE --> STATS[GET /api/v1/dashboard/me\nLoad streak, consistency, focus time]

    STATS --> TASKS[GET /api/tasks/today/userId\nLoad today's tasks from DB]

    TASKS --> HASTASKS{Tasks exist\nfor today?}
    HASTASKS -- Yes --> RENDER[Render task list]
    HASTASKS -- No --> GENERATE[GET /api/tasks/generate/domain\nAuto-generate from guide JSON]
    GENERATE --> RENDER

    RENDER --> SECTIONS[Split into:\n🔵 Current Focus\n⚪ Upcoming\n✅ Completed]

    SECTIONS --> USER{User action}

    USER -- Click task --> EXPAND[Expand task panel\nShow description + resources]
    EXPAND --> RES[GET /api/resources?domain&level&topic\nLoad learning links]
    EXPAND --> ACTIONS{User chooses}

    ACTIONS -- Start Focus --> FOCUS[Full-screen focus mode\nTimer starts]
    FOCUS --> PAUSE[Pause / Exit]
    PAUSE --> SYNC[PUT /api/v1/tasks/id\nSync progress_spent seconds]
    SYNC --> RENDER

    ACTIONS -- Mark Complete --> COMPLETE[PUT /api/v1/tasks/id\nstatus=completed]
    COMPLETE --> RERENDER[Re-render task list\nUpdate burnout score]

    ACTIONS -- Quiz btn --> QUIZ[⚠️ Button exists\nNo handler — does nothing]

    USER -- View roadmap nodes --> NODES[Horizontal roadmap track\nShows completed/current/upcoming topics]
```

---

## 6. Planner Page Flow

```mermaid
flowchart TD
    START([Open planner.html]) --> LOAD[Load tasks from localStorage\nskillpilot_planner_fixed_final]

    LOAD --> RENDER[Render month calendar\nJuly 2026 view]

    RENDER --> BUG[🔴 BUG: getTodayKey returns hardcoded\n'2026-04-28' not today's date\nAll of July appears as future dates]

    RENDER --> USER{User action}

    USER -- Click future date --> MODAL[Open Add Task Modal\nFill title, description,\nduration, priority, category,\ndeadline, resources]
    MODAL --> SAVE[Save to localStorage only\nNot sent to any API]
    SAVE --> RENDER

    USER -- Click task badge --> VIEW[View task details]
    VIEW --> EDIT[Edit task → update localStorage]
    VIEW --> DELETE[Delete task → remove from localStorage]

    USER -- Click past date --> LOCKED[🔒 VIEW ONLY mode\nNo add/edit/delete allowed]

    NOTE[⚠️ These tasks are SEPARATE\nfrom dashboard tasks.\nNo connection to user_tasks table in DB]
```

---

## 7. Roadmap Page Flow

```mermaid
flowchart TD
    START([Open roadmap.html]) --> LOAD[Load HARDCODED data\nAI/ML 10-node roadmap\nembedded in script tag]

    LOAD --> NOTE[🔴 No API call to /api/v1/roadmap/me\nAll users see the same AI/ML roadmap\nregardless of their selected domain]

    LOAD --> RENDER[Render curved SVG path\nwith 10 milestone nodes]

    RENDER --> STATES[Node States:\n✅ Completed - glowing\n🔵 Current - pulsing\n🔒 Locked - dimmed]

    RENDER --> USER{User action}

    USER -- Click node --> PANEL[Slide-in right panel\nTitle, time estimate, steps list]
    PANEL --> STEPS[Step checkboxes\nSaved to localStorage skillpilot_steps_v2]

    PANEL -- Click step --> STEPMODAL[Step modal overlay\nDescription + resource links]
    STEPMODAL -- Mark complete --> UPDATE[Update localStorage\ncheck step off]

    PANEL -- Click Continue --> PROGRESS[Increment node progress +25%\nAt 100%: unlock next node\nUpdate lock states]

    USER -- Complete final node --> CONFETTI[🎉 Confetti animation fires]
```

---

## 8. Reports Page Flow

```mermaid
flowchart TD
    START([Open reports.html]) --> LOAD[Inline script runs\nHardcoded mockData object]

    LOAD --> NOTE[🔴 reports.js is NOT imported\nby reports.html. The external file\nis unused. All data is mock.]

    LOAD --> RENDER[Render all charts with mock values:\n- Focus hours: 19.1h\n- Tasks done: 23\n- Consistency: 82%\n- Burnout: -8%]

    RENDER --> CHARTS[Draw Charts:\nBar chart — daily focus\nLine chart — burnout trend\nCanvas — radial 4-week heatmap\nDonut — task categories]

    RENDER --> INSIGHTS[Show AI insight cards\nHardcoded strings]

    RENDER --> REFLECT[Reflection section\nTextarea + suggestion badges]

    REFLECT --> SUBMIT[Click 'Submit Reflection']
    SUBMIT --> TOAST[🍞 Shows success toast]
    TOAST --> GONE[Data discarded — no POST anywhere\nEndpoint does not exist]
```

---

## 9. Profile Page Flow

```mermaid
flowchart TD
    START([Open profile.html]) --> LOAD[Page loads with\nhardcoded placeholder data:\nName: Alex Johnson\nEmail: alex.johnson@edustudy.me]

    LOAD --> NOTE[🔴 No GET /api/v1/user/me call\nReal logged-in user data\nnever fetched]

    LOAD --> USER{User action}

    USER -- Edit Profile --> INLINE[Inline inputs appear\nname, email, bio]
    INLINE -- Save --> DOM[Updates DOM text only\nNot persisted anywhere]

    USER -- Upload Photo --> READER[FileReader local preview\nNot uploaded to server]

    USER -- Toggle Dark Mode --> LSAVE[Saved to localStorage eduTheme]

    USER -- Change Password --> ALERT[alert 'Password updated - demo'\nNo API call]

    USER -- Logout --> ALERT2[alert 'Logged out - demo'\n⚠️ authToken NOT cleared\nUser stays logged in]

    USER -- Delete Account --> CONFIRM[confirm dialog\nthen alert - demo only\nNo API call]

    USER -- Notification toggles --> LSAVE2[Saved to localStorage only]
```

---

## 10. Logout / Session Flow

```mermaid
flowchart TD
    A{Where user logs out from}

    A -- Sidebar logout button --> B[dashboard.html sidebar\nClears authToken from localStorage\nRedirects to login.html]

    A -- Profile page logout --> C[profile.html\n⚠️ alert only — authToken NOT cleared\nUser remains logged in]

    A -- Token expiry --> D[Any protected API returns 401\ndashboard-app.js getAuthHeaders\nredirects to login.html]

    B --> LOGIN[login.html]
    D --> LOGIN
```

---

## 11. Page-to-Page Navigation Map

```mermaid
flowchart LR
    LOGIN[login.html] -- success --> DASH
    LOGIN -- new user --> SIGNUP[signup.html]
    LOGIN -- forgot pwd --> RESET[reset_pass.html]
    SIGNUP -- verified --> ONBOARD[onboarding.html]
    ONBOARD -- done --> DASH[dashboard.html]

    DASH -- sidebar --> ROAD[roadmap.html]
    DASH -- sidebar --> PLAN[planner.html]
    DASH -- sidebar --> REP[reports.html]
    DASH -- sidebar --> PROF[profile.html]

    ROAD -- sidebar --> DASH
    PLAN -- sidebar --> DASH
    REP -- sidebar --> DASH
    PROF -- sidebar --> DASH

    PROF -- logout btn --> LOGIN
    DASH -- logout --> LOGIN
```

---

## 12. Data Flow Map (What talks to what)

| Page | Reads from API | Writes to API | Uses localStorage |
|------|---------------|---------------|-------------------|
| `login.html` | `POST /auth/login` | — | Writes `authToken` |
| `signup.html` | `POST /auth/send-verification-otp`, `POST /auth/verify-otp` | — | Writes `authToken` |
| `reset_pass.html` | `POST /auth/forgot-password/reset` | — | — |
| `onboarding.html` | `GET /api/v1/onboarding/me` | `POST /api/v1/onboarding/me` | Writes `skillPilotDomain` |
| `dashboard.html` | `/api/user/me`, `/api/v1/dashboard/me`, `/api/tasks/today/*`, `/api/tasks/generate/*`, `/api/resources` | `PUT /api/v1/tasks/*`, `PATCH /api/v1/dashboard/update` | Caches tasks per user ID |
| `roadmap.html` | ❌ None | ❌ None | Steps progress |
| `planner.html` | ❌ None | ❌ None | All tasks |
| `reports.html` | ❌ None (mock data inline) | ❌ None | — |
| `profile.html` | ❌ None | ❌ None | Theme, notifications, settings |

---

## 13. Key API Endpoints — Quick Reference

| Method | Endpoint | Used By | Status |
|--------|----------|---------|--------|
| POST | `/api/v1/auth/login` | login.html | ✅ |
| POST | `/api/v1/auth/send-verification-otp` | signup.html | ✅ |
| POST | `/api/v1/auth/verify-otp` | signup.html | ✅ |
| POST | `/api/v1/auth/forgot-password/send-otp` | login.html | ✅ |
| POST | `/api/v1/auth/forgot-password/reset` | reset_pass.html | ✅ |
| POST | `/api/v1/auth/google` | — | ✅ (backend only) |
| GET | `/api/v1/onboarding/me` | onboarding.html, login.html | ✅ |
| POST | `/api/v1/onboarding/me` | onboarding.html | ✅ |
| GET | `/api/user/me` | dashboard.html | ✅ |
| GET | `/api/v1/dashboard/me` | dashboard.html | ✅ |
| PATCH | `/api/v1/dashboard/update` | dashboard.html | ✅ |
| GET | `/api/tasks/today/{uid}` | dashboard.html | ✅ |
| GET | `/api/tasks/generate/{domain}` | dashboard.html | ✅ |
| GET | `/api/resources` | dashboard.html | ✅ |
| PUT | `/api/v1/tasks/{id}` | dashboard.html | ✅ |
| GET | `/api/v1/today-plan` | — | ✅ (unused) |
| POST | `/api/v1/create-plan` | — | ✅ (unused) |
| POST | `/api/v1/create-task` | — | ✅ (unused) |
| PATCH | `/api/v1/complete-task/{id}` | — | ✅ (unused) |
| PATCH | `/api/v1/complete-plan/{id}` | — | ✅ (unused) |
| POST | `/api/v1/switch-topic` | — | ✅ (unused) |
| GET | `/api/v1/roadmap/me` | — | ✅ (unused) |
| GET | `/api/roadmap/{domain}` | dashboard.html | ✅ (result unused) |
| GET | `/api/reports/dashboard` | reports.html | ❌ Doesn't exist |
| POST | `/api/reports/reflection` | reports.html | ❌ Doesn't exist |
