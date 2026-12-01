import os
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure backend directory is on sys.path
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Use an isolated SQLite database for tests
TEST_DB_PATH = BACKEND_DIR / "test_deadlinepilot.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"

from auth import AuthenticatedUser, get_current_user  # noqa: E402
from config import settings  # noqa: E402
from database import Base, engine  # noqa: E402
from main import app  # noqa: E402
from tools import (  # noqa: E402
    calculate_available_days,
    calculate_daily_study_time,
    calculate_remaining_time,
    estimate_task_schedule,
    validate_deadline,
)


USER_A = AuthenticatedUser(id="user-a-uuid", email="alice@example.com", full_name="Alice")
USER_B = AuthenticatedUser(id="user-b-uuid", email="bob@example.com", full_name="Bob")


@pytest.fixture(autouse=True)
def clean_db():
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    if TEST_DB_PATH.exists():
        try:
            TEST_DB_PATH.unlink()
        except OSError:
            pass


def test_health_endpoint():
    with TestClient(app) as client:
        resp = client.get("/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"
        assert data["database_connected"] is True
        assert data["team"] == "NeuroNova"


def test_protected_routes_require_authentication():
    with TestClient(app) as client:
        assert client.get("/api/goals").status_code == 401
        assert client.get("/api/tasks").status_code == 401
        assert client.get("/api/history").status_code == 401
        assert client.get("/api/agent/activity").status_code == 401
        assert client.get("/api/auth/me").status_code == 401
        assert (
            client.post("/api/agent/plan", json={"goal_prompt": "Study Python in 5 days"}).status_code
            == 401
        )


def test_schedule_calculator_tools():
    today = date.today()
    deadline = (today + timedelta(days=4)).isoformat()

    val = validate_deadline(deadline_date=deadline)
    assert val["is_valid"] is True
    assert val["days_remaining"] == 4

    avail = calculate_available_days(deadline_date=deadline, start_date=today.isoformat())
    assert avail["available_days"] == 5
    assert avail["is_valid"] is True

    daily = calculate_daily_study_time(total_estimated_hours=15.0, available_days=5)
    assert daily["required_daily_hours"] == 3.0

    sched = estimate_task_schedule(
        tasks=[
            {"title": "Loops", "estimated_hours": 3.0, "sequence": 1},
            {"title": "Functions", "estimated_hours": 3.0, "sequence": 2},
            {"title": "Lists & Dicts", "estimated_hours": 3.0, "sequence": 3},
        ],
        start_date=today.isoformat(),
        daily_hours=3.0,
        deadline_date=deadline,
    )
    assert sched["within_deadline"] is True
    assert sched["total_days_needed"] == 3
    assert len(sched["scheduled_tasks"]) == 3

    rem = calculate_remaining_time(deadline_date=deadline, remaining_hours=9.0, daily_hours=3.0)
    assert rem["feasible"] is True
    assert rem["slack_hours"] == 6.0


def test_approve_persist_update_history_and_user_isolation():
    deadline = (date.today() + timedelta(days=5)).isoformat()
    app.dependency_overrides[get_current_user] = lambda: USER_A

    with TestClient(app) as client:
        approve_payload = {
            "goal_prompt": "Python exam in 5 days, 3 hours/day",
            "title": "Python Exam Prep",
            "description": "Master loops, functions, lists, dictionaries, practice",
            "deadline": deadline,
            "daily_study_hours": 3.0,
            "priority": "HIGH",
            "tasks": [
                {
                    "title": "Loops & Control Flow",
                    "description": "Review for/while loops and practice 10 problems",
                    "sequence": 1,
                    "estimated_hours": 3.0,
                    "expected_completion_date": date.today().isoformat(),
                    "dependencies": [],
                    "priority": "HIGH",
                    "status": "PENDING",
                },
                {
                    "title": "Functions & Scope",
                    "description": "Practice recursion and lambda functions",
                    "sequence": 2,
                    "estimated_hours": 3.0,
                    "expected_completion_date": (date.today() + timedelta(days=1)).isoformat(),
                    "dependencies": ["Loops & Control Flow"],
                    "priority": "HIGH",
                    "status": "PENDING",
                },
            ],
        }
        res = client.post("/api/agent/approve", json=approve_payload)
        assert res.status_code == 200
        goal = res.json()
        assert goal["title"] == "Python Exam Prep"
        assert len(goal["tasks"]) == 2
        task1_id = goal["tasks"][0]["id"]
        task2_id = goal["tasks"][1]["id"]

        patch1 = client.patch(f"/api/tasks/{task1_id}", json={"status": "DONE"})
        assert patch1.status_code == 200
        assert patch1.json()["status"] == "DONE"

        patch2 = client.patch(
            f"/api/tasks/{task2_id}",
            json={"status": "FAILED", "error_message": "Needs extra practice"},
        )
        assert patch2.status_code == 200
        assert patch2.json()["status"] == "FAILED"

        act = client.get(f"/api/agent/activity?goal_id={goal['id']}")
        assert act.status_code == 200
        activities = act.json()["activities"]
        assert len(activities) >= 4
        assert any(a["tool_name"] == "create_task" for a in activities)
        assert any(a["tool_name"] == "update_task_status" for a in activities)

        hist = client.get("/api/history")
        assert hist.status_code == 200
        assert len(hist.json()["goals"]) == 1

        # Switch to User B -> User A's goals, tasks, activity & history must be isolated
        app.dependency_overrides[get_current_user] = lambda: USER_B
        assert client.get("/api/goals").json() == []
        assert client.get("/api/tasks").json() == []
        assert client.get("/api/history").json()["goals"] == []
        assert client.get(f"/api/goals/{goal['id']}").status_code == 404
        assert client.patch(f"/api/tasks/{task1_id}", json={"status": "PENDING"}).status_code == 404

        # Switch back to User A -> verify Progress Analyzer & Custom Weekly Schedule endpoints
        app.dependency_overrides[get_current_user] = lambda: USER_A
        prog = client.get(f"/api/agent/progress?goal_id={goal['id']}")
        assert prog.status_code == 200
        assert prog.json()["completed_tasks"] == 1
        assert prog.json()["failed_tasks"] == 1

        sched = client.post(
            "/api/schedule/calculate",
            json={
                "goal_id": goal["id"],
                "availability": [
                    {"day": "Monday", "hours": 2},
                    {"day": "Tuesday", "hours": 3},
                ],
            },
        )
        assert sched.status_code == 200
        assert sched.json()["total_available_hours"] == 5.0


def test_invalid_input_and_missing_api_key_handling():
    original_key = settings.gemini_api_key
    app.dependency_overrides[get_current_user] = lambda: USER_A
    try:
        settings.gemini_api_key = ""
        with TestClient(app) as client:
            empty_res = client.post("/api/agent/plan", json={"goal_prompt": "  "})
            assert empty_res.status_code == 422

            no_key_res = client.post(
                "/api/agent/plan",
                json={"goal_prompt": "Study Python in 5 days for 3 hours daily"},
            )
            assert no_key_res.status_code == 503
            assert "GEMINI_API_KEY" in no_key_res.json()["detail"]
    finally:
        settings.gemini_api_key = original_key


def test_cors_supports_vercel_production_and_preview_origins():
    with TestClient(app) as client:
        for origin in (
            "https://deadlinepilot-ai-frontend.vercel.app",
            "https://deadlinepilot-ai-frontend-8bxhw9pdx-nextwave8.vercel.app",
        ):
            res = client.options(
                "/health",
                headers={
                    "Origin": origin,
                    "Access-Control-Request-Method": "GET",
                },
            )
            assert res.status_code == 200
            assert res.headers.get("access-control-allow-origin") == origin

        blocked = client.options(
            "/health",
            headers={
                "Origin": "https://evil-site.example.com",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert blocked.status_code == 400
        assert blocked.headers.get("access-control-allow-origin") is None
