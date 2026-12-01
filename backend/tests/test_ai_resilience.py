import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB_PATH = BACKEND_DIR / "test_resilience.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"

import agent as agent_module  # noqa: E402
import ai_service as ai_service_module  # noqa: E402
from ai_service import (  # noqa: E402
    AIModelResponse,
    AIService,
    AIToolCall,
    BaseAIProvider,
    OpenAICompatibleFallbackProvider,
    ai_cache,
    classify_ai_error,
    sanitize_error_message,
)
from auth import AuthenticatedUser, get_current_user  # noqa: E402
from config import settings  # noqa: E402
from database import Base, engine  # noqa: E402
from main import app  # noqa: E402
from tools import calculate_daily_study_time  # noqa: E402

TEST_USER = AuthenticatedUser(id="resilience-user-1", email="resilience@example.com", full_name="Tester")


def _sample_plan_json(title: str = "Algorithms Crash Plan") -> str:
    future_1 = (date.today() + timedelta(days=2)).isoformat()
    future_2 = (date.today() + timedelta(days=4)).isoformat()
    return json.dumps(
        {
            "status": "PLAN_READY",
            "clarifying_questions": [],
            "detected_info": {"subject": "Algorithms", "deadline": future_2, "daily_hours": 3.0},
            "missing_info": [],
            "agent_reasoning": "Structured around 3 hours/day across 4 days.",
            "plan": {
                "title": title,
                "description": "Focused algorithm revision plan",
                "deadline": future_2,
                "daily_study_hours": 3.0,
                "priority": "HIGH",
                "total_estimated_hours": 6.0,
                "feasible": True,
                "feasibility_note": "On track",
                "tasks": [
                    {
                        "title": "Dynamic Programming Basics",
                        "description": "Memoization and tabulation practice",
                        "sequence": 1,
                        "estimated_hours": 3.0,
                        "expected_completion_date": future_1,
                        "dependencies": [],
                        "priority": "HIGH",
                        "status": "PENDING",
                    },
                    {
                        "title": "Graph Shortest Paths",
                        "description": "Dijkstra and Bellman-Ford drills",
                        "sequence": 2,
                        "estimated_hours": 3.0,
                        "expected_completion_date": future_2,
                        "dependencies": ["Dynamic Programming Basics"],
                        "priority": "MEDIUM",
                        "status": "PENDING",
                    },
                ],
            },
        }
    )


class FakeProvider(BaseAIProvider):
    """Configurable test provider simulating Gemini or fallback responses & failures."""

    def __init__(self, name: str, configured: bool, models: list[str], handler):
        self.provider_name = name
        self._configured = configured
        self._models = models
        self._handler = handler
        self.calls: list[dict[str, Any]] = []

    def is_configured(self) -> bool:
        return self._configured

    def model_candidates(self) -> list[str]:
        return list(self._models)

    def generate_turn(self, *, model_name, system_instruction, messages, tools, temperature) -> AIModelResponse:
        self.calls.append(
            {
                "model_name": model_name,
                "messages": messages,
                "tools": tools,
            }
        )
        return self._handler(len(self.calls), model_name, messages)


@pytest.fixture(autouse=True)
def isolated_env_and_db():
    orig_gemini_key = settings.gemini_api_key
    orig_gemini_model = settings.gemini_model
    orig_max_retries = settings.agent_max_retries
    orig_fb_provider = settings.fallback_ai_provider
    orig_fb_key = settings.fallback_ai_api_key
    orig_fb_model = settings.fallback_ai_model
    orig_fb_url = settings.fallback_ai_base_url
    orig_cache_ttl = settings.ai_cache_ttl_seconds
    orig_service = agent_module.default_ai_service

    app.dependency_overrides[get_current_user] = lambda: TEST_USER
    ai_cache.clear()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    with patch("ai_service.sync_env_if_changed", return_value=settings), patch(
        "main.sync_env_if_changed", return_value=settings
    ):
        yield

    agent_module.default_ai_service = orig_service
    ai_service_module.default_ai_service = orig_service
    settings.gemini_api_key = orig_gemini_key
    settings.gemini_model = orig_gemini_model
    settings.agent_max_retries = orig_max_retries
    settings.fallback_ai_provider = orig_fb_provider
    settings.fallback_ai_api_key = orig_fb_key
    settings.fallback_ai_model = orig_fb_model
    settings.fallback_ai_base_url = orig_fb_url
    settings.ai_cache_ttl_seconds = orig_cache_ttl
    ai_cache.clear()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    if TEST_DB_PATH.exists():
        try:
            TEST_DB_PATH.unlink()
        except OSError:
            pass


