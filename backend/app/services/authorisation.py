"""Tenant resolution and role checks.

Every organisation-scoped endpoint resolves a :class:`TenantContext` from the
verified token's user plus the ``X-Organisation-Id`` header (or the user's first
active membership). Membership is re-read from the database on every request,
so a removed member loses access immediately even with a valid token.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ForbiddenError, NotFoundError
from app.models.enums import MemberRole, MemberStatus
from app.models.identity import Organisation, OrganisationMember, User

ADMIN_ROLES = (MemberRole.OWNER, MemberRole.ADMIN)


@dataclass(frozen=True)
class TenantContext:
    user: User
    organisation: Organisation
    membership: OrganisationMember

    @property
    def organisation_id(self) -> uuid.UUID:
        return self.organisation.id

    @property
    def role(self) -> MemberRole:
        return self.membership.role

    def has_role(self, *roles: MemberRole) -> bool:
        return self.membership.role in roles


def list_memberships(db: Session, user: User) -> list[OrganisationMember]:
    return list(
        db.scalars(
            select(OrganisationMember)
            .where(
                OrganisationMember.user_id == user.id,
                OrganisationMember.status == MemberStatus.ACTIVE,
            )
            .order_by(OrganisationMember.created_at)
        )
    )


def list_organisations(db: Session, user: User) -> list[Organisation]:
    return list(
        db.scalars(
            select(Organisation)
            .join(OrganisationMember, OrganisationMember.organisation_id == Organisation.id)
            .where(
                OrganisationMember.user_id == user.id,
                OrganisationMember.status == MemberStatus.ACTIVE,
                Organisation.deleted_at.is_(None),
            )
            .order_by(Organisation.name)
        )
    )


def resolve_tenant(
    db: Session, user: User, organisation_id: uuid.UUID | None = None
) -> TenantContext:
    if organisation_id is None:
        memberships = list_memberships(db, user)
        if not memberships:
            raise ForbiddenError(
                "You are not an active member of any organisation.",
                code="no_organisation",
            )
        membership = memberships[0]
    else:
        membership = db.scalar(
            select(OrganisationMember).where(
                OrganisationMember.user_id == user.id,
                OrganisationMember.organisation_id == organisation_id,
                OrganisationMember.status == MemberStatus.ACTIVE,
            )
        )
        if membership is None:
            # Do not reveal whether the organisation exists.
            raise NotFoundError("Organisation not found or not accessible.")

    organisation = db.scalar(
        select(Organisation).where(
            Organisation.id == membership.organisation_id,
            Organisation.deleted_at.is_(None),
        )
    )
    if organisation is None:
        raise NotFoundError("Organisation not found or not accessible.")

    return TenantContext(user=user, organisation=organisation, membership=membership)


def require_roles(ctx: TenantContext, *roles: MemberRole) -> TenantContext:
    if not ctx.has_role(*roles):
        raise ForbiddenError(
            "Your organisation role does not permit this action.",
            details={"required_roles": [r.value for r in roles]},
        )
    return ctx


def membership_for_user(
    db: Session, user_id: uuid.UUID, organisation_id: uuid.UUID
) -> OrganisationMember | None:
    return db.scalar(
        select(OrganisationMember).where(
            OrganisationMember.user_id == user_id,
            OrganisationMember.organisation_id == organisation_id,
            OrganisationMember.status == MemberStatus.ACTIVE,
        )
    )
