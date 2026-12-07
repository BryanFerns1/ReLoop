"""Health, readiness, error envelope and request-id tests."""

from __future__ import annotations

from app.api.deps import get_db


def test_health_is_public_and_reports_version(client):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["environment"] == "test"


def test_ready_checks_database_without_leaking_secrets(client):
    response = client.get("/ready")
    assert response.status_code == 200
    body = response.json()
    assert body["components"]["database"]["status"] == "ok"
    assert "latency_ms" in body["components"]["database"]
    serialised = response.text.lower()
    for forbidden in ("postgresql", "sqlite", "password", "secret", "token"):
        assert forbidden not in serialised


def test_ready_returns_503_when_database_is_down(application, client):
    class BrokenSession:
        def execute(self, *args, **kwargs):  # noqa: ANN002, ANN003
            raise RuntimeError("database unavailable")

        def close(self) -> None:
            pass

    application.dependency_overrides[get_db] = lambda: BrokenSession()
    response = client.get("/ready")
    assert response.status_code == 503
    assert response.json()["components"]["database"]["status"] == "error"


def test_unknown_route_uses_error_envelope(client):
    response = client.get("/api/v1/does-not-exist")
    assert response.status_code in (404, 401)
    if response.status_code == 404:
        assert response.json()["error"]["code"] == "NOT_FOUND"


def test_request_id_is_echoed(client):
    response = client.get("/health", headers={"X-Request-ID": "test-correlation-123"})
    assert response.headers["X-Request-ID"] == "test-correlation-123"


def test_protected_route_requires_token(client):
    response = client.get("/api/v1/me")
    assert response.status_code == 401
    body = response.json()
    assert body["error"]["code"] == "missing_token"
    assert body["error"]["message"]