def _swap_service(service: AIService) -> None:
    agent_module.default_ai_service = service
    ai_service_module.default_ai_service = service


def test_1_normal_gemini_response_and_caching():
    settings.gemini_api_key = "test_primary_" + "0001"
    settings.fallback_ai_api_key = ""
    settings.fallback_ai_model = ""
    settings.ai_cache_ttl_seconds = 600

    future = (date.today() + timedelta(days=4)).isoformat()

    def handler(call_idx, model_name, messages):
        if call_idx == 1:
            return AIModelResponse(
                text="",
                function_calls=[
                    AIToolCall(
                        name="calculate_daily_study_time",
                        arguments={"total_estimated_hours": 6.0, "available_days": 4},
                        call_id="c1",
                    )
                ],
                provider="gemini",
                model=model_name,
            )
        return AIModelResponse(
            text=_sample_plan_json("Cached Algorithms Plan"),
            function_calls=[],
            provider="gemini",
            model=model_name,
        )

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash"], handler)
    fallback = FakeProvider("openai_compatible", False, [], handler)
    _swap_service(AIService(primary_provider=primary, fallback_provider=fallback))

    payload = {"goal_prompt": f"Prepare Algorithms by {future} with 3 hours per day"}
    with TestClient(app) as client:
        r1 = client.post("/api/agent/plan", json=payload)
        assert r1.status_code == 200
        assert r1.json()["plan"]["title"] == "Cached Algorithms Plan"
        assert len(primary.calls) == 2  # tool round + final response

        # Identical second request must serve from cache without calling provider again
        r2 = client.post("/api/agent/plan", json=payload)
        assert r2.status_code == 200
        assert r2.json()["plan"]["title"] == "Cached Algorithms Plan"
        assert len(primary.calls) == 2

        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["cache_entries"] >= 1

        acts = client.get("/api/agent/activity").json()["activities"]
        assert any("cache" in a["step_name"].lower() and a["status"] == "INFO" for a in acts)
        assert any(a["tool_name"] == "calculate_daily_study_time" and a["status"] == "SUCCESS" for a in acts)

        # Also test Study Assistant response & cache hit
        assistant_payload = {"mode": "explain", "prompt": "Explain Dijkstra algorithm"}
        with patch.object(
            primary,
            "_handler",
            side_effect=lambda *args: AIModelResponse(
                text=json.dumps(
                    {
                        "title": "Dijkstra Algorithm",
                        "explanation": "Shortest path greedy algorithm.",
                        "code_example": None,
                        "code_output_explanation": None,
                        "key_notes": ["Non-negative weights"],
                        "practice_questions": [],
                    }
                ),
                provider="gemini",
                model="gemini-3.5-flash",
            ),
        ):
            before_calls = len(primary.calls)
            a1 = client.post("/api/assistant/ask", json=assistant_payload)
            assert a1.status_code == 200
            assert a1.json()["title"] == "Dijkstra Algorithm"
            assert len(primary.calls) == before_calls + 1

            a2 = client.post("/api/assistant/ask", json=assistant_payload)
            assert a2.status_code == 200
            assert len(primary.calls) == before_calls + 1


def test_2_429_quota_exceeded_stops_retries_and_scrubs_secrets():
    secret_token = "AIza" + "SySecretQuotaLeakTest999"
    settings.gemini_api_key = secret_token
    settings.fallback_ai_api_key = ""
    settings.fallback_ai_model = ""
    settings.agent_max_retries = 2

    def quota_handler(call_idx, model_name, messages):
        raise RuntimeError(
            f"429 RESOURCE_EXHAUSTED: You exceeded your current quota for GenerateRequestsPerDayPerProjectPerModel "
            f"(limit: 0). Check billing. key={secret_token}"
        )

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash", "gemini-3.5-flash-lite"], quota_handler)
    fallback = FakeProvider("openai_compatible", False, [], quota_handler)
    sleep_calls: list[float] = []
    _swap_service(AIService(primary_provider=primary, fallback_provider=fallback, sleep_fn=sleep_calls.append))

    with TestClient(app) as client:
        resp = client.post("/api/agent/plan", json={"goal_prompt": "Study DBMS in 5 days, 2h/day"})
        assert resp.status_code == 429
        detail = resp.json()["detail"]
        assert "quota has been exhausted" in detail.lower()
        assert "RESOURCE_EXHAUSTED" not in detail
        assert secret_token not in detail

        # Crucial: must NOT repeatedly retry any exhausted model when daily quota is exhausted
        assert len(primary.calls) == len(primary.model_candidates())
        assert sleep_calls == []
        assert ai_cache.size() == 0

        acts = client.get("/api/agent/activity").json()["activities"]
        failed_acts = [a for a in acts if a["status"] == "FAILED"]
        assert len(failed_acts) >= 1
        for a in acts:
            assert secret_token not in (a.get("error_message") or "")


