# DeadlinePilot AI

**Your Goals. Our Intelligence. Your Success.**

Built by **Team NeuroNova** for **Theme 1 — Autonomous Task Agents Hackathon**.

DeadlinePilot AI is a full-stack autonomous student task and study planning agent. It converts natural-language study goals into structured, editable plans, validates schedules using real Python date math, executes tasks autonomously via Google Gemini function calling, persists state in SQLite, displays live execution traces, and automatically replans around failures or delays while preserving completed work.

---

## Architecture Overview

```
DeadlinePilot AI/
├── backend/
│   ├── main.py                  # FastAPI REST API + CORS + Auth + lifecycle
│   ├── agent.py                 # Planner, autonomous executor, replanner & study assistant
│   ├── ai_service.py            # Provider-independent AI orchestration, retry/429 handling, fallback & cache
│   ├── auth.py                  # Supabase JWT verification & user isolation dependency
│   ├── tools.py                 # Audited SQLite/DB tools & deterministic Schedule Calculator tools
│   ├── database.py              # SQLAlchemy engine (SQLite WAL / PostgreSQL support)
│   ├── models.py                # goals, tasks, agent_runs, agent_activity, replanning_history
│   ├── schemas.py               # Strict Pydantic request/response schemas
│   ├── config.py                # Environment configuration & hot-reload (.env)
│   ├── supabase_schema.sql      # Optional PostgreSQL + RLS schema for Supabase migration
│   ├── requirements.txt
│   ├── .env.example
│   └── tests/
│       ├── test_api.py            # Integration, auth & user isolation test suite
│       └── test_ai_resilience.py  # 429 quota/rate-limit, fallback, cache & workflow tests
├── frontend/
│   ├── src/
│   │   ├── components/          # Layout, ProtectedRoute, StatusBadge, PriorityBadge, MetricCard, Toast
│   │   ├── context/             # Supabase AuthContext
│   │   ├── lib/                 # Supabase JS client
│   │   ├── pages/               # Login, Signup, ResetPassword, Dashboard, Planner, Tasks, Schedule, Activity, Assistant, Replanning, History, Demo, Settings
│   │   ├── hooks/               # Live polling hook
│   │   ├── services/            # REST API client (VITE_API_BASE_URL + Bearer token)
│   │   ├── App.jsx
│   │   └── index.css
│   ├── package.json
│   └── .env.example
├── render.yaml                  # Render Blueprint (Backend Web Service + Frontend Static Site)
└── README.md
```

### Agent Workflow

```mermaid
flowchart TD
    A["Student Goal Prompt"] --> B["POST /api/agent/plan"]
    B --> C{"Missing Info?"}
    C -- Yes --> D["Return Clarifying Questions"]
    D --> B
    C -- No --> E["Gemini Calls Schedule Calculator Tools"]
    E --> F["Editable Draft Plan"]
    F --> G["User Edits & Approves Plan"]
    G --> H["POST /api/agent/approve -> SQLite Persistence"]
    H --> I["POST /api/agent/execute"]
    I --> J["Select Next Eligible PENDING Task"]
    J --> K["Mark RUNNING -> Execute via Gemini & Tools"]
    K --> L{"Success?"}
    L -- Yes --> M["Mark DONE + Save Study Deliverable"]
    L -- No --> N["Mark FAILED + Log Error"]
    M --> O{"More Pending Tasks?"}
    O -- Yes --> J
    O -- No --> P["Final Execution Summary"]
    N --> Q["POST /api/agent/replan"]
    Q --> R["Preserve DONE Tasks & Rebuild Pending Plan"]
    R --> H
```

---

## Real Agent Tools (Pydantic-Validated & Audited)

1. **Task Database Tool (`backend/tools.py`)**
   - `create_task()` — Persists new tasks in SQLite
   - `get_tasks()` — Queries tasks filtered by goal or status
   - `update_task_status()` — Atomically updates `PENDING`, `RUNNING`, `DONE`, or `FAILED`
   - `update_task()` — Edits task metadata
   - `get_task_history()` — Retrieves task outcomes and replanning history

2. **Schedule Calculator Tool (`backend/tools.py`)**
   - `validate_deadline()` — Validates ISO `YYYY-MM-DD` dates against today
   - `calculate_available_days()` — Calculates inclusive study days
   - `calculate_daily_study_time()` — Computes required hours/day
   - `estimate_task_schedule()` — Distributes sequential tasks across daily capacity
   - `calculate_remaining_time()` — Evaluates remaining capacity, slack, and feasibility

Every tool invocation logs `tool_name`, `tool_input`, `tool_output`, `duration_ms`, `status`, and `created_at` to `agent_activity`.

---

## Local Setup & Running

