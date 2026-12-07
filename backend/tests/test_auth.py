"""Token verification tests against the dev verifier.

Supabase mode shares the same verification pipeline; these tests exercise the
signature, audience, issuer and expiry checks that both modes enforce.
"""

from __future__ import annotations

from tests.helpers import data, error_code


def test_valid_token_provisions_user(client, make_headers):
    response = client.get(
        "/api/v1/me", headers=make_headers(subject="user-1", email="u1@example.com")
    )
    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert body["meta"]["request_id"]
    me = data(response)
    assert me["user"]["auth_subject"] == "user-1"
    assert me["user"]["email"] == "u1@example.com"
    assert me["memberships"] == []


def test_repeated_requests_do_not_duplicate_users(client, make_headers, db):
    from sqlalchemy import select

    from app.models.identity import User

    headers = make_headers(subject="user-2", email="u2@example.com")
    assert client.get("/api/v1/me", headers=headers).status_code == 200
    assert client.get("/api/v1/me", headers=headers).status_code == 200
    users = list(db.scalars(select(User).where(User.auth_subject == "user-2")))
    assert len(users) == 1


def test_expired_token_is_rejected(client, make_headers):
    response = client.get("/api/v1/me", headers=make_headers(ttl_seconds=-60))
    assert response.status_code == 401
    assert error_code(response) == "token_expired"


def test_wrong_signature_is_rejected(client, make_headers):
    response = client.get(
        "/api/v1/me", headers=make_headers(secret="not-the-server-secret-but-long-enough")
    )
    assert response.status_code == 401
    assert error_code(response) == "invalid_token"


def test_wrong_audience_is_rejected(client, make_headers):
    response = client.get("/api/v1/me", headers=make_headers(audience="some-other-api"))
    assert response.status_code == 401
    assert error_code(response) == "invalid_token"


def test_wrong_issuer_is_rejected(client, make_headers):
    response = client.get("/api/v1/me", headers=make_headers(issuer="https://evil.example"))
    assert response.status_code == 401
    assert error_code(response) == "invalid_token"


def test_unverified_email_gets_placeholder_address(client, make_headers):
    response = client.get(
        "/api/v1/me",
        headers=make_headers(subject="user-3", email="attacker@corp.example", verified=False),
    )
    assert response.status_code == 200
    assert data(response)["user"]["email"] == "user-3@users.invalid"


def test_profile_can_be_updated(client, make_headers):
    headers = make_headers(subject="user-profile", email="profile@example.com")
    response = client.patch(
        "/api/v1/me", json={"full_name": "Asha Rao", "phone": "+91 90000 00000"}, headers=headers
    )
    assert response.status_code == 200
    assert data(response)["full_name"] == "Asha Rao"
