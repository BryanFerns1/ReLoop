"""Token verification.

The API never trusts a client for identity or tenant scope. Tokens are verified
locally (signature, issuer, audience, expiry) before a user row is resolved, and
organisation access is re-checked against the database on every request.

Two modes are supported:

* ``supabase`` - verify Supabase Auth JWTs. Either an asymmetric JWKS
  (RS256/ES256) or the project's legacy HS256 shared secret. Only public keys or
  the shared secret are used; the service-role key is never involved.
* ``dev`` - local/test only HS256 tokens signed with ``DEV_AUTH_SECRET``.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Protocol

import jwt
from jwt import PyJWKClient
from jwt.exceptions import (
    ExpiredSignatureError,
    InvalidAudienceError,
    InvalidIssuerError,
    InvalidTokenError,
    PyJWKClientError,
)

from app.core.config import Settings
from app.core.errors import UnauthorisedError


@dataclass(frozen=True)
class TokenClaims:
    subject: str
    email: str | None = None
    email_verified: bool = False
    name: str | None = None
    role: str | None = None
    raw: dict[str, Any] = field(default_factory=dict, repr=False)

    @property
    def organisation_ids(self) -> list[str]:
        """Optional hint from app_metadata. Never used for authorisation."""
        meta = self.raw.get("app_metadata") or {}
        ids = meta.get("organisation_ids") or []
        return [str(i) for i in ids if isinstance(i, str)]


class TokenVerifier(Protocol):
    def verify(self, token: str) -> TokenClaims: ...


def _claims_from_payload(payload: dict[str, Any]) -> TokenClaims:
    subject = payload.get("sub")
    if not subject or not isinstance(subject, str):
        raise UnauthorisedError("Token is missing a subject.", code="invalid_token")
    email = payload.get("email")
    return TokenClaims(
        subject=subject,
        email=email if isinstance(email, str) else None,
        email_verified=bool(payload.get("email_verified", False)),
        name=payload.get("full_name") or payload.get("name"),
        role=payload.get("role") if isinstance(payload.get("role"), str) else None,
        raw=payload,
    )


class SupabaseTokenVerifier:
    def __init__(
        self,
        *,
        secret: str | None,
        jwks_url: str | None,
        issuer: str | None,
        audience: str,
        leeway: int = 30,
    ) -> None:
        self._secret = secret
        self._issuer = issuer
        self._audience = audience
        self._leeway = leeway
        self._jwks_client = PyJWKClient(jwks_url, cache_keys=True) if jwks_url else None
        self._algorithms = ["HS256"] if secret else ["RS256", "ES256"]

    def verify(self, token: str) -> TokenClaims:
        try:
            if self._secret:
                key: Any = self._secret
            elif self._jwks_client is not None:
                key = self._jwks_client.get_signing_key_from_jwt(token).key
            else:  # pragma: no cover - guarded by config validation
                raise UnauthorisedError("No token verification key is configured.")

            payload = jwt.decode(
                token,
                key,
                algorithms=self._algorithms,
                audience=self._audience,
                issuer=self._issuer,
                leeway=self._leeway,
                options={"require": ["exp", "sub", "aud"]},
            )
        except ExpiredSignatureError as exc:
            raise UnauthorisedError("Token has expired.", code="token_expired") from exc
        except InvalidAudienceError as exc:
            raise UnauthorisedError(
                "Token audience is not accepted.", code="invalid_token"
            ) from exc
        except InvalidIssuerError as exc:
            raise UnauthorisedError("Token issuer is not accepted.", code="invalid_token") from exc
        except PyJWKClientError as exc:
            raise UnauthorisedError(
                "Token signing keys could not be resolved.", code="invalid_token"
            ) from exc
        except InvalidTokenError as exc:
            raise UnauthorisedError("Token is invalid.", code="invalid_token") from exc

        return _claims_from_payload(payload)


class DevTokenVerifier:
    """Local-only verifier. Tokens are minted by scripts/mint_dev_token.py."""

    issuer = "reloop-dev"

    def __init__(self, secret: str, audience: str = "reloop-api") -> None:
        self._secret = secret
        self._audience = audience

    def verify(self, token: str) -> TokenClaims:
        try:
            payload = jwt.decode(
                token,
                self._secret,
                algorithms=["HS256"],
                audience=self._audience,
                issuer=self.issuer,
                options={"require": ["exp", "sub", "aud", "iss"]},
            )
        except ExpiredSignatureError as exc:
            raise UnauthorisedError("Token has expired.", code="token_expired") from exc
        except InvalidTokenError as exc:
            raise UnauthorisedError("Token is invalid.", code="invalid_token") from exc
        return _claims_from_payload(payload)


def build_token_verifier(settings: Settings) -> TokenVerifier:
    if settings.auth_mode == "supabase":
        return SupabaseTokenVerifier(
            secret=(
                settings.supabase_jwt_secret.get_secret_value()
                if settings.supabase_jwt_secret
                else None
            ),
            jwks_url=settings.resolved_jwks_url,
            issuer=settings.resolved_supabase_issuer,
            audience=settings.supabase_audience,
            leeway=settings.auth_leeway_seconds,
        )
    if settings.auth_mode == "dev":
        assert settings.dev_auth_secret is not None  # validated in Settings
        return DevTokenVerifier(settings.dev_auth_secret.get_secret_value())
    raise UnauthorisedError("Authentication is disabled for this deployment.", code="auth_disabled")


@lru_cache
def _cached_verifier(settings: Settings) -> TokenVerifier:
    return build_token_verifier(settings)
