"""The local-only token endpoint used by the frontend staging gate."""

from __future__ import annotations

from tests.helpers import data, error_code


def test_dev_token_issues_a_working_token(client):
    response = client.post(
        "/api/v1/auth/dev-token",
        json={"email": "Gate.User@Reloop.local", "full_name": "Gate User"},
    )
    assert response.status_code == 201, response.text
    body = data(response)
    assert body["token_type"] == "bearer"
    assert body["auth_mode"] == "dev"
    assert body["subject"] == "dev:gate.user@reloop.local"

    me = client.get("/api/v1/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200, me.text
    me_body = data(me)
    assert me_body["user"]["email"] == "gate.user@reloop.local"
    assert me_body["user"]["full_name"] == "Gate User"


def test_dev_token_rejects_an_invalid_email(client):
    response = client.post("/api/v1/auth/dev-token", json={"email": "not-an-email"})
    assert response.status_code == 422
    assert error_code(response) == "VALIDATION_ERROR"


def test_dev_token_is_unavailable_in_supabase_mode(client, settings):
    previous = settings.auth_mode
    settings.auth_mode = "supabase"
    try:
        response = client.post("/api/v1/auth/dev-token", json={"email": "gate.user@reloop.local"})
    finally:
        settings.auth_mode = previous
    assert response.status_code == 403
    assert error_code(response) == "DEV_AUTH_DISABLED"
