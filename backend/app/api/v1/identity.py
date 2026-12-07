"""Identity, onboarding, profile and organisation membership endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user,
    get_db,
    get_platform_reviewer,
    get_tenant,
    require_roles,
)
from app.core.errors import NotFoundError
from app.core.pagination import Page, PageParams, build_page, page_params
from app.models.enums import MemberRole
from app.models.identity import Organisation, User
from app.schemas.identity import (
    AuditEventRead,
    MemberRead,
    MemberRoleUpdate,
    MembershipRead,
    MeResponse,
    OrganisationCreate,
    OrganisationRead,
    OrganisationUpdate,
    UserRead,
    UserUpdate,
    VerificationUpdate,
)
from app.services import identity as service
from app.services.authorisation import (
    TenantContext,
    list_memberships,
    list_organisations,
    resolve_tenant,
)

router = APIRouter(tags=["identity"])


def _assert_path_org(ctx: TenantContext, organisation_id: uuid.UUID) -> None:
    """A path id must match the resolved (header/default) tenant exactly."""
    if ctx.organisation_id != organisation_id:
        raise NotFoundError("Organisation not found or not accessible.")


@router.get("/me", response_model=MeResponse, summary="Current user and memberships")
def read_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> MeResponse:
    organisations = list_organisations(db, user)
    return MeResponse(
        user=UserRead.model_validate(user),
        memberships=[MembershipRead.model_validate(m) for m in list_memberships(db, user)],
        organisations=[OrganisationRead.model_validate(o) for o in organisations],
    )


@router.patch("/me", response_model=UserRead, summary="Update the current user's profile")
def update_me(
    payload: UserUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    updated = service.update_profile(db, user, payload)
    db.commit()
    return UserRead.model_validate(updated)


@router.get("/me/organisations", response_model=list[OrganisationRead])
def read_my_organisations(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[OrganisationRead]:
    return [OrganisationRead.model_validate(o) for o in list_organisations(db, user)]


@router.post(
    "/organisations",
    response_model=OrganisationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create an organisation (onboarding)",
)
def create_my_organisation(
    payload: OrganisationCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganisationRead:
    organisation, _member = service.create_organisation(db, user, payload)
    db.commit()
    return OrganisationRead.model_validate(organisation)


@router.get("/organisations/{organisation_id}", response_model=OrganisationRead)
def read_organisation(
    organisation_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganisationRead:
    ctx = resolve_tenant(db, user, organisation_id)
    return OrganisationRead.model_validate(ctx.organisation)


@router.patch("/organisations/{organisation_id}", response_model=OrganisationRead)
def update_organisation(
    organisation_id: uuid.UUID,
    payload: OrganisationUpdate,
    ctx: TenantContext = Depends(require_roles(MemberRole.OWNER, MemberRole.ADMIN)),
    db: Session = Depends(get_db),
) -> OrganisationRead:
    _assert_path_org(ctx, organisation_id)
    organisation = service.update_organisation(db, ctx, payload)
    db.commit()
    return OrganisationRead.model_validate(organisation)


@router.get(
    "/organisations/{organisation_id}/members",
    response_model=Page[MemberRead],
)
def read_members(
    organisation_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    _assert_path_org(ctx, organisation_id)
    members = service.list_members(db, ctx.organisation_id)
    page_items = members[params.offset : params.offset + params.limit]
    return build_page([MemberRead.model_validate(m) for m in page_items], len(members), params)


@router.patch(
    "/organisations/{organisation_id}/members/{member_id}",
    response_model=MemberRead,
    summary="Change a member role (owner only)",
)
def update_member_role(
    organisation_id: uuid.UUID,
    member_id: uuid.UUID,
    payload: MemberRoleUpdate,
    ctx: TenantContext = Depends(require_roles(MemberRole.OWNER)),
    db: Session = Depends(get_db),
) -> MemberRead:
    _assert_path_org(ctx, organisation_id)
    member = service.change_member_role(db, ctx, member_id, payload)
    db.commit()
    return MemberRead.model_validate(member)


@router.get(
    "/organisations/{organisation_id}/audit-events",
    response_model=Page[AuditEventRead],
    summary="Organisation audit history",
)
def read_audit_events(
    organisation_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(require_roles(MemberRole.OWNER, MemberRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Page:
    _assert_path_org(ctx, organisation_id)
    events = service.organisation_history(db, ctx, limit=500)
    page_items = events[params.offset : params.offset + params.limit]
    return build_page([AuditEventRead.model_validate(e) for e in page_items], len(events), params)


@router.post(
    "/organisations/{organisation_id}/verification-review",
    response_model=OrganisationRead,
    summary="Platform reviewer decision on organisation verification",
)
def review_organisation_verification(
    organisation_id: uuid.UUID,
    payload: VerificationUpdate,
    reviewer: User = Depends(get_platform_reviewer),
    db: Session = Depends(get_db),
) -> OrganisationRead:
    organisation = db.get(Organisation, organisation_id)
    if organisation is None or organisation.deleted_at is not None:
        raise NotFoundError("Organisation not found.")
    updated = service.review_verification(db, organisation, reviewer, payload)
    db.commit()
    return OrganisationRead.model_validate(updated)
