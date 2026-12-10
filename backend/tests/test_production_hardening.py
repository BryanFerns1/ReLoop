"""Production transport hardening.

Covers the headers every response must carry, HSTS gating and the fixed-window
request limiter that protects the unauthenticated surface.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app

BASE = {
    "app_env": "test",
    "auth_mode": "dev",
    "dev_auth_secret": "test-dev-secret-that-is-at-least-32-chars-long",
    "database_url": "sqlite+pysqlite://",
    "log_json": False,
    "allowed_origins": ["http://localhost:5173"],
}

PROBE = "/api/v1/catalog/categories"  # protected, cheap, never exempt


def test_security_headers_are_present_on_api_responses(client):
    response = client.get(PROBE)
    assert response.status_code == 401
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert response.headers["Cache-Control"] == "no-store"
    assert "Strict-Transport-Security" not in response.headers


def test_hsts_is_not_emitted_outside_production():
    settings = Settings(**{**BASE, "app_env": "test"})
    with TestClient(create_app(settings)) as app_client:
        response = app_client.get("/health")
    assert "Strict-Transport-Security" not in response.headers


def test_rate_limiter_returns_enveloped_429_with_retry_after():
    settings = Settings(**{**BASE, "rate_limit_per_minute": 2})
    with TestClient(create_app(settings)) as limited:
        first = limited.get(PROBE)
        second = limited.get(PROBE)
        third = limited.get(PROBE)

    assert first.status_code != 429
    assert second.status_code != 429
    assert third.status_code == 429
    body = third.json()
    assert body["success"] is False
    assert body["error"]["code"] == "RATE_LIMITED"
    assert body["error"]["request_id"]
    assert 1 <= int(third.headers["Retry-After"]) <= 60


def test_health_probes_are_exempt_from_the_limiter():
    settings = Settings(**{**BASE, "rate_limit_per_minute": 1})
    with TestClient(create_app(settings)) as limited:
        for _ in range(5):
            assert limited.get("/health").status_code == 200
            assert limited.get("/ready").status_code == 200


def test_forwarded_client_address_is_used_only_when_trusted():
    settings = Settings(**{**BASE, "rate_limit_per_minute": 1, "trust_proxy_headers": True})
    with TestClient(create_app(settings)) as limited:
        headers = {"X-Forwarded-For": "203.0.113.9"}
        assert limited.get(PROBE, headers=headers).status_code == 401
        assert limited.get(PROBE, headers=headers).status_code == 429
        # A different client address has its own budget.
        other = {"X-Forwarded-For": "203.0.113.10"}
        assert limited.get(PROBE, headers=other).status_code == 401


def test_production_requires_rate_limiting():
    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            auth_mode="supabase",
            supabase_url="https://project.supabase.co",
            database_url="postgresql+psycopg://u:p@localhost/db",
            allowed_origins=["https://reloop.example"],
            platform_reviewer_subjects=["reviewer-1"],
        )


def test_production_accepts_hardened_settings():
    settings = Settings(
        app_env="production",
        auth_mode="supabase",
        supabase_url="https://project.supabase.co",
        database_url="postgresql+psycopg://u:p@localhost/db",
        allowed_origins=["https://reloop.example"],
        platform_reviewer_subjects=["reviewer-1"],
        rate_limit_per_minute=240,
        dev_auth_secret=None,
        storage_backend="disabled",
    )
    assert settings.security_headers_enabled
    assert settings.is_production
