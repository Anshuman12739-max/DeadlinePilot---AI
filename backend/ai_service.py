"""
Provider-independent AI orchestration layer with:
- Structured Gemini / HTTP error classification (quota exceeded vs temporary rate limit vs invalid key vs unavailable)
- Secret scrubbing so API keys and raw provider JSON are never exposed to users or logs
- Smart retry system respecting Gemini `retryDelay` + bounded exponential backoff (no repeated retries when quota is exhausted)
- Configurable secondary OpenAI-compatible fallback AI provider
- Thread-safe TTL response caching for repeated identical prompts
"""

from __future__ import annotations

import copy
import hashlib
import json
import re
import threading
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from sqlalchemy.orm import Session

from config import settings, sync_env_if_changed
from tools import dispatch_tool, log_activity


class AIProviderConfigError(Exception):
    """Raised when no valid AI provider configuration is available."""


class AIProviderExecutionError(Exception):
    """Raised with a sanitized, user-friendly error message when AI execution fails."""

    def __init__(
        self,
        message: str,
        *,
        category: str = "UNKNOWN",
        http_status: int = 502,
    ) -> None:
        super().__init__(message)
        self.category = category
        self.http_status = http_status


# ---------------------------------------------------------------------------
# Error Sanitization & Classification
# ---------------------------------------------------------------------------

_SECRET_PATTERNS = [
    re.compile(r"AIza[0-9A-Za-z\-_]{10,}"),
    re.compile(r"sk-[0-9A-Za-z\-_]{10,}"),
    re.compile(r"gsk_[0-9A-Za-z\-_]{10,}"),
    re.compile(r"(Bearer\s+)[A-Za-z0-9\._\-]{8,}", re.IGNORECASE),
    re.compile(r"(key=)[^&\s\"']+", re.IGNORECASE),
]


def sanitize_error_message(raw: Any) -> str:
    """Remove any secret tokens or keys from error strings before logging or returning."""
    text = str(raw or "").strip()
    if not text:
        return "Unknown AI service error."

    for key_val in (settings.gemini_api_key, settings.fallback_ai_api_key):
        token = (key_val or "").strip()
        if token and len(token) >= 6:
            text = text.replace(token, "[REDACTED]")

    for pattern in _SECRET_PATTERNS:
        if pattern.groups:
            text = pattern.sub(r"\1[REDACTED]", text)
        else:
            text = pattern.sub("[REDACTED]", text)

    return text


def extract_retry_delay_seconds(raw: Any) -> Optional[float]:
    """
    Parse Gemini retryDelay / Retry-After hints such as:
    - 'retryDelay': '12s'
    - "retryDelay": "1.5s"
    - Please retry in 14.32s
    - retry in 500ms
    """
    if raw is None:
        return None

    # Check HTTP Retry-After header if attached to an exception/response
    response = getattr(raw, "response", None)
    if response is not None:
        headers = getattr(response, "headers", None)
        if headers:
            retry_after = headers.get("retry-after") or headers.get("Retry-After")
            if retry_after:
                try:
                    return max(0.1, float(str(retry_after).strip()))
                except ValueError:
                    pass

    # Check structured details if present on google-genai APIError
    chunks = [str(raw)]
    details = getattr(raw, "details", None)
    if details is not None:
        chunks.append(str(details))
    combined = " ".join(chunks)

    # Milliseconds match first (e.g., 500ms)
    ms_match = re.search(r"retryDelay[\"'\s:=]+(\d+(?:\.\d+)?)\s*ms\b", combined, re.IGNORECASE)
    if ms_match:
        return max(0.1, round(float(ms_match.group(1)) / 1000.0, 2))

    # Seconds match in retryDelay field
    sec_match = re.search(r"retryDelay[\"'\s:=]+(\d+(?:\.\d+)?)\s*s?\b", combined, re.IGNORECASE)
    if sec_match:
        return max(0.1, round(float(sec_match.group(1)), 2))

    # Prose hint: "Please retry in 14.32s" or "retry after 8 seconds"
    prose_ms = re.search(r"retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*ms\b", combined, re.IGNORECASE)
    if prose_ms:
        return max(0.1, round(float(prose_ms.group(1)) / 1000.0, 2))

    prose_sec = re.search(r"retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds)?\b", combined, re.IGNORECASE)
    if prose_sec:
        return max(0.1, round(float(prose_sec.group(1)), 2))

    return None


@dataclass
class AIErrorInfo:
    category: str  # QUOTA_EXCEEDED | RATE_LIMIT | INVALID_KEY | MODEL_NOT_FOUND | UNAVAILABLE | UNKNOWN
    retryable: bool
    switch_model: bool
    retry_delay_seconds: Optional[float]
    user_message: str
    log_summary: str
    http_status: int


