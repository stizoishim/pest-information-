from functools import lru_cache
import ipaddress
from pathlib import Path
from typing import List, Literal, Union
from urllib.parse import urlparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ENV_FILE = BACKEND_DIR / ".env"

IPNetwork = Union[ipaddress.IPv4Network, ipaddress.IPv6Network]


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
    frontend_url: str = Field(default="", alias="FRONTEND_URL")

    # Proxy IP handling (disabled by default; enable only behind a trusted reverse proxy)
    trust_proxy_headers: bool = Field(default=False, alias="TRUST_PROXY_HEADERS")
    trusted_proxy_ips_raw: str = Field(
        default="127.0.0.1,::1",
        alias="TRUSTED_PROXY_IPS",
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
    rate_limit_max_tracked_keys: int = Field(
        default=10000, ge=100, le=200000, alias="RATE_LIMIT_MAX_TRACKED_KEYS"
    )

    # Image upload validation
    image_max_bytes: int = Field(
        default=5 * 1024 * 1024, ge=1024, le=15 * 1024 * 1024, alias="IMAGE_MAX_BYTES"
    )

    # Signed anonymous client ownership token secret (backend-only)
    client_token_secret: str = Field(default="", alias="CLIENT_TOKEN_SECRET")
    client_token_ttl_seconds: int = Field(
        default=60 * 60 * 24 * 30, ge=300, le=60 * 60 * 24 * 365, alias="CLIENT_TOKEN_TTL_SECONDS"
    )

    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_anon_key: str = Field(default="", alias="SUPABASE_ANON_KEY")
    supabase_service_role_key: str = Field(default="", alias="SUPABASE_SERVICE_ROLE_KEY")

    model_config = SettingsConfigDict(
        env_file=str(DEFAULT_ENV_FILE),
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

    @field_validator("app_env", mode="before")
    @classmethod
    def normalize_app_env(cls, value: str) -> str:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("cors_origins_raw")
    @classmethod
    def reject_wildcard_cors_origins(cls, value: str) -> str:
        origins = [o.strip() for o in value.split(",") if o.strip()]
        for origin in origins:
            if origin == "*" or "*" in origin:
                raise ValueError(
                    "Wildcard '*' is not allowed in CORS_ORIGINS; specify explicit origins."
                )
        return value

    @property
    def is_production(self) -> bool:
        """Whether the application is running in production mode."""
        return self.app_env.strip().lower() == "production"

    @property
    def cors_origins(self) -> List[str]:
        """Return a deduplicated list of explicit allowed CORS origin URLs."""
        candidates = [
            origin.strip().rstrip("/")
            for origin in self.cors_origins_raw.split(",")
            if origin.strip()
        ]
        if self.frontend_url.strip():
            candidates.append(self.frontend_url.strip().rstrip("/"))

        seen: set[str] = set()
        result: List[str] = []
        for origin in candidates:
            if origin == "*" or "*" in origin:
                continue
            if origin not in seen:
                seen.add(origin)
                result.append(origin)
        return result

    @property
    def trusted_proxy_networks(self) -> List[IPNetwork]:
        """Return parsed IP/CIDR networks trusted to supply forwarding headers."""
        networks: List[IPNetwork] = []
        for entry in self.trusted_proxy_ips_raw.split(","):
            raw = entry.strip()
            if not raw:
                continue
            try:
                networks.append(ipaddress.ip_network(raw, strict=False))
            except ValueError:
                continue
        return networks

    @property
    def openai_configured(self) -> bool:
        """Whether an OpenAI API key and model are configured."""
        return bool(self.openai_api_key.strip()) and bool(self.openai_model.strip())

    @property
    def gemini_configured(self) -> bool:
        """Whether a Gemini API key and model are configured."""
        return bool(self.gemini_api_key.strip()) and bool(self.gemini_model.strip())

    @property
    def normalized_supabase_url(self) -> str:
        """Return base Supabase project URL (strips accidental /rest/v1 suffixes)."""
        raw = self.supabase_url.strip().rstrip("/")
        if not raw:
            return ""
        parsed = urlparse(raw)
        if parsed.scheme and parsed.netloc:
            return f"{parsed.scheme}://{parsed.netloc}"
        return raw

    @property
    def supabase_configured(self) -> bool:
        """Whether minimum backend Supabase credentials are present."""
        has_url = bool(self.normalized_supabase_url)
        has_key = bool(
            self.supabase_service_role_key.strip() or self.supabase_anon_key.strip()
        )
        return has_url and has_key

    def validate_production_requirements(self) -> None:
        """Fail safely at startup if required production configuration or secrets are missing."""
        if not self.is_production:
            return

        missing_or_invalid: List[str] = []

        if len(self.client_token_secret.strip()) < 32:
            missing_or_invalid.append("CLIENT_TOKEN_SECRET (min 32 characters)")

        if self.ai_provider == "gemini" and not self.gemini_configured:
            missing_or_invalid.append("GEMINI_API_KEY")
        elif self.ai_provider == "openai" and not self.openai_configured:
            missing_or_invalid.append("OPENAI_API_KEY")

        if not self.normalized_supabase_url:
            missing_or_invalid.append("SUPABASE_URL")
        if not self.supabase_service_role_key.strip():
            missing_or_invalid.append("SUPABASE_SERVICE_ROLE_KEY")

        origins = self.cors_origins
        if not origins:
            missing_or_invalid.append("CORS_ORIGINS")
        else:
            for origin in origins:
                parsed = urlparse(origin)
                is_local = parsed.hostname in ("localhost", "127.0.0.1")
                if parsed.scheme != "https" and not is_local:
                    missing_or_invalid.append(
                        f"CORS_ORIGINS (non-local origin must use https://: {origin})"
                    )

        if missing_or_invalid:
            raise ValueError(
                "Invalid production configuration; missing or unsafe settings: "
                + ", ".join(missing_or_invalid)
            )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
