# DeadlinePilot AI

**Your Goals. Our Intelligence. Your Success.**

Built by **Team NeuroNova** for **Theme 1 — Autonomous Task Agents Hackathon**.

DeadlinePilot AI is a full-stack autonomous student task and study planning agent. It converts natural-language study goals into structured, editable plans, validates schedules using real Python date math, executes tasks autonomously via Google Gemini function calling, persists state in SQLite, displays live execution traces, and automatically replans around failures or delays while preserving completed work.

---

## Architecture Overview

```
DeadlinePilot AI/
├── backend/
│   ├── main.py            # FastAPI REST API + CORS + lifecycle
│   ├── agent.py           # Gemini function-calling planner, executor & replanner
│   ├── tools.py           # Task Database Tool (SQLite) & Schedule Calculator Tool
│   ├── database.py        # SQLAlchemy SQLite engine & WAL configuration
│   ├── models.py          # goals, tasks, agent_runs, agent_activity, replanning_history
│   ├── schemas.py         # Strict Pydantic request/response & tool validation schemas
│   ├── config.py          # Environment configuration (.env)
│   ├── requirements.txt
│   ├── .env.example
│   └── tests/test_api.py  # Pytest integration & tool validation suite
├── frontend/
│   ├── src/
│   │   ├── components/    # Layout, StatusBadge, PriorityBadge, ConfirmModal, Toast
│   │   ├── pages/         # Landing, Dashboard, AI Planner, Tasks, Schedule, Activity, History
│   │   ├── hooks/         # Live polling hook
│   │   ├── services/      # REST API client
│   │   ├── App.jsx
│   │   └── index.css
│   ├── package.json
│   └── .env.example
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
GEMINI_MODEL=gemini-2.5-flash
```

Start the FastAPI backend:

```powershell
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 3. Run Automated Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

---

## Environment Variables

| Variable | Location | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | `backend/.env` | Secret Google Gemini API key (never exposed to frontend) |
| `GEMINI_MODEL` | `backend/.env` | Supported Gemini model (default: `gemini-2.5-flash`) |
| `DATABASE_URL` | `backend/.env` | SQLite connection string (default: `sqlite:///./deadlinepilot.db`) |
| `CORS_ORIGINS` | `backend/.env` | Comma-separated allowed frontend origins |
| `AGENT_MAX_RETRIES` | `backend/.env` | Retry attempts for Gemini API calls (default: `2`) |
| `VITE_API_BASE_URL` | `frontend/.env` | Backend URL in production (blank in dev for Vite proxy) |

---

## Deployment Guide

### Backend on Render
1. Create a new **Web Service** pointing to `backend/`.
2. Build Command: `pip install -r requirements.txt`
3. Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
4. Add environment variables (`GEMINI_API_KEY`, `GEMINI_MODEL`, `CORS_ORIGINS`).
5. Attach a **Render Persistent Disk** mounted at `/data` and set `DATABASE_URL=sqlite:////data/deadlinepilot.db` so SQLite state persists across restarts.

### Frontend on Vercel
1. Import the repository and set Root Directory to `frontend`.
2. Build Command: `npm run build` | Output Directory: `dist`.
3. Set `VITE_API_BASE_URL` to your Render backend URL.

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