def classify_ai_error(exc: Any, *, provider: str = "Gemini") -> AIErrorInfo:
    """
    Classify raw provider/network exceptions into structured categories and
    clean, user-friendly messages without exposing raw API responses or secrets.
    """
    raw_sanitized = sanitize_error_message(exc)
    details = getattr(exc, "details", None)
    combined = raw_sanitized
    if details:
        combined = f"{raw_sanitized} {sanitize_error_message(details)}"
    upper = combined.upper()

    status_code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if status_code is None:
        resp = getattr(exc, "response", None)
        if resp is not None:
            status_code = getattr(resp, "status_code", None)

    retry_delay = extract_retry_delay_seconds(exc)

    # 1. Invalid / unauthorized API key
    if (
        status_code in (401, 403)
        or "API_KEY_INVALID" in upper
        or "API KEY NOT VALID" in upper
        or "INVALID API KEY" in upper
        or "PERMISSION_DENIED" in upper
        or "UNAUTHORIZED" in upper
        or "INCORRECT API KEY" in upper
    ):
        return AIErrorInfo(
            category="INVALID_KEY",
            retryable=False,
            switch_model=False,
            retry_delay_seconds=None,
            user_message=(
                f"{provider} API authentication failed. Please verify the configured API key in backend/.env."
            ),
            log_summary=f"{provider} rejected credentials (invalid or unauthorized API key).",
            http_status=503,
        )

    # 2. HTTP 429 / RESOURCE_EXHAUSTED: distinguish daily quota exceeded vs temporary rate limit
    is_429 = (
        status_code == 429
        or "429" in upper
        or "RESOURCE_EXHAUSTED" in upper
        or "TOO MANY REQUESTS" in upper
        or "RATE_LIMIT" in upper
        or "RATE LIMIT" in upper
        or "QUOTA" in upper
    )
    if is_429:
        quota_markers = (
            "QUOTA_EXCEEDED",
            "QUOTA EXCEEDED",
            "EXCEEDED YOUR CURRENT QUOTA",
            "INSUFFICIENT_QUOTA",
            "GENERATEREQUESTSPERDAY",
            "PERDAY",
            "PER_DAY",
            "DAILY",
            "LIMIT: 0",
            "LIMIT:0",
            "QUOTAVALUE\": \"0\"",
            "QUOTA_LIMIT_VALUE",
            "BILLING",
            "PLAN AND BILLING",
        )
        rate_limit_markers = (
            "PERMINUTE",
            "PER_MINUTE",
            "RPM",
            "TPM",
            "RATE LIMIT",
            "RATE_LIMIT",
            "GENERATEREQUESTSPERMINUTE",
        )
        has_quota_exhaustion = any(marker in upper for marker in quota_markers)
        has_rate_marker = any(marker in upper for marker in rate_limit_markers)

        if has_quota_exhaustion and not (has_rate_marker and "LIMIT: 0" not in upper and "DAILY" not in upper and "BILLING" not in upper):
            return AIErrorInfo(
                category="QUOTA_EXCEEDED",
                retryable=False,
                switch_model=True,
                retry_delay_seconds=None,
                user_message=(
                    f"{provider} API quota has been exhausted. Please wait for your quota to reset, upgrade billing, or configure a fallback AI provider."
                ),
                log_summary=f"{provider} daily/billing quota exhausted (HTTP 429 RESOURCE_EXHAUSTED); skipping retries.",
                http_status=429,
            )

        wait_hint = (
            f" Recommended retry delay: {retry_delay:g}s."
            if retry_delay is not None
            else ""
        )
        return AIErrorInfo(
            category="RATE_LIMIT",
            retryable=True,
            switch_model=True,
            retry_delay_seconds=retry_delay,
            user_message=(
                f"{provider} is experiencing high request rate limits right now. Please try again in a few moments."
            ),
            log_summary=f"{provider} temporary rate limit reached (HTTP 429).{wait_hint}",
            http_status=429,
        )

    # 3. Model not found
    if status_code == 404 or "404" in upper or "NOT_FOUND" in upper or "MODEL_NOT_FOUND" in upper:
        return AIErrorInfo(
            category="MODEL_NOT_FOUND",
            retryable=False,
            switch_model=True,
            retry_delay_seconds=None,
            user_message=f"The requested {provider} model is currently unavailable.",
            log_summary=f"{provider} model not found or unsupported.",
            http_status=503,
        )

    # 4. Transient availability / network errors
    if (
        status_code in (500, 502, 503, 504)
        or isinstance(exc, (httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError))
        or any(
            code in upper
            for code in ("503", "504", "502", "UNAVAILABLE", "DEADLINE_EXCEEDED", "TIMEOUT", "TIMED OUT", "OVERLOADED", "CONNECTION")
        )
    ):
        return AIErrorInfo(
            category="UNAVAILABLE",
            retryable=True,
            switch_model=True,
            retry_delay_seconds=retry_delay,
            user_message=f"{provider} service is temporarily unavailable. Please try again shortly.",
            log_summary=f"{provider} temporary unavailability or network timeout.",
            http_status=503,
        )

    return AIErrorInfo(
        category="UNKNOWN",
        retryable=False,
        switch_model=False,
        retry_delay_seconds=None,
        user_message=f"{provider} could not process the request cleanly right now. Please try again.",
        log_summary=f"{provider} execution error ({type(exc).__name__}).",
        http_status=502,
    )