def test_3_429_temporary_rate_limit_respects_retry_delay_and_backoff():
    settings.gemini_api_key = "test_rate_limit_" + "0003"
    settings.fallback_ai_api_key = ""
    settings.agent_max_retries = 2

    def rate_limit_handler(call_idx, model_name, messages):
        if call_idx == 1:
            raise RuntimeError(
                "429 RESOURCE_EXHAUSTED: Quota exceeded for metric GenerateRequestsPerMinutePerProjectPerModel. "
                "{'retryDelay': '12s'}"
            )
        if call_idx == 2:
            raise RuntimeError("429 Too Many Requests: temporary RPM rate limit reached.")
        return AIModelResponse(
            text=_sample_plan_json("Recovered After Backoff"),
            function_calls=[],
            provider="gemini",
            model=model_name,
        )

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash"], rate_limit_handler)
    fallback = FakeProvider("openai_compatible", False, [], rate_limit_handler)
    sleep_calls: list[float] = []
    _swap_service(
        AIService(
            primary_provider=primary,
            fallback_provider=fallback,
            sleep_fn=sleep_calls.append,
            max_retry_delay_seconds=30.0,
        )
    )

    with TestClient(app) as client:
        resp = client.post("/api/agent/plan", json={"goal_prompt": "Master OS concepts in 5 days, 3h/day"})
        assert resp.status_code == 200
        assert resp.json()["plan"]["title"] == "Recovered After Backoff"
        assert len(primary.calls) == 3
        # Attempt 0 respected Gemini retryDelay ('12s'); Attempt 1 used exponential backoff 2^1 = 2.0s
        assert sleep_calls == [12.0, 2.0]

        acts = client.get("/api/agent/activity").json()["activities"]
        retrying_acts = [a for a in acts if a["status"] == "RETRYING"]
        assert len(retrying_acts) == 2
        assert any(a["status"] == "SUCCESS" for a in acts)


def test_4_invalid_api_key_handled_cleanly_without_leak():
    bad_key = "AIza" + "SyInvalidSecretKey88888"
    settings.gemini_api_key = bad_key
    settings.fallback_ai_api_key = ""
    settings.agent_max_retries = 2

    def invalid_key_handler(call_idx, model_name, messages):
        raise RuntimeError(f"403 PERMISSION_DENIED: API_KEY_INVALID for key={bad_key}")

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash", "gemini-3.5-flash-lite"], invalid_key_handler)
    fallback = FakeProvider("openai_compatible", False, [], invalid_key_handler)
    sleep_calls: list[float] = []
    _swap_service(AIService(primary_provider=primary, fallback_provider=fallback, sleep_fn=sleep_calls.append))

    with TestClient(app) as client:
        resp = client.post("/api/agent/plan", json={"goal_prompt": "Learn Networks in 4 days, 2h/day"})
        assert resp.status_code == 503
        detail = resp.json()["detail"]
        assert "authentication failed" in detail.lower()
        assert bad_key not in detail
        assert "API_KEY_INVALID" not in detail
        assert len(primary.calls) == 1
        assert sleep_calls == []


def test_5_gemini_unavailable_keeps_deterministic_tools_operational():
    settings.gemini_api_key = "test_unavailable_" + "0005"
    settings.fallback_ai_api_key = ""
    settings.agent_max_retries = 1

    def unavailable_handler(call_idx, model_name, messages):
        raise RuntimeError("503 UNAVAILABLE: Model overloaded")

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash"], unavailable_handler)
    fallback = FakeProvider("openai_compatible", False, [], unavailable_handler)
    sleep_calls: list[float] = []
    _swap_service(AIService(primary_provider=primary, fallback_provider=fallback, sleep_fn=sleep_calls.append))

    # Deterministic tool calculate_daily_study_time still works directly
    calc = calculate_daily_study_time(total_estimated_hours=12.0, available_days=4)
    assert calc["required_daily_hours"] == 3.0

    with TestClient(app) as client:
        plan_resp = client.post("/api/agent/plan", json={"goal_prompt": "Study Physics in 4 days, 3h/day"})
        assert plan_resp.status_code == 503

        # Ensure deterministic endpoints stay 100% functional
        sched_resp = client.post(
            "/api/schedule/calculate",
            json={"availability": [{"day": "Mon", "hours": 3.0}, {"day": "Tue", "hours": 2.0}]},
        )
        assert sched_resp.status_code == 200
        assert sched_resp.json()["total_available_hours"] == 5.0

        prog_resp = client.get("/api/agent/progress")
        assert prog_resp.status_code == 200