### 1. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` and set your Google Gemini API key:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_supabase_anon_or_publishable_key
```

Start the FastAPI backend:

```powershell
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup

```powershell
cd frontend
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173` in your browser.

### 3. Run Automated Tests

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend\tests\test_api.py backend\tests\test_ai_resilience.py -v
```

---

## Environment Variables

| Variable | Location | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | `backend/.env` | Secret Google Gemini API key (never exposed to frontend) |
| `GEMINI_MODEL` | `backend/.env` | Supported Gemini model (default: `gemini-3.5-flash-lite`) |
| `FALLBACK_AI_PROVIDER` | `backend/.env` | Optional secondary OpenAI-compatible provider name |
| `FALLBACK_AI_API_KEY` | `backend/.env` | Optional secondary AI provider API key |
| `FALLBACK_AI_MODEL` | `backend/.env` | Optional secondary model (e.g. `gpt-4o-mini`) |
| `FALLBACK_AI_BASE_URL` | `backend/.env` | OpenAI-compatible base URL (default: `https://api.openai.com/v1`) |
| `AI_CACHE_TTL_SECONDS` | `backend/.env` | In-memory cache TTL in seconds (default: `1800`) |
| `SUPABASE_URL` | `backend/.env` | Supabase Project URL for backend JWT verification |
| `SUPABASE_PUBLISHABLE_KEY` | `backend/.env` | Supabase anon/publishable key (never service-role key) |
| `DATABASE_URL` | `backend/.env` | SQLite or PostgreSQL URL (default: `sqlite:///./deadlinepilot.db`) |
| `CORS_ORIGINS` | `backend/.env` | Comma-separated allowed frontend origins |
| `AGENT_MAX_RETRIES` | `backend/.env` | Bounded retry attempts for transient API calls (default: `2`) |
| `VITE_API_BASE_URL` | `frontend/.env` | Deployed backend URL in production (blank in dev for Vite proxy) |
| `VITE_SUPABASE_URL` | `frontend/.env` | Supabase Project URL for client auth |
| `VITE_SUPABASE_ANON_KEY` | `frontend/.env` | Supabase public anon/publishable key |

---

## Deployment Guide (Render)

You can deploy directly via the included [render.yaml](render.yaml) Blueprint or configure the two services manually:

### 1. Backend on Render (Web Service)
1. Root Directory: `backend`
2. Build Command: `pip install -r requirements.txt`
3. Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
4. Environment Variables: `GEMINI_API_KEY`, `GEMINI_MODEL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CORS_ORIGINS` (set to your deployed frontend URL).
5. **Persistent SQLite Storage Requirement:** Render's container filesystem is ephemeral across deploys/restarts. Attach a **Render Persistent Disk** mounted at `/data` and set `DATABASE_URL=sqlite:////data/deadlinepilot.db` (or configure an external PostgreSQL `DATABASE_URL`).

### 2. Frontend on Vercel (Recommended) or Render Static Site
1. Import the repository into **Vercel** and set Root Directory to `frontend` (`frontend/vercel.json` handles React Router SPA rewrites).
2. Build Command: `npm run build` | Output Directory: `dist`.
3. Add Environment Variables for Production & Preview:
   - `VITE_API_BASE_URL` (your deployed Render backend URL, e.g. `https://deadlinepilot-ai-g1ls.onrender.com`)
   - `VITE_SUPABASE_URL` (your Supabase Project URL)
   - `VITE_SUPABASE_ANON_KEY` (your Supabase public publishable/anon key)
4. Or deploy as a Render Static Site using [render.yaml](render.yaml) with rewrite `/*` → `/index.html`.

---

## 3–5 Minute Hackathon Demo Script

1. **Problem Statement**: Students juggle overlapping exam deadlines and struggle to adapt when they miss a study session.
2. **Natural-Language Planning**: Open **AI Planner** and enter:
   *"I have my Python examination in 5 days. I can study 3 hours every day. I need to complete loops, functions, lists, dictionaries and practice questions."*
3. **Live Tool Calling**: Show Gemini calling `validate_deadline`, `calculate_available_days`, and `estimate_task_schedule`.
4. **Human-in-the-Loop Editing**: Edit a task's hours or add a revision task, then click **Approve & Save**.
5. **Autonomous Execution**: Click **Approve & Execute Agent** (or **Run Autonomous Agent**) and open **Agent Activity** to watch live transitions (`PENDING -> RUNNING -> DONE`) with real study deliverables generated for each topic.
6. **Failure & Automatic Replanning**: On **Tasks**, mark a task **FAILED** and click **Replan**. Gemini analyzes remaining days, preserves `DONE` tasks, adjusts remaining pending tasks, and records the explanation in **History**.
7. **Persistence**: Restart the backend server and reload **Dashboard** & **History** to verify all goals, tasks, and traces persist in SQLite.

