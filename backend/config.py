from pathlib import Path
from dotenv import dotenv_values
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"


class Settings(BaseSettings):
    """Application settings loaded from environment variables and backend/.env."""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    fallback_ai_provider: str = ""
    fallback_ai_api_key: str = ""
    fallback_ai_model: str = ""
    fallback_ai_base_url: str = "https://api.openai.com/v1"
    ai_cache_ttl_seconds: int = 1800
    database_url: str = f"sqlite:///{(BASE_DIR / 'deadlinepilot.db').as_posix()}"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    cors_origin_regex: str = r"^https://deadlinepilot-ai-frontend(?:-[a-z0-9-]+)?\.vercel\.app$"
    agent_max_retries: int = 2
    supabase_url: str = ""
    supabase_publishable_key: str = ""

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        cleaned: list[str] = []
        for item in self.cors_origins.split(","):
            origin = item.strip().strip('"').strip("'").rstrip("/")
            if origin:
                cleaned.append(origin)
        return cleaned


settings = Settings()
_last_env_mtime: float | None = ENV_FILE.stat().st_mtime if ENV_FILE.exists() else None


def sync_env_if_changed() -> Settings:
    """Hot-reload dynamic keys if backend/.env is edited on disk."""
    global _last_env_mtime
    if not ENV_FILE.exists():
        return settings

    current_mtime = ENV_FILE.stat().st_mtime
    if _last_env_mtime is None or current_mtime != _last_env_mtime:
        _last_env_mtime = current_mtime
        values = dotenv_values(ENV_FILE)
        if "GEMINI_API_KEY" in values and values["GEMINI_API_KEY"] is not None:
            settings.gemini_api_key = values["GEMINI_API_KEY"].strip()
        if "GEMINI_MODEL" in values and values["GEMINI_MODEL"]:
            settings.gemini_model = values["GEMINI_MODEL"].strip()
        if "FALLBACK_AI_PROVIDER" in values and values["FALLBACK_AI_PROVIDER"] is not None:
            settings.fallback_ai_provider = values["FALLBACK_AI_PROVIDER"].strip()
        if "FALLBACK_AI_API_KEY" in values and values["FALLBACK_AI_API_KEY"] is not None:
            settings.fallback_ai_api_key = values["FALLBACK_AI_API_KEY"].strip()
        if "FALLBACK_AI_MODEL" in values and values["FALLBACK_AI_MODEL"] is not None:
            settings.fallback_ai_model = values["FALLBACK_AI_MODEL"].strip()
        if "FALLBACK_AI_BASE_URL" in values and values["FALLBACK_AI_BASE_URL"]:
            settings.fallback_ai_base_url = values["FALLBACK_AI_BASE_URL"].strip()
        if "AI_CACHE_TTL_SECONDS" in values and values["AI_CACHE_TTL_SECONDS"]:
            try:
                settings.ai_cache_ttl_seconds = max(0, int(values["AI_CACHE_TTL_SECONDS"].strip()))
            except ValueError:
                pass
        if "SUPABASE_URL" in values and values["SUPABASE_URL"] is not None:
            settings.supabase_url = values["SUPABASE_URL"].strip()
        if "SUPABASE_PUBLISHABLE_KEY" in values and values["SUPABASE_PUBLISHABLE_KEY"] is not None:
            settings.supabase_publishable_key = values["SUPABASE_PUBLISHABLE_KEY"].strip()
    return settings
