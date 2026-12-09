from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables or a local .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./devpulse.db"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    seed_demo_data: bool = True
    insights_provider: str = "rules"

    # --- authentication
    # Send the session cookie only over HTTPS. Keep false for http://localhost, true in production.
    cookie_secure: bool = False
    session_ttl_days: int = 30  # absolute lifetime of a session
    session_idle_days: int = 7  # a session unused for this long expires
    allow_registration: bool = True
    # Serve the interactive API docs (/docs, /redoc, /openapi.json). Disable in production.
    docs_enabled: bool = True

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
