"""Identity, profile and tenancy schemas."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.models.enums import (
    MemberRole,
    MemberStatus,
    OrganisationRole,
    UserStatus,
    VerificationStatus,
)
from app.schemas.common import OrmModel


class UserRead(OrmModel):
    id: uuid.UUID
    auth_subject: str
    email: str
    full_name: str | None
    phone: str | None
    status: UserStatus
    last_seen_at: datetime | None
    created_at: datetime


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    status: UserStatus | None = Field(
        default=None,
        description="Self-service account status. 'suspended' deactivates access.",
    )


class OrganisationRead(OrmModel):
    id: uuid.UUID
    name: str
    slug: str
    industry: str | None
    org_role: OrganisationRole
    verification_status: VerificationStatus
    verified_at: datetime | None
    verification_reviewed_at: datetime | None
    address_line: str | None
    city: str | None
    state: str | None
    latitude: float | None
    longitude: float | None


class MembershipRead(OrmModel):
    id: uuid.UUID
    organisation_id: uuid.UUID
    role: MemberRole
    status: MemberStatus
    joined_at: datetime | None


class MeResponse(BaseModel):
    user: UserRead
    memberships: list[MembershipRead]
    organisations: list[OrganisationRead]


class OrganisationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    industry: str | None = Field(default=None, max_length=120)
    org_role: OrganisationRole = OrganisationRole.BOTH
    registration_number: str | None = Field(default=None, max_length=80)
    address_line: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=120)
    state: str | None = Field(default=None, max_length=120)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    material_category_codes: list[str] = Field(default_factory=list)

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "name": "Belagavi Precision Castings",
                    "industry": "Foundry & Metallurgy",
                    "org_role": "both",
                    "address_line": "Udyambag Industrial Area",
                    "city": "Belagavi",
                    "state": "Karnataka",
                    "latitude": 15.8497,
                    "longitude": 74.4977,
                    "material_category_codes": ["mineral_fines"],
                }
            ]
        }
    }


class OrganisationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    industry: str | None = Field(default=None, max_length=120)
    address_line: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=120)
    state: str | None = Field(default=None, max_length=120)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class VerificationUpdate(BaseModel):
    status: VerificationStatus
    reason: str = Field(min_length=3, max_length=1000)

    @model_validator(mode="after")
    def _no_pending_review(self) -> VerificationUpdate:
        if self.status == VerificationStatus.PENDING:
            raise ValueError("Review status must be 'verified' or 'rejected'.")
        return self


class MemberRead(OrmModel):
    id: uuid.UUID
    user_id: uuid.UUID
    role: MemberRole
    status: MemberStatus
    joined_at: datetime | None


class MemberRoleUpdate(BaseModel):
    role: MemberRole
    reason: str | None = Field(default=None, max_length=500)


class AuditEventRead(OrmModel):
    id: uuid.UUID
    organisation_id: uuid.UUID | None
    actor_user_id: uuid.UUID | None
    entity_type: str
    entity_id: uuid.UUID | None
    action: str
    from_state: str | None
    to_state: str | None
    reason: str | None
    created_at: datetime