def test_6_fallback_provider_success_executes_tools_and_logs_fallback():
    fb_secret = "sk-" + "fallback-secret-0006"
    settings.gemini_api_key = "test_exhausted_primary_" + "0006"
    settings.fallback_ai_provider = "openai_compatible"
    settings.fallback_ai_api_key = fb_secret
    settings.fallback_ai_model = "gpt-4o-mini"
    settings.fallback_ai_base_url = "https://mock-openai.local/v1"

    def quota_handler(call_idx, model_name, messages):
        raise RuntimeError("429 RESOURCE_EXHAUSTED: QUOTA_EXCEEDED billing limit: 0")

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash"], quota_handler)

    openai_turn = {"n": 0}
    future = (date.today() + timedelta(days=4)).isoformat()

    class MockHTTPResponse:
        def __init__(self, payload: dict[str, Any]):
            self._payload = payload
            self.status_code = 200

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict[str, Any]:
            return self._payload

    def mock_httpx_post(self, url, json=None, headers=None):  # noqa: A002
        openai_turn["n"] += 1
        assert headers["Authorization"] == f"Bearer {settings.fallback_ai_api_key}"
        if openai_turn["n"] == 1:
            return MockHTTPResponse(
                {
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": None,
                                "tool_calls": [
                                    {
                                        "id": "call_fb_1",
                                        "type": "function",
                                        "function": {
                                            "name": "validate_deadline",
                                            "arguments": '{"deadline_date": "' + future + '"}',
                                        },
                                    }
                                ],
                            }
                        }
                    ]
                }
            )
        return MockHTTPResponse(
            {
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": _sample_plan_json("Fallback Provider Plan"),
                        }
                    }
                ]
            }
        )

    fallback = OpenAICompatibleFallbackProvider()
    _swap_service(AIService(primary_provider=primary, fallback_provider=fallback))

    with patch.object(httpx.Client, "post", new=mock_httpx_post):
        with TestClient(app) as client:
            resp = client.post("/api/agent/plan", json={"goal_prompt": f"Plan Chemistry by {future}, 3h/day"})
            assert resp.status_code == 200
            assert resp.json()["plan"]["title"] == "Fallback Provider Plan"
            assert openai_turn["n"] == 2

            acts = client.get("/api/agent/activity").json()["activities"]
            assert any(a["status"] == "FALLBACK" for a in acts)
            assert any(a["tool_name"] == "validate_deadline" and a["status"] == "SUCCESS" for a in acts)
            for a in acts:
                assert settings.fallback_ai_api_key not in (a.get("error_message") or "")


def test_7_all_ai_providers_unavailable_fails_gracefully():
    fb_down_key = "sk-" + "fallback-down-0007"
    settings.gemini_api_key = "test_primary_down_" + "0007"
    settings.fallback_ai_provider = "openai_compatible"
    settings.fallback_ai_api_key = fb_down_key
    settings.fallback_ai_model = "gpt-4o-mini"
    settings.agent_max_retries = 0

    def primary_down(call_idx, model_name, messages):
        raise RuntimeError("503 UNAVAILABLE: Primary Gemini down")

    def fallback_down(call_idx, model_name, messages):
        raise RuntimeError("503 UNAVAILABLE: Fallback provider down")

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash"], primary_down)
    fallback = FakeProvider("openai_compatible", True, ["gpt-4o-mini"], fallback_down)
    _swap_service(AIService(primary_provider=primary, fallback_provider=fallback))

    with TestClient(app) as client:
        resp = client.post("/api/agent/plan", json={"goal_prompt": "Study Biology in 4 days, 2h/day"})
        assert resp.status_code == 503
        detail = resp.json()["detail"]
        assert "both primary (gemini) and fallback ai providers" in detail.lower()
        assert settings.fallback_ai_api_key not in detail

        acts = client.get("/api/agent/activity").json()["activities"]
        assert any(a["status"] == "FALLBACK" for a in acts)
        assert any(a["status"] == "FAILED" for a in acts)
        assert not any(a["status"] == "SUCCESS" for a in acts)


