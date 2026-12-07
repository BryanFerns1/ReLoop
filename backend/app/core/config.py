"""Application configuration.

All configuration is environment driven and validated at import/startup time so
that a misconfigured deployment fails fast instead of serving requests with
unsafe defaults.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["local", "test", "staging", "production"]
AuthMode = Literal["supabase", "dev", "disabled"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Runtime ---------------------------------------------------------------
    app_name: str = "ReLoop API"
    app_version: str = "0.8.0"
    app_env: Environment = "local"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    # Database --------------------------------------------------------------
    database_url: str = "postgresql+psycopg://reloop:reloop@localhost:5432/reloop"
    db_echo: bool = False
    db_pool_size: int = Field(default=5, ge=1, le=50)
    db_max_overflow: int = Field(default=5, ge=0, le=50)

    # Authentication --------------------------------------------------------
    auth_mode: AuthMode = "supabase"
    supabase_url: str | None = None
    supabase_jwt_secret: SecretStr | None = None
    supabase_jwks_url: str | None = None
    supabase_issuer: str | None = None
    supabase_audience: str = "authenticated"
    auth_leeway_seconds: int = Field(default=30, ge=0, le=300)
    dev_auth_secret: SecretStr | None = None
    # Token subjects allowed to review organisation verification. This is an
    # operations-only capability, not a product role exposed in the UI.
    platform_reviewer_subjects: list[str] = []

    # HTTP ------------------------------------------------------------------
    allowed_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    request_id_header: str = "X-Request-ID"
    trust_proxy_headers: bool = False
    security_headers_enabled: bool = True
    hsts_max_age_seconds: int = Field(default=31536000, ge=0)
    # Requests allowed per client address per minute. 0 disables throttling
    # (local/test); staging and production must enable it.
    rate_limit_per_minute: int = Field(default=0, ge=0, le=100_000)

    # Private object storage ------------------------------------------------
    # supabase = private bucket with signed URLs
    # local    = local filesystem, local/test only (used by the staging gate)
    # disabled = document endpoints return a safe 503
    storage_backend: Literal["supabase", "local", "disabled"] = "disabled"
    storage_bucket: str = "material-documents"
    storage_local_path: str = "var/material-documents"
    storage_max_bytes: int = Field(default=10 * 1024 * 1024, ge=1, le=50 * 1024 * 1024)
    supabase_service_role_key: SecretStr | None = None

    # AI providers (Phase 08) ------------------------------------------------
    # disabled = deterministic fallbacks only; no model is called.
    ai_provider: Literal["disabled", "openai_compatible"] = "disabled"
    ai_base_url: str = "https://api.openai.com/v1"
    ai_api_key: SecretStr | None = None
    ai_model: str = "gpt-4o-mini"
    ai_timeout_seconds: float = Field(default=20.0, ge=1.0, le=120.0)
    ai_max_output_tokens: int = Field(default=800, ge=64, le=4096)
    ai_daily_token_budget: int = Field(default=40000, ge=0)

    # Logistics provider. disabled = labelled straight-line approximation only.
    routing_provider: Literal["disabled", "openstreetmap"] = "disabled"
    routing_base_url: str = "https://router.project-osrm.org"
    routing_timeout_seconds: float = Field(default=8.0, ge=1.0, le=60.0)

    # Environmental impact. Factors must be explicitly configured with a
    # source; without them, CO2e is omitted rather than invented.
    impact_emission_factors: dict[str, dict] = {}

    # Observability ---------------------------------------------------------
    log_level: str = "INFO"
    log_json: bool = True

    # Local demo data -------------------------------------------------------
    seed_demo_data: bool = False

    # ------------------------------------------------------------------ utils
    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def is_local_like(self) -> bool:
        return self.app_env in ("local", "test")

    @property
    def resolved_supabase_issuer(self) -> str | None:
        if self.supabase_issuer:
            return self.supabase_issuer.rstrip("/")
        if self.supabase_url:
            return f"{self.supabase_url.rstrip('/')}/auth/v1"
        return None

    @property
    def resolved_jwks_url(self) -> str | None:
        if self.supabase_jwks_url:
            return self.supabase_jwks_url
        if self.supabase_url:
            return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        return None

    @property
    def storage_enabled(self) -> bool:
        return self.storage_backend in ("supabase", "local")

    # -------------------------------------------------------------- validation
    @model_validator(mode="after")
    def _validate(self) -> Settings:
        self.supabase_url = self.supabase_url.rstrip("/") if self.supabase_url else None
        self.log_level = self.log_level.upper()

        if self.auth_mode == "supabase":
            if not self.resolved_jwks_url and not self.supabase_jwt_secret:
                raise ValueError(
                    "AUTH_MODE=supabase requires SUPABASE_URL (for JWKS) or SUPABASE_JWT_SECRET"
                )
        if self.auth_mode == "dev":
            if not self.is_local_like:
                raise ValueError("AUTH_MODE=dev is only permitted when APP_ENV is local or test")
            secret = self.dev_auth_secret.get_secret_value() if self.dev_auth_secret else ""
            if len(secret) < 32:
                raise ValueError("AUTH_MODE=dev requires DEV_AUTH_SECRET of at least 32 characters")

        if self.storage_backend == "local" and not self.is_local_like:
            raise ValueError(
                "STORAGE_BACKEND=local is only permitted when APP_ENV is local or test"
            )

        if self.app_env in ("staging", "production"):
            if self.auth_mode != "supabase":
                raise ValueError("AUTH_MODE must be 'supabase' outside local/test environments")
            if self.dev_auth_secret is not None:
                raise ValueError("DEV_AUTH_SECRET must not be set outside local/test environments")
            if not self.allowed_origins or "*" in self.allowed_origins:
                raise ValueError("ALLOWED_ORIGINS must be an explicit list outside local/test")
            if not self.resolved_supabase_issuer:
                raise ValueError(
                    "SUPABASE_URL or SUPABASE_ISSUER is required in staging/production"
                )
            if not self.platform_reviewer_subjects:
                raise ValueError(
                    "PLATFORM_REVIEWER_SUBJECTS is required outside local/test "
                    "so organisation verification can be reviewed."
                )
            if self.debug:
                raise ValueError("DEBUG must be false in staging/production")
            if self.database_url.startswith("sqlite"):
                raise ValueError("SQLite is not supported outside local/test")
            if not self.security_headers_enabled:
                raise ValueError("SECURITY_HEADERS_ENABLED must be true outside local/test")
            if self.rate_limit_per_minute < 30:
                raise ValueError("RATE_LIMIT_PER_MINUTE must be at least 30 outside local/test")

        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