# ---------------------------------------------------------------------------
# Thread-safe TTL Cache
# ---------------------------------------------------------------------------

class AIResponseCache:
    """In-memory TTL cache storing only validated, successful AI responses."""

    def __init__(self, max_entries: int = 256) -> None:
        self._lock = threading.Lock()
        self._entries: dict[str, tuple[float, Any]] = {}
        self._max_entries = max_entries

    @staticmethod
    def build_key(namespace: str, payload: dict[str, Any]) -> str:
        canonical = json.dumps({"ns": namespace, "payload": payload}, sort_keys=True, ensure_ascii=True)
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def get(self, key: str) -> Optional[Any]:
        ttl = max(0, int(settings.ai_cache_ttl_seconds))
        if ttl <= 0:
            return None
        now = time.monotonic()
        with self._lock:
            item = self._entries.get(key)
            if not item:
                return None
            expires_at, value = item
            if now >= expires_at:
                self._entries.pop(key, None)
                return None
            return copy.deepcopy(value)

    def set(self, key: str, value: Any) -> None:
        ttl = max(0, int(settings.ai_cache_ttl_seconds))
        if ttl <= 0:
            return
        now = time.monotonic()
        with self._lock:
            if len(self._entries) >= self._max_entries and key not in self._entries:
                # Evict expired entries first, then oldest
                expired = [k for k, (exp, _) in self._entries.items() if now >= exp]
                for k in expired:
                    self._entries.pop(k, None)
                if len(self._entries) >= self._max_entries:
                    oldest_key = min(self._entries, key=lambda k: self._entries[k][0])
                    self._entries.pop(oldest_key, None)
            self._entries[key] = (now + ttl, copy.deepcopy(value))

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()

    def size(self) -> int:
        now = time.monotonic()
        with self._lock:
            expired = [k for k, (exp, _) in self._entries.items() if now >= exp]
            for k in expired:
                self._entries.pop(k, None)
            return len(self._entries)


ai_cache = AIResponseCache()


# ---------------------------------------------------------------------------
# Provider-Independent Abstractions
# ---------------------------------------------------------------------------

@dataclass
class AIToolCall:
    name: str
    arguments: dict[str, Any]
    call_id: str = ""


@dataclass
class AIModelResponse:
    text: str
    function_calls: list[AIToolCall] = field(default_factory=list)
    provider: str = "gemini"
    model: str = ""
    assistant_content: Any = None


@dataclass
class AIInvocationResult:
    text: str
    provider_used: str
    model_used: str
    used_fallback: bool = False
    retries_performed: int = 0


def _schema_to_json_schema(schema: Any) -> dict[str, Any]:
    """Convert a google.genai Schema/dict recursively into standard JSON Schema."""
    if schema is None:
        return {"type": "object", "properties": {}}
    if isinstance(schema, dict):
        out: dict[str, Any] = {}
        for k, v in schema.items():
            if k == "type" and isinstance(v, str):
                out[k] = v.lower()
            elif k == "properties" and isinstance(v, dict):
                out[k] = {pk: _schema_to_json_schema(pv) for pk, pv in v.items()}
            elif k == "items":
                out[k] = _schema_to_json_schema(v)
            else:
                out[k] = v
        return out

    # Pydantic/SDK Schema object
    out = {}
    schema_type = getattr(schema, "type", None)
    if schema_type is not None:
        type_str = getattr(schema_type, "value", str(schema_type))
        out["type"] = str(type_str).split(".")[-1].lower()
    desc = getattr(schema, "description", None)
    if desc:
        out["description"] = desc
    enum_vals = getattr(schema, "enum", None)
    if enum_vals:
        out["enum"] = list(enum_vals)
    props = getattr(schema, "properties", None)
    if props:
        out["properties"] = {pk: _schema_to_json_schema(pv) for pk, pv in props.items()}
    items = getattr(schema, "items", None)
    if items is not None:
        out["items"] = _schema_to_json_schema(items)
    required = getattr(schema, "required", None)
    if required:
        out["required"] = list(required)
    return out


def convert_gemini_tools_to_openai(tools: Optional[types.Tool]) -> list[dict[str, Any]]:
    """Convert google.genai types.Tool function declarations into OpenAI tool specs."""
    if not tools or not getattr(tools, "function_declarations", None):
        return []
    specs: list[dict[str, Any]] = []
    for decl in tools.function_declarations:
        specs.append(
            {
                "type": "function",
                "function": {
                    "name": decl.name,
                    "description": decl.description or "",
                    "parameters": _schema_to_json_schema(decl.parameters),
                },
            }
        )
    return specs