def test_error_classifier_and_sanitizer_unit():
    q_err = classify_ai_error("429 RESOURCE_EXHAUSTED: exceeded your current quota, check plan and billing")
    assert q_err.category == "QUOTA_EXCEEDED"
    assert q_err.retryable is False

    r_err = classify_ai_error(
        "429 RESOURCE_EXHAUSTED: GenerateRequestsPerMinutePerProjectPerModel exceeded. retryDelay: '8.5s'"
    )
    assert r_err.category == "RATE_LIMIT"
    assert r_err.retryable is True
    assert r_err.retry_delay_seconds == 8.5

    dummy_sk = "sk-" + "abc1234567890"
    dummy_g = "AIza" + "SyAbcdefGhijk123"
    scrubbed = sanitize_error_message(f"Failed with Bearer {dummy_sk} and key={dummy_g}")
    assert dummy_sk not in scrubbed
    assert dummy_g not in scrubbed


def test_8_complete_planner_task_schedule_replan_workflow():
    """Verify full AI Planner -> Approve -> Task Update -> Schedule -> Replan flow."""
    settings.gemini_api_key = "test_workflow_" + "0008"
    future_1 = (date.today() + timedelta(days=2)).isoformat()
    future_2 = (date.today() + timedelta(days=5)).isoformat()

    def workflow_handler(call_idx, model_name, messages):
        last_user = messages[-1]["content"] if messages and messages[-1]["role"] == "user" else ""
        if "<replan_context>" in str(last_user):
            return AIModelResponse(
                text=json.dumps(
                    {
                        "explanation": "Reallocated failed task into focused recovery session.",
                        "revised_tasks": [
                            {
                                "title": "Graph Shortest Paths Recovery",
                                "description": "Revised focused practice session",
                                "sequence": 2,
                                "estimated_hours": 2.0,
                                "expected_completion_date": future_2,
                                "dependencies": [],
                                "priority": "HIGH",
                                "status": "PENDING",
                            }
                        ],
                    }
                ),
                provider="gemini",
                model=model_name,
            )
        return AIModelResponse(
            text=_sample_plan_json("Complete Workflow Goal"),
            provider="gemini",
            model=model_name,
        )

    primary = FakeProvider("gemini", True, ["gemini-3.5-flash"], workflow_handler)
    fallback = FakeProvider("openai_compatible", False, [], workflow_handler)
    _swap_service(AIService(primary_provider=primary, fallback_provider=fallback))

    with TestClient(app) as client:
        # 1. Plan
        plan_resp = client.post(
            "/api/agent/plan",
            json={"goal_prompt": f"Prepare Algorithms by {future_2}, 3h/day"},
        )
        assert plan_resp.status_code == 200
        plan = plan_resp.json()["plan"]
        assert len(plan["tasks"]) == 2

        # 2. Approve & Persist
        approve_resp = client.post(
            "/api/agent/approve",
            json={
                "goal_prompt": f"Prepare Algorithms by {future_2}, 3h/day",
                "title": plan["title"],
                "description": plan["description"],
                "deadline": plan["deadline"],
                "daily_study_hours": plan["daily_study_hours"],
                "priority": plan["priority"],
                "tasks": plan["tasks"],
            },
        )
        assert approve_resp.status_code == 200
        goal_data = approve_resp.json()
        goal_id = goal_data["id"]
        t1_id = goal_data["tasks"][0]["id"]
        t2_id = goal_data["tasks"][1]["id"]

        # 3. Update tasks (DONE + FAILED)
        u1 = client.patch(f"/api/tasks/{t1_id}", json={"status": "DONE"})
        assert u1.status_code == 200
        u2 = client.patch(f"/api/tasks/{t2_id}", json={"status": "FAILED", "error_message": "Missed session"})
        assert u2.status_code == 200

        # 4. Schedule calculator
        sched = client.post(
            "/api/schedule/calculate",
            json={
                "goal_id": goal_id,
                "availability": [{"day": "Mon", "hours": 3.0}, {"day": "Tue", "hours": 3.0}],
            },
        )
        assert sched.status_code == 200
        assert sched.json()["total_allocated_hours"] == 3.0

        # 5. Replan preview + apply (DONE task preserved!)
        replan_resp = client.post(
            "/api/agent/replan",
            json={
                "goal_id": goal_id,
                "reason": "Missed session",
                "failed_task_id": t2_id,
                "preview": False,
            },
        )
        assert replan_resp.status_code == 200
        replan_data = replan_resp.json()
        assert replan_data["preserved_tasks_count"] == 1
        assert replan_data["adjusted_tasks_count"] == 1
        titles = [t["title"] for t in replan_data["goal"]["tasks"]]
        assert "Dynamic Programming Basics" in titles
        assert "Graph Shortest Paths Recovery" in titles
