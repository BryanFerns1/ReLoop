"""User provisioning and organisation onboarding."""

from __future__ import annotations

import re
import unicodedata
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.security import TokenClaims
from app.models.audit import AuditEvent
from app.models.catalog import MaterialCategory
from app.models.enums import MemberRole, MemberStatus, VerificationStatus
from app.models.identity import Organisation, OrganisationMember, User
from app.models.inventory import OrganisationMaterialInterest
from app.schemas.identity import (
    MemberRoleUpdate,
    OrganisationCreate,
    OrganisationUpdate,
    UserUpdate,
    VerificationUpdate,
)
from app.services import audit
from app.services.authorisation import TenantContext


def _slugify(value: str) -> str:
    normalised = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", normalised.lower()).strip("-")
    return slug[:100] or "organisation"


def unique_slug(db: Session, name: str) -> str:
    base = _slugify(name)
    slug = base
    suffix = 2
    while db.scalar(select(Organisation.id).where(Organisation.slug == slug)) is not None:
        slug = f"{base}-{suffix}"
        suffix += 1
    return slug


def provision_user(db: Session, claims: TokenClaims) -> User:
    """Resolve the local user for a verified token, creating it on first sight.

    Unverified or missing emails are stored under a non-routable placeholder so a
    token can never claim another user's address.
    """
    user = db.scalar(select(User).where(User.auth_subject == claims.subject))
    if user is not None:
        return user

    email = claims.email if claims.email_verified and claims.email else None
    if email is None:
        email = f"{claims.subject}@users.invalid"
    else:
        email = email.lower()

    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise ConflictError(
            "A user with this email already exists.", code="email_already_registered"
        )

    user = User(
        auth_subject=claims.subject,
        email=email,
        full_name=claims.name,
        status="active",
    )
    db.add(user)
    db.flush()
    return user


def create_organisation(
    db: Session, user: User, payload: OrganisationCreate
) -> tuple[Organisation, OrganisationMember]:
    organisation = Organisation(
        name=payload.name.strip(),
        slug=unique_slug(db, payload.name),
        industry=payload.industry,
        org_role=payload.org_role,
        registration_number=payload.registration_number,
        verification_status=VerificationStatus.PENDING,
        address_line=payload.address_line,
        city=payload.city,
        state=payload.state,
        latitude=payload.latitude,
        longitude=payload.longitude,
        country="IN",
    )
    db.add(organisation)
    db.flush()

    member = OrganisationMember(
        organisation_id=organisation.id,
        user_id=user.id,
        role=MemberRole.OWNER,
        status=MemberStatus.ACTIVE,
    )
    db.add(member)

    if payload.material_category_codes:
        categories = list(
            db.scalars(
                select(MaterialCategory).where(
                    MaterialCategory.code.in_(payload.material_category_codes)
                )
            )
        )
        found = {c.code for c in categories}
        missing = sorted(set(payload.material_category_codes) - found)
        if missing:
            raise BadRequestError(
                "Unknown material category codes.", details={"unknown_categories": missing}
            )
        for category in categories:
            db.add(
                OrganisationMaterialInterest(
                    organisation_id=organisation.id,
                    material_category_id=category.id,
                )
            )

    db.flush()
    return organisation, member


def list_members(db: Session, organisation_id: uuid.UUID) -> list[OrganisationMember]:
    return list(
        db.scalars(
            select(OrganisationMember)
            .where(OrganisationMember.organisation_id == organisation_id)
            .order_by(OrganisationMember.created_at)
        )
    )


def _now() -> datetime:
    return datetime.now(UTC)


def update_profile(db: Session, user: User, payload: UserUpdate) -> User:
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(user, field, value)
    audit.record(
        db,
        action="user.profile_updated",
        entity_type="user",
        entity_id=user.id,
        actor_user_id=user.id,
        metadata={"fields": sorted(changes)},
    )
    db.flush()
    return user


def update_organisation(
    db: Session, ctx: TenantContext, payload: OrganisationUpdate
) -> Organisation:
    changes = payload.model_dump(exclude_unset=True)
    organisation = ctx.organisation
    for field, value in changes.items():
        setattr(organisation, field, value)
    audit.record_for_tenant(
        db,
        ctx,
        action="organisation.updated",
        entity_type="organisation",
        entity_id=organisation.id,
        metadata={"fields": sorted(changes)},
    )
    db.flush()
    return organisation


def change_member_role(
    db: Session,
    ctx: TenantContext,
    member_id: uuid.UUID,
    payload: MemberRoleUpdate,
) -> OrganisationMember:
    member = db.scalar(
        select(OrganisationMember).where(
            OrganisationMember.id == member_id,
            OrganisationMember.organisation_id == ctx.organisation_id,
        )
    )
    if member is None:
        raise NotFoundError("Member not found in this organisation.")
    if member.role == payload.role:
        return member
    if member.role == MemberRole.OWNER and payload.role != MemberRole.OWNER:
        other_owners = db.scalar(
            select(OrganisationMember.id).where(
                OrganisationMember.organisation_id == ctx.organisation_id,
                OrganisationMember.role == MemberRole.OWNER,
                OrganisationMember.status == MemberStatus.ACTIVE,
                OrganisationMember.id != member.id,
            )
        )
        if other_owners is None:
            raise ConflictError("An organisation must keep at least one owner.", code="LAST_OWNER")
    previous = member.role
    member.role = payload.role
    audit.record_for_tenant(
        db,
        ctx,
        action="member.role_changed",
        entity_type="organisation_member",
        entity_id=member.id,
        from_state=previous.value,
        to_state=payload.role.value,
        reason=payload.reason,
    )
    db.flush()
    return member


def review_verification(
    db: Session,
    organisation: Organisation,
    reviewer: User,
    payload: VerificationUpdate,
) -> Organisation:
    """Platform-reviewer action. Never a product role exposed in the UI."""
    previous = organisation.verification_status
    organisation.verification_status = payload.status
    organisation.verification_reviewed_by_user_id = reviewer.id
    organisation.verification_reviewed_at = _now()
    organisation.verified_at = _now() if payload.status == VerificationStatus.VERIFIED else None
    audit.record(
        db,
        action="organisation.verification_reviewed",
        entity_type="organisation",
        entity_id=organisation.id,
        actor_user_id=reviewer.id,
        actor_organisation_id=organisation.id,
        from_state=previous.value,
        to_state=payload.status.value,
        reason=payload.reason,
        metadata={"scope": "platform_review"},
    )
    db.flush()
    return organisation


def organisation_history(db: Session, ctx: TenantContext, *, limit: int = 100) -> list[AuditEvent]:
    return list(
        db.scalars(
            select(AuditEvent)
            .where(AuditEvent.organisation_id == ctx.organisation_id)
            .order_by(AuditEvent.created_at.desc())
            .limit(limit)
        )
    )


__all__ = [
    "change_member_role",
    "create_organisation",
    "list_members",
    "organisation_history",
    "provision_user",
    "review_verification",
    "unique_slug",
    "update_organisation",
    "update_profile",
]