class BaseAIProvider(ABC):
    provider_name: str = "base"

    @abstractmethod
    def is_configured(self) -> bool:
        ...

    @abstractmethod
    def model_candidates(self) -> list[str]:
        ...

    @abstractmethod
    def generate_turn(
        self,
        *,
        model_name: str,
        system_instruction: str,
        messages: list[dict[str, Any]],
        tools: Optional[types.Tool],
        temperature: float,
    ) -> AIModelResponse:
        ...


class GeminiAIProvider(BaseAIProvider):
    provider_name = "gemini"

    def __init__(self, client_factory: Optional[Callable[[], genai.Client]] = None) -> None:
        self._client_factory = client_factory

    def is_configured(self) -> bool:
        sync_env_if_changed()
        api_key = (settings.gemini_api_key or "").strip()
        return bool(api_key and api_key != "your_gemini_api_key_here")

    def _get_client(self) -> genai.Client:
        if self._client_factory is not None:
            return self._client_factory()
        sync_env_if_changed()
        api_key = (settings.gemini_api_key or "").strip()
        if not api_key or api_key == "your_gemini_api_key_here":
            raise AIProviderConfigError(
                "GEMINI_API_KEY is not configured. Set a valid GEMINI_API_KEY in backend/.env."
            )
        return genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                timeout=25000,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        )

    def model_candidates(self) -> list[str]:
        sync_env_if_changed()
        raw = [
            settings.gemini_model,
            "gemini-3.5-flash-lite",
            "gemini-3.1-flash-lite",
            "gemini-3.5-flash",
            "gemini-3.6-flash",
        ]
        return list(dict.fromkeys([m for m in raw if m]))

    @staticmethod
    def _to_gemini_contents(messages: list[dict[str, Any]]) -> list[Any]:
        contents: list[Any] = []
        for msg in messages:
            role = msg["role"]
            if role == "user":
                contents.append(msg["content"])
            elif role == "assistant_tool_calls":
                if msg.get("gemini_content") is not None:
                    contents.append(msg["gemini_content"])
                else:
                    parts = [
                        types.Part.from_function_call(name=tc.name, args=tc.arguments)
                        for tc in msg.get("tool_calls", [])
                    ]
                    contents.append(types.Content(role="model", parts=parts))
            elif role == "tool_results":
                response_parts = [
                    types.Part.from_function_response(name=item["name"], response=item["response"])
                    for item in msg["results"]
                ]
                contents.append(types.Content(role="user", parts=response_parts))
        return contents

    def generate_turn(
        self,
        *,
        model_name: str,
        system_instruction: str,
        messages: list[dict[str, Any]],
        tools: Optional[types.Tool],
        temperature: float,
    ) -> AIModelResponse:
        client = self._get_client()
        contents = self._to_gemini_contents(messages)
        config_kwargs: dict[str, Any] = {
            "system_instruction": system_instruction,
            "temperature": temperature,
        }
        if tools is not None:
            config_kwargs["tools"] = [tools]

        resp = client.models.generate_content(
            model=model_name,
            contents=contents,
            config=types.GenerateContentConfig(**config_kwargs),
        )
        raw_fcs = getattr(resp, "function_calls", None) or []
        parsed_calls = [
            AIToolCall(
                name=fc.name,
                arguments=dict(fc.args) if getattr(fc, "args", None) else {},
                call_id=f"call_{idx}_{fc.name}",
            )
            for idx, fc in enumerate(raw_fcs)
        ]
        assistant_content = None
        candidates = getattr(resp, "candidates", None)
        if candidates and getattr(candidates[0], "content", None):
            assistant_content = candidates[0].content

        return AIModelResponse(
            text=getattr(resp, "text", None) or "",
            function_calls=parsed_calls,
            provider="gemini",
            model=model_name,
            assistant_content=assistant_content,
        )


