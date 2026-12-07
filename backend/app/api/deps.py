"""FastAPI dependencies for authentication, sessions and tenancy."""

from __future__ import annotations

import uuid
from collections.abc import Iterator

from fastapi import Depends, Header, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.db import build_session_factory
from app.core.errors import ForbiddenError, UnauthorisedError
from app.core.security import TokenClaims, TokenVerifier, build_token_verifier
from app.models.enums import MemberRole
from app.models.identity import User
from app.services.authorisation import TenantContext, resolve_tenant
from app.services.authorisation import require_roles as _require_roles
from app.services.identity import provision_user

bearer_scheme = HTTPBearer(auto_error=False, description="Supabase access token")

SettingsDep = Depends(get_settings)


def get_db(request: Request) -> Iterator[Session]:
    factory = getattr(request.app.state, "session_factory", None)
    if factory is None:  # pragma: no cover - app factory always sets this
        factory = build_session_factory(request.app.state.engine)
    session: Session = factory()
    try:
        yield session
    finally:
        session.close()


_VERIFIER_CACHE: dict[tuple, TokenVerifier] = {}


def _settings_key(settings: Settings) -> tuple:
    """Settings is unhashable; cache on the fields that build the verifier."""
    return (
        settings.auth_mode,
        settings.supabase_url,
        settings.resolved_jwks_url,
        settings.resolved_supabase_issuer,
        settings.supabase_audience,
        settings.auth_leeway_seconds,
        settings.supabase_jwt_secret.get_secret_value() if settings.supabase_jwt_secret else None,
        settings.dev_auth_secret.get_secret_value() if settings.dev_auth_secret else None,
    )


def _verifier_for(settings: Settings) -> TokenVerifier:
    key = _settings_key(settings)
    verifier = _VERIFIER_CACHE.get(key)
    if verifier is None:
        verifier = build_token_verifier(settings)
        _VERIFIER_CACHE[key] = verifier
    return verifier


def get_token_verifier(settings: Settings = Depends(get_settings)) -> TokenVerifier:
    return _verifier_for(settings)


def get_token_claims(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    verifier: TokenVerifier = Depends(get_token_verifier),
) -> TokenClaims:
    if credentials is None or not credentials.credentials:
        raise UnauthorisedError("A bearer token is required.", code="missing_token")
    return verifier.verify(credentials.credentials)


def get_current_user(
    claims: TokenClaims = Depends(get_token_claims),
    db: Session = Depends(get_db),
) -> User:
    user = provision_user(db, claims)
    if user in db.new:
        db.commit()
    return user


def get_tenant(
    active_organisation_id: uuid.UUID | None = Header(
        default=None,
        alias="X-Organisation-Id",
        description="Active organisation. Defaults to the user's first membership.",
    ),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TenantContext:
    return resolve_tenant(db, user, active_organisation_id)


def get_platform_reviewer(
    claims: TokenClaims = Depends(get_token_claims),
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> User:
    """Operations-only capability for organisation verification review.

    This is deliberately not a product role: the frontend exposes no platform
    administration surface. Reviewers are configured by token subject.
    """
    if not settings.platform_reviewer_subjects or (
        claims.subject not in settings.platform_reviewer_subjects
    ):
        raise ForbiddenError(
            "This action requires a platform reviewer account.",
            code="PLATFORM_REVIEWER_REQUIRED",
        )
    return user


def require_roles(*roles: MemberRole):
    def dependency(ctx: TenantContext = Depends(get_tenant)) -> TenantContext:
        return _require_roles(ctx, *roles)

    return dependency


__all__ = [
    "SettingsDep",
    "bearer_scheme",
    "get_current_user",
    "get_db",
    "get_platform_reviewer",
    "get_settings",
    "get_tenant",
    "get_token_claims",
    "get_token_verifier",
    "require_roles",
]
