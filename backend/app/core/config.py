from functools import lru_cache
from typing import List, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env files."""

    app_name: str = Field(default="AI Pest Information Assistant API")
    app_env: str = Field(default="development")
    app_version: str = Field(default="0.1.0")
    host: str = Field(default="127.0.0.1")
    port: int = Field(default=8000)

    cors_origins_raw: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173",
        alias="CORS_ORIGINS",
    )

    # Configurable AI Provider ("gemini" or "openai")
    ai_provider: Literal["openai", "gemini"] = Field(
        default="gemini", alias="AI_PROVIDER"
    )

    # OpenAI settings (backend-only)
    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    openai_model: str = Field(default="gpt-4o-mini", alias="OPENAI_MODEL")
    openai_timeout_seconds: float = Field(
        default=30.0, ge=5.0, le=120.0, alias="OPENAI_TIMEOUT_SECONDS"
    )
    openai_max_output_tokens: int = Field(
        default=700, ge=100, le=2000, alias="OPENAI_MAX_OUTPUT_TOKENS"
    )

    # Google Gemini settings (backend-only)
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="GEMINI_MODEL")
    gemini_timeout_seconds: float = Field(
        default=30.0, ge=5.0, le=120.0, alias="GEMINI_TIMEOUT_SECONDS"
    )
    gemini_max_output_tokens: int = Field(
        default=700, ge=100, le=2000, alias="GEMINI_MAX_OUTPUT_TOKENS"
    )

    # Chat validation & rate limiting
    chat_history_max_messages: int = Field(
        default=16, ge=2, le=40, alias="CHAT_HISTORY_MAX_MESSAGES"
    )
    chat_max_message_chars: int = Field(
        default=2000, ge=100, le=8000, alias="CHAT_MAX_MESSAGE_CHARS"
    )
    chat_rate_limit_max_requests: int = Field(
        default=20, ge=1, le=200, alias="CHAT_RATE_LIMIT_MAX_REQUESTS"
    )
    chat_rate_limit_window_seconds: int = Field(
        default=60, ge=10, le=3600, alias="CHAT_RATE_LIMIT_WINDOW_SECONDS"
    )

    # Image upload validation
    image_max_bytes: int = Field(
        default=5 * 1024 * 1024, ge=1024, le=15 * 1024 * 1024, alias="IMAGE_MAX_BYTES"
    )

    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_anon_key: str = Field(default="", alias="SUPABASE_ANON_KEY")
    supabase_service_role_key: str = Field(default="", alias="SUPABASE_SERVICE_ROLE_KEY")

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    @field_validator("ai_provider", mode="before")
    @classmethod
    def normalize_provider(cls, value: str) -> str:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @property
    def cors_origins(self) -> List[str]:
        """Return a cleaned list of allowed CORS origin URLs."""
        return [
            origin.strip().rstrip("/")
            for origin in self.cors_origins_raw.split(",")
            if origin.strip()
        ]

    @property
    def openai_configured(self) -> bool:
        """Whether an OpenAI API key and model are configured."""
        return bool(self.openai_api_key.strip()) and bool(self.openai_model.strip())

    @property
    def gemini_configured(self) -> bool:
        """Whether a Gemini API key and model are configured."""
        return bool(self.gemini_api_key.strip()) and bool(self.gemini_model.strip())

    @property
    def supabase_configured(self) -> bool:
        """Whether minimum Supabase credentials are present."""
        has_url = bool(self.supabase_url.strip())
        has_key = bool(
            self.supabase_service_role_key.strip() or self.supabase_anon_key.strip()
        )
        return has_url and has_key


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