class OpenAICompatibleFallbackProvider(BaseAIProvider):
    """Fallback AI provider supporting OpenAI, OpenRouter, Groq, or any OpenAI-compatible endpoint."""

    @property
    def provider_name(self) -> str:  # type: ignore[override]
        return (settings.fallback_ai_provider or "fallback").strip() or "fallback"

    def is_configured(self) -> bool:
        sync_env_if_changed()
        api_key = (settings.fallback_ai_api_key or "").strip()
        model = (settings.fallback_ai_model or "").strip()
        return bool(api_key and model)

    def model_candidates(self) -> list[str]:
        sync_env_if_changed()
        m = (settings.fallback_ai_model or "").strip()
        return [m] if m else []

    @staticmethod
    def _to_openai_messages(system_instruction: str, messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = [{"role": "system", "content": system_instruction}]
        for msg in messages:
            role = msg["role"]
            if role == "user":
                out.append({"role": "user", "content": str(msg["content"])})
            elif role == "assistant_tool_calls":
                tool_calls_payload = [
                    {
                        "id": tc.call_id or f"call_{idx}_{tc.name}",
                        "type": "function",
                        "function": {
                            "name": tc.name,
                            "arguments": json.dumps(tc.arguments),
                        },
                    }
                    for idx, tc in enumerate(msg.get("tool_calls", []))
                ]
                out.append(
                    {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": tool_calls_payload,
                    }
                )
            elif role == "tool_results":
                for item in msg["results"]:
                    out.append(
                        {
                            "role": "tool",
                            "tool_call_id": item["call_id"],
                            "content": json.dumps(item["response"]),
                        }
                    )
        return out

    def generate_turn(
        self,
        *,
        model_name: str,
        system_instruction: str,
        messages: list[dict[str, Any]],
        tools: Optional[types.Tool],
        temperature: float,
    ) -> AIModelResponse:
        sync_env_if_changed()
        api_key = (settings.fallback_ai_api_key or "").strip()
        base_url = (settings.fallback_ai_base_url or "https://api.openai.com/v1").strip().rstrip("/")
        if not api_key or not model_name:
            raise AIProviderConfigError("Fallback AI provider credentials are not configured.")

        payload: dict[str, Any] = {
            "model": model_name,
            "messages": self._to_openai_messages(system_instruction, messages),
            "temperature": temperature,
        }
        openai_tools = convert_gemini_tools_to_openai(tools)
        if openai_tools:
            payload["tools"] = openai_tools
            payload["tool_choice"] = "auto"

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(f"{base_url}/chat/completions", json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        choices = data.get("choices") or []
        if not choices:
            raise AIProviderExecutionError(
                "Fallback AI provider returned an empty response.",
                category="UNKNOWN",
                http_status=502,
            )

        message = choices[0].get("message") or {}
        raw_tcs = message.get("tool_calls") or []
        parsed_calls: list[AIToolCall] = []
        for idx, tc in enumerate(raw_tcs):
            fn = tc.get("function") or {}
            args_raw = fn.get("arguments") or "{}"
            try:
                args = json.loads(args_raw) if isinstance(args_raw, str) else dict(args_raw)
            except json.JSONDecodeError:
                args = {}
            parsed_calls.append(
                AIToolCall(
                    name=fn.get("name", ""),
                    arguments=args if isinstance(args, dict) else {},
                    call_id=tc.get("id") or f"call_{idx}",
                )
            )

        return AIModelResponse(
            text=message.get("content") or "",
            function_calls=parsed_calls,
            provider=self.provider_name,
            model=model_name,
        )


# ---------------------------------------------------------------------------
# Unified Provider-Independent AI Service
# ---------------------------------------------------------------------------

def is_any_ai_provider_configured(
    primary: Optional[BaseAIProvider] = None,
    fallback: Optional[BaseAIProvider] = None,
) -> bool:
    p = primary or GeminiAIProvider()
    f = fallback or OpenAICompatibleFallbackProvider()
    return p.is_configured() or f.is_configured()


class AIService:
    """
    Executes single-turn and multi-turn tool-calling AI requests with:
    - Retry delay & exponential backoff for temporary rate limits
    - Immediate halt + fallback switch on quota exceeded or invalid key
    - Activity logging for RETRYING, FALLBACK, FAILED, and SUCCESS states
    """

    def __init__(
        self,
        *,
        primary_provider: Optional[BaseAIProvider] = None,
        fallback_provider: Optional[BaseAIProvider] = None,
        sleep_fn: Callable[[float], None] = time.sleep,
        max_retry_delay_seconds: float = 15.0,
    ) -> None:
        self.primary_provider = primary_provider or GeminiAIProvider()
        self.fallback_provider = fallback_provider or OpenAICompatibleFallbackProvider()
        self.sleep_fn = sleep_fn
        self.max_retry_delay_seconds = max_retry_delay_seconds

    def _compute_sleep_seconds(self, attempt: int, err_info: AIErrorInfo) -> float:
        if err_info.retry_delay_seconds is not None:
            return min(max(err_info.retry_delay_seconds, 0.1), self.max_retry_delay_seconds)
        return min(1.0 * (2 ** attempt), self.max_retry_delay_seconds)

    def _call_provider_with_retries(
        self,
        *,
        provider: BaseAIProvider,
        system_instruction: str,
        messages: list[dict[str, Any]],
        tools: Optional[types.Tool],
        temperature: float,
        db: Optional[Session],
        run_id: Optional[str],
        goal_id: Optional[str],
        step_counter: list[int],
        user_id: Optional[str],
        round_idx: int,
    ) -> tuple[Optional[AIModelResponse], Optional[AIErrorInfo], int]:
        candidates = provider.model_candidates()
        if not candidates:
            return None, AIErrorInfo(
                category="MODEL_NOT_FOUND",
                retryable=False,
                switch_model=False,
                retry_delay_seconds=None,
                user_message="No AI model is configured.",
                log_summary="No model candidates available.",
                http_status=503,
            ), 0

        max_retries = max(0, min(int(settings.agent_max_retries), 3))
        last_err_info: Optional[AIErrorInfo] = None
        retries_done = 0

        for model_name in candidates:
            for attempt in range(max_retries + 1):
                try:
                    started = time.perf_counter()
                    resp = provider.generate_turn(
                        model_name=model_name,
                        system_instruction=system_instruction,
                        messages=messages,
                        tools=tools,
                        temperature=temperature,
                    )
                    duration_ms = (time.perf_counter() - started) * 1000.0
                    if db is not None:
                        step_counter[0] += 1
                        log_activity(
                            db,
                            user_id=user_id,
                            run_id=run_id,
                            goal_id=goal_id,
                            step_number=step_counter[0],
                            step_name=f"{provider.provider_name.title()} reasoning round {round_idx + 1}",
                            tool_name=f"{provider.provider_name}_model",
                            tool_input={"provider": provider.provider_name, "model": model_name, "round": round_idx + 1},
                            tool_output={
                                "function_calls": [fc.name for fc in resp.function_calls],
                                "has_text": bool(resp.text),
                            },
                            duration_ms=duration_ms,
                            status="SUCCESS",
                        )
                    return resp, None, retries_done

                except AIProviderConfigError as exc:
                    info = AIErrorInfo(
                        category="INVALID_KEY",
                        retryable=False,
                        switch_model=False,
                        retry_delay_seconds=None,
                        user_message=sanitize_error_message(exc),
                        log_summary=sanitize_error_message(exc),
                        http_status=503,
                    )
                    return None, info, retries_done

                except Exception as exc:
                    err_info = classify_ai_error(exc, provider=provider.provider_name.title())
                    last_err_info = err_info

                    # Never retry invalid API key; skip retries on quota-exhausted model and move to next candidate if any
                    if err_info.category == "INVALID_KEY":
                        return None, err_info, retries_done
                    if err_info.category == "QUOTA_EXCEEDED":
                        break

                    if err_info.retryable and attempt < max_retries:
                        delay = self._compute_sleep_seconds(attempt, err_info)
                        retries_done += 1
                        if db is not None:
                            step_counter[0] += 1
                            log_activity(
                                db,
                                user_id=user_id,
                                run_id=run_id,
                                goal_id=goal_id,
                                step_number=step_counter[0],
                                step_name=f"Retrying {provider.provider_name.title()} after {err_info.category.lower()} ({delay:g}s delay)",
                                tool_name=f"{provider.provider_name}_model",
                                tool_input={
                                    "provider": provider.provider_name,
                                    "model": model_name,
                                    "attempt": attempt + 1,
                                    "delay_seconds": delay,
                                },
                                duration_ms=0.0,
                                status="RETRYING",
                                error_message=err_info.log_summary,
                            )
                        self.sleep_fn(delay)
                        continue

                    # Retries exhausted or non-retryable on this model
                    if err_info.switch_model:
                        break
                    return None, err_info, retries_done

        return None, last_err_info, retries_done

    def _run_tool_loop_on_provider(
        self,
        *,
        provider: BaseAIProvider,
        system_instruction: str,
        user_content: str,
        tools: Optional[types.Tool],
        temperature: float,
        db: Optional[Session],
        run_id: Optional[str],
        goal_id: Optional[str],
        step_counter: list[int],
        user_id: Optional[str],
        max_rounds: int,
    ) -> tuple[Optional[AIInvocationResult], Optional[AIErrorInfo], int]:
        messages: list[dict[str, Any]] = [{"role": "user", "content": user_content}]
        total_retries = 0

        for round_idx in range(max_rounds):
            resp, err_info, retries = self._call_provider_with_retries(
                provider=provider,
                system_instruction=system_instruction,
                messages=messages,
                tools=tools,
                temperature=temperature,
                db=db,
                run_id=run_id,
                goal_id=goal_id,
                step_counter=step_counter,
                user_id=user_id,
                round_idx=round_idx,
            )
            total_retries += retries
            if resp is None:
                return None, err_info, total_retries

            if not resp.function_calls:
                return (
                    AIInvocationResult(
                        text=resp.text or "",
                        provider_used=resp.provider,
                        model_used=resp.model,
                        retries_performed=total_retries,
                    ),
                    None,
                    total_retries,
                )

            if db is None:
                raise AIProviderExecutionError(
                    "Tool execution requested without an active database session.",
                    category="UNKNOWN",
                    http_status=500,
                )

            messages.append(
                {
                    "role": "assistant_tool_calls",
                    "tool_calls": resp.function_calls,
                    "gemini_content": resp.assistant_content,
                }
            )
            results_payload: list[dict[str, Any]] = []
            for fc in resp.function_calls:
                step_counter[0] += 1
                tool_res = dispatch_tool(
                    tool_name=fc.name,
                    tool_args=fc.arguments,
                    db=db,
                    run_id=run_id,
                    goal_id=goal_id,
                    step_number=step_counter[0],
                    user_id=user_id,
                    step_label=f"Tool called: {fc.name}",
                )
                results_payload.append(
                    {
                        "name": fc.name,
                        "call_id": fc.call_id,
                        "response": tool_res,
                    }
                )
            messages.append({"role": "tool_results", "results": results_payload})

        return (
            None,
            AIErrorInfo(
                category="UNKNOWN",
                retryable=False,
                switch_model=False,
                retry_delay_seconds=None,
                user_message="Agent exceeded maximum reasoning rounds without finalizing output.",
                log_summary="Exceeded max function-calling rounds.",
                http_status=502,
            ),
            total_retries,
        )

    def run_with_tools(
        self,
        *,
        system_instruction: str,
        user_content: str,
        tools: Optional[types.Tool],
        db: Optional[Session],
        run_id: Optional[str],
        goal_id: Optional[str],
        step_counter: list[int],
        user_id: Optional[str] = None,
        max_rounds: int = 8,
        temperature: float = 0.2,
    ) -> AIInvocationResult:
        """
        Execute an AI request (with optional tools), applying:
        1. Primary Gemini provider with smart retry & quota detection
        2. Fallback OpenAI-compatible provider if Gemini fails or is unconfigured
        3. Clean user-facing error + FAILED activity log if all providers fail
        """
        primary_configured = self.primary_provider.is_configured()
        fallback_configured = self.fallback_provider.is_configured()

        if not primary_configured and not fallback_configured:
            msg = "GEMINI_API_KEY is not configured. Set a valid GEMINI_API_KEY (or fallback AI credentials) in backend/.env."
            if db is not None:
                step_counter[0] += 1
                log_activity(
                    db,
                    user_id=user_id,
                    run_id=run_id,
                    goal_id=goal_id,
                    step_number=step_counter[0],
                    step_name="AI provider configuration missing",
                    tool_name="ai_service",
                    status="FAILED",
                    error_message=msg,
                )
            raise AIProviderConfigError(msg)

        primary_err: Optional[AIErrorInfo] = None
        total_retries = 0

        if primary_configured:
            result, primary_err, retries = self._run_tool_loop_on_provider(
                provider=self.primary_provider,
                system_instruction=system_instruction,
                user_content=user_content,
                tools=tools,
                temperature=temperature,
                db=db,
                run_id=run_id,
                goal_id=goal_id,
                step_counter=step_counter,
                user_id=user_id,
                max_rounds=max_rounds,
            )
            total_retries += retries
            if result is not None:
                return result

        # Primary failed or wasn't configured — evaluate fallback
        if fallback_configured:
            reason_summary = (
                primary_err.log_summary if primary_err else "Primary Gemini provider is not configured."
            )
            if db is not None:
                step_counter[0] += 1
                log_activity(
                    db,
                    user_id=user_id,
                    run_id=run_id,
                    goal_id=goal_id,
                    step_number=step_counter[0],
                    step_name=f"Switching to fallback AI provider ({self.fallback_provider.provider_name})",
                    tool_name="ai_fallback",
                    tool_input={
                        "fallback_provider": self.fallback_provider.provider_name,
                        "fallback_model": (self.fallback_provider.model_candidates() or [""])[0],
                        "primary_error_category": primary_err.category if primary_err else "NOT_CONFIGURED",
                    },
                    duration_ms=0.0,
                    status="FALLBACK",
                    error_message=reason_summary,
                )

            fb_result, fb_err, fb_retries = self._run_tool_loop_on_provider(
                provider=self.fallback_provider,
                system_instruction=system_instruction,
                user_content=user_content,
                tools=tools,
                temperature=temperature,
                db=db,
                run_id=run_id,
                goal_id=goal_id,
                step_counter=step_counter,
                user_id=user_id,
                max_rounds=max_rounds,
            )
            total_retries += fb_retries
            if fb_result is not None:
                fb_result.used_fallback = True
                fb_result.retries_performed = total_retries
                return fb_result

            # Fallback also failed
            err_to_report = fb_err or primary_err
            final_msg = (
                "Both primary (Gemini) and fallback AI providers are currently unavailable. "
                + (err_to_report.user_message if err_to_report else "Please try again later.")
            )
            if db is not None:
                step_counter[0] += 1
                log_activity(
                    db,
                    user_id=user_id,
                    run_id=run_id,
                    goal_id=goal_id,
                    step_number=step_counter[0],
                    step_name="All AI providers failed",
                    tool_name="ai_service",
                    status="FAILED",
                    error_message=final_msg,
                )
            raise AIProviderExecutionError(
                final_msg,
                category=err_to_report.category if err_to_report else "UNAVAILABLE",
                http_status=err_to_report.http_status if err_to_report else 503,
            )

        # No fallback configured
        final_err = primary_err or AIErrorInfo(
            category="UNKNOWN",
            retryable=False,
            switch_model=False,
            retry_delay_seconds=None,
            user_message="AI service failed to respond cleanly.",
            log_summary="Unknown AI service failure.",
            http_status=502,
        )
        if db is not None:
            step_counter[0] += 1
            log_activity(
                db,
                user_id=user_id,
                run_id=run_id,
                goal_id=goal_id,
                step_number=step_counter[0],
                step_name=f"Gemini API failed ({final_err.category})",
                tool_name="gemini_model",
                tool_input={"category": final_err.category},
                duration_ms=0.0,
                status="FAILED",
                error_message=final_err.user_message,
            )
        raise AIProviderExecutionError(
            final_err.user_message,
            category=final_err.category,
            http_status=final_err.http_status,
        )

    def verify_connection(self) -> dict[str, Any]:
        """Verify AI provider connectivity safely without exposing secrets or raw errors."""
        started = time.perf_counter()
        primary_configured = self.primary_provider.is_configured()
        fallback_configured = self.fallback_provider.is_configured()

        if primary_configured:
            last_info: Optional[AIErrorInfo] = None
            for model_name in self.primary_provider.model_candidates():
                try:
                    t0 = time.perf_counter()
                    resp = self.primary_provider.generate_turn(
                        model_name=model_name,
                        system_instruction="Respond concisely.",
                        messages=[{"role": "user", "content": "Reply with OK"}],
                        tools=None,
                        temperature=0.0,
                    )
                    latency = round((time.perf_counter() - t0) * 1000.0, 2)
                    if resp.text:
                        return {
                            "connected": True,
                            "provider": "gemini",
                            "model": model_name,
                            "configured_model": settings.gemini_model,
                            "fallback_configured": fallback_configured,
                            "latency_ms": latency,
                            "error": None,
                        }
                except Exception as exc:
                    last_info = classify_ai_error(exc, provider="Gemini")
                    if not last_info.switch_model:
                        break

            # If Gemini failed and fallback is configured, test fallback connectivity too
            if fallback_configured:
                for fb_model in self.fallback_provider.model_candidates():
                    try:
                        t0 = time.perf_counter()
                        fb_resp = self.fallback_provider.generate_turn(
                            model_name=fb_model,
                            system_instruction="Respond concisely.",
                            messages=[{"role": "user", "content": "Reply with OK"}],
                            tools=None,
                            temperature=0.0,
                        )
                        latency = round((time.perf_counter() - t0) * 1000.0, 2)
                        if fb_resp.text:
                            return {
                                "connected": True,
                                "provider": self.fallback_provider.provider_name,
                                "model": fb_model,
                                "configured_model": settings.gemini_model,
                                "fallback_configured": True,
                                "used_fallback": True,
                                "latency_ms": latency,
                                "error": last_info.user_message if last_info else None,
                            }
                    except Exception:
                        pass

            return {
                "connected": False,
                "provider": "gemini",
                "model": settings.gemini_model,
                "configured_model": settings.gemini_model,
                "fallback_configured": fallback_configured,
                "latency_ms": round((time.perf_counter() - started) * 1000.0, 2),
                "error": last_info.user_message if last_info else "Gemini connection failed.",
            }

        if fallback_configured:
            fb_model = (self.fallback_provider.model_candidates() or [""])[0]
            try:
                t0 = time.perf_counter()
                fb_resp = self.fallback_provider.generate_turn(
                    model_name=fb_model,
                    system_instruction="Respond concisely.",
                    messages=[{"role": "user", "content": "Reply with OK"}],
                    tools=None,
                    temperature=0.0,
                )
                latency = round((time.perf_counter() - t0) * 1000.0, 2)
                return {
                    "connected": bool(fb_resp.text),
                    "provider": self.fallback_provider.provider_name,
                    "model": fb_model,
                    "fallback_configured": True,
                    "used_fallback": True,
                    "latency_ms": latency,
                    "error": None,
                }
            except Exception as exc:
                info = classify_ai_error(exc, provider=self.fallback_provider.provider_name.title())
                return {
                    "connected": False,
                    "provider": self.fallback_provider.provider_name,
                    "model": fb_model,
                    "fallback_configured": True,
                    "latency_ms": round((time.perf_counter() - started) * 1000.0, 2),
                    "error": info.user_message,
                }

        return {
            "connected": False,
            "provider": "gemini",
            "model": settings.gemini_model,
            "fallback_configured": False,
            "latency_ms": 0.0,
            "error": "No AI provider key is configured in backend/.env.",
        }


default_ai_service = AIService()
