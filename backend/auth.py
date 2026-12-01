import hashlib
import time
from typing import Optional

import httpx
from fastapi import Header, HTTPException
from pydantic import BaseModel

from config import settings, sync_env_if_changed


class AuthenticatedUser(BaseModel):
    id: str
    email: str
    full_name: Optional[str] = None


# Short-lived in-memory cache of verified tokens (token_sha256 -> (expires_epoch, AuthenticatedUser))
_TOKEN_CACHE: dict[str, tuple[float, AuthenticatedUser]] = {}
_CACHE_TTL_SECONDS = 30.0


def verify_supabase_access_token(token: str) -> AuthenticatedUser:
    """Verify a Supabase Auth JWT against Supabase's /auth/v1/user endpoint."""
    sync_env_if_changed()
    supabase_url = (settings.supabase_url or "").strip().rstrip("/")
    supabase_key = (settings.supabase_publishable_key or "").strip()

    if not supabase_url or not supabase_key:
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication is not configured on the backend.",
        )

    cache_key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.time()
    cached = _TOKEN_CACHE.get(cache_key)
    if cached and cached[0] > now:
        return cached[1]

    try:
        resp = httpx.get(
            f"{supabase_url}/auth/v1/user",
            headers={
                "apikey": supabase_key,
                "Authorization": f"Bearer {token}",
            },
            timeout=10.0,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Could not verify session with Supabase Auth: {exc}",
        )

    if resp.status_code != 200:
        _TOKEN_CACHE.pop(cache_key, None)
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired authentication session. Please log in again.",
        )

    data = resp.json()
    user_id = data.get("id")
    email = data.get("email") or ""
    meta = data.get("user_metadata") or {}
    full_name = meta.get("full_name") or meta.get("name")

    if not user_id:
        raise HTTPException(status_code=401, detail="Authenticated user ID missing in token.")

    user = AuthenticatedUser(id=user_id, email=email, full_name=full_name)
    _TOKEN_CACHE[cache_key] = (now + _CACHE_TTL_SECONDS, user)
    return user


def get_current_user(authorization: Optional[str] = Header(default=None)) -> AuthenticatedUser:
    """FastAPI dependency requiring a valid Supabase Bearer token."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please log in with Supabase.",
        )
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Empty bearer token.")
    return verify_supabase_access_token(token)

