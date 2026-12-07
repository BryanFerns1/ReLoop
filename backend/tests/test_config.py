"""Configuration validation tests."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings

ENV_EXAMPLE = Path(__file__).resolve().parents[1] / ".env.example"


def test_local_dev_mode_is_accepted():
    settings = Settings(
        app_env="local",
        auth_mode="dev",
        dev_auth_secret="a" * 40,
        database_url="sqlite+pysqlite://",
    )
    assert settings.is_local_like
    assert settings.resolved_jwks_url is None


def test_dev_mode_requires_long_secret():
    with pytest.raises(ValidationError):
        Settings(app_env="local", auth_mode="dev", dev_auth_secret="short")


def test_dev_mode_rejected_in_production():
    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            auth_mode="dev",
            dev_auth_secret="a" * 40,
            database_url="postgresql+psycopg://u:p@localhost/db",
            allowed_origins=["https://reloop.example"],
        )


def test_supabase_mode_requires_verification_material():
    with pytest.raises(ValidationError):
        Settings(app_env="local", auth_mode="supabase", supabase_url=None, supabase_jwt_secret=None)


def test_production_requires_explicit_reviewers():
    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            auth_mode="supabase",
            supabase_url="https://project.supabase.co",
            database_url="postgresql+psycopg://u:p@localhost/db",
            allowed_origins=["https://reloop.example"],
        )


def test_production_rejects_wildcard_origins_and_sqlite():
    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            auth_mode="supabase",
            supabase_url="https://project.supabase.co",
            database_url="postgresql+psycopg://u:p@localhost/db",
            allowed_origins=["*"],
            platform_reviewer_subjects=["reviewer-1"],
        )

    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            auth_mode="supabase",
            supabase_url="https://project.supabase.co",
            database_url="sqlite+pysqlite://",
            allowed_origins=["https://reloop.example"],
            platform_reviewer_subjects=["reviewer-1"],
        )


def test_supabase_urls_are_derived():
    settings = Settings(
        app_env="local",
        auth_mode="supabase",
        supabase_url="https://project.supabase.co/",
        database_url="postgresql+psycopg://u:p@localhost/db",
    )
    assert settings.resolved_jwks_url == (
        "https://project.supabase.co/auth/v1/.well-known/jwks.json"
    )
    assert settings.resolved_supabase_issuer == "https://project.supabase.co/auth/v1"


def test_env_example_documents_critical_variables():
    text = ENV_EXAMPLE.read_text(encoding="utf-8")
    documented = set(re.findall(r"^([A-Z][A-Z0-9_]*)=", text, flags=re.MULTILINE))
    required = {
        "APP_ENV",
        "DATABASE_URL",
        "AUTH_MODE",
        "SUPABASE_URL",
        "SUPABASE_JWT_SECRET",
        "SUPABASE_SERVICE_ROLE_KEY",
        "DEV_AUTH_SECRET",
        "ALLOWED_ORIGINS",
        "STORAGE_BACKEND",
        "STORAGE_BUCKET",
        "LOG_LEVEL",
        "PLATFORM_REVIEWER_SUBJECTS",
        "AI_PROVIDER",
        "AI_API_KEY",
        "AI_DAILY_TOKEN_BUDGET",
        "ROUTING_PROVIDER",
        "IMPACT_EMISSION_FACTORS",
    }
    assert required <= documented
    assert "change-me" in text  # placeholders only, never real credentials
