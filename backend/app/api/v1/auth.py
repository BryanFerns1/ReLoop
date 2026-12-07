"""Development-only authentication helper.

Production authentication is delegated to Supabase Auth: the browser obtains a
Supabase access token and this API only ever verifies it. Local and staging
environments need a way to exercise the real UI without a Supabase project, so
when ``AUTH_MODE=dev`` the API can mint the same kind of short-lived HS256 token
that ``scripts/mint_dev_token.py`` produces.

The endpoint is never mounted by configuration outside local/test, never
accepts a password, and always derives the user subject from the email so the
same synthetic account is reused across requests.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError, UnprocessableError

router = APIRouter(prefix="/auth", tags=["auth"])

DEV_TOKEN_TTL_SECONDS = 60 * 60 * 8
DEV_ISSUER = "reloop-dev"
DEV_AUDIENCE = "reloop-api"

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class DevTokenRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    full_name: str | None = Field(default=None, max_length=200)


class DevTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    expires_at: datetime
    auth_mode: str = "dev"
    subject: str


@router.post(
    "/dev-token",
    response_model=DevTokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Mint a local-development access token (AUTH_MODE=dev only)",
)
def issue_dev_token(
    payload: DevTokenRequest,
    settings: Settings = Depends(get_settings),
) -> DevTokenResponse:
    if settings.auth_mode != "dev":
        raise ForbiddenError(
            "Development tokens are not available in this environment.",
            code="DEV_AUTH_DISABLED",
        )
    email = payload.email.strip().lower()
    if not _EMAIL.match(email):
        raise UnprocessableError(
            "A valid email address is required.",
            code="VALIDATION_ERROR",
            details=[{"field": "email", "reason": "must be a valid email address"}],
        )

    assert settings.dev_auth_secret is not None  # enforced by Settings validation
    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=DEV_TOKEN_TTL_SECONDS)
    subject = f"dev:{email}"
    token = jwt.encode(
        {
            "sub": subject,
            "aud": DEV_AUDIENCE,
            "iss": DEV_ISSUER,
            "role": "authenticated",
            "email": email,
            "email_verified": True,
            "full_name": payload.full_name,
            "iat": now,
            "exp": expires_at,
        },
        settings.dev_auth_secret.get_secret_value(),
        algorithm="HS256",
    )
    return DevTokenResponse(
        access_token=token,
        expires_in=DEV_TOKEN_TTL_SECONDS,
        expires_at=expires_at,
        subject=subject,
    )
