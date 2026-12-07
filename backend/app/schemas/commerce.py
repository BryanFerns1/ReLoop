"""Requirement, match, inquiry, exchange, shipment and traceability schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator

from app.models.enums import (
    ExchangeStatus,
    InquiryStatus,
    MatchStatus,
    RequirementStatus,
    ShipmentStatus,
    UnitCode,
)
from app.schemas.identity import AuditEventRead

Quantity = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=4)]


# ------------------------------------------------------------- requirements
class RequirementCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    category_code: str = Field(min_length=2, max_length=60)
    material_id: uuid.UUID | None = None
    target_industry: str | None = Field(default=None, max_length=160)
    application: str | None = Field(default=None, max_length=2000)
    quantity_min: Quantity
    quantity_max: Annotated[Decimal | None, Field(gt=0, max_digits=18, decimal_places=4)] = None
    unit_code: UnitCode
    max_distance_km: int | None = Field(default=None, ge=0, le=5000)
    required_properties: dict[str, str | float | int | bool | None] = Field(default_factory=dict)
    acceptable_alternatives: list[str] = Field(default_factory=list)
    location_text: str | None = Field(default=None, max_length=255)
    needed_by: date | None = None

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "title": "Precast silica sand requirement",
                    "category_code": "mineral_fines",
                    "target_industry": "Precast Concrete & Paver Manufacturing",
                    "application": "Paver base layer",
                    "quantity_min": "10.0000",
                    "quantity_max": "40.0000",
                    "unit_code": "mt",
                    "max_distance_km": 25,
                    "required_properties": {"SiO2": ">= 92%"},
                    "acceptable_alternatives": ["quarry dust", "recycled glass fines"],
                    "location_text": "Kakati Industrial Zone, Belagavi",
                }
            ]
        }
    }


class RequirementUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    category_code: str | None = Field(default=None, min_length=2, max_length=60)
    material_id: uuid.UUID | None = None
    target_industry: str | None = Field(default=None, max_length=160)
    application: str | None = Field(default=None, max_length=2000)
    quantity_min: Annotated[Decimal | None, Field(gt=0, max_digits=18, decimal_places=4)] = None
    quantity_max: Annotated[Decimal | None, Field(gt=0, max_digits=18, decimal_places=4)] = None
    unit_code: UnitCode | None = None
    max_distance_km: int | None = Field(default=None, ge=0, le=5000)
    required_properties: dict[str, str | float | int | bool | None] | None = None
    acceptable_alternatives: list[str] | None = None
    location_text: str | None = Field(default=None, max_length=255)
    needed_by: date | None = None


class RequirementStatusUpdate(BaseModel):
    status: RequirementStatus
    reason: str | None = Field(default=None, max_length=500)


class RequirementRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID
    material_id: uuid.UUID | None
    category_id: uuid.UUID
    title: str
    target_industry: str | None
    application: str | None
    quantity_min: Decimal
    quantity_max: Decimal | None
    unit_code: UnitCode
    max_distance_km: int | None
    required_properties: dict
    acceptable_alternatives: list
    location_text: str | None
    needed_by: date | None
    status: RequirementStatus
    created_at: datetime
    updated_at: datetime


class MatchRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    requirement_id: uuid.UUID
    listing_id: uuid.UUID
    score: Decimal
    explanation: str | None
    property_comparison: list | None
    missing_evidence: list | None
    factors: list | None = None
    classification: str = "requires_review"
    inputs: dict | None = None
    input_hash: str | None = None
    rule_version: str
    model_version: str | None
    status: MatchStatus
    generated_at: datetime


class MatchStatusUpdate(BaseModel):
    status: MatchStatus
    reason: str | None = Field(default=None, max_length=500)


class MatchDetail(MatchRead):
    listing_title: str | None = None
    requirement_title: str | None = None


# ---------------------------------------------------------------- inquiries
class InquiryCreate(BaseModel):
    listing_id: uuid.UUID | None = None
    match_id: uuid.UUID | None = None
    requested_quantity: Quantity
    unit_code: UnitCode | None = None
    message: str = Field(min_length=8, max_length=4000)

    @model_validator(mode="after")
    def _exactly_one_target(self) -> InquiryCreate:
        if (self.listing_id is None) == (self.match_id is None):
            raise ValueError("Provide exactly one of listing_id or match_id.")
        return self

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "listing_id": "3f0c9f0a-4a2f-4b6e-9f2a-0d1b2c3d4e5f",
                    "requested_quantity": "15.0000",
                    "unit_code": "mt",
                    "message": "Trial batch for paver production.",
                }
            ]
        }
    }


class ListingInquiryCreate(BaseModel):
    """Inquiry submitted against the listing in the request path."""

    requested_quantity: Quantity
    unit_code: UnitCode | None = None
    message: str = Field(min_length=8, max_length=4000)


class InquiryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    listing_id: uuid.UUID
    match_id: uuid.UUID | None
    buyer_organisation_id: uuid.UUID
    supplier_organisation_id: uuid.UUID
    requested_quantity: Decimal
    unit_code: UnitCode
    message: str
    status: InquiryStatus
    created_at: datetime
    responded_at: datetime | None


class InquiryDetail(InquiryRead):
    listing_title: str | None = None
    buyer_organisation_name: str | None = None
    supplier_organisation_name: str | None = None
    history: list[AuditEventRead] = Field(default_factory=list)


class InquiryStatusUpdate(BaseModel):
    status: InquiryStatus
    reason: str | None = Field(default=None, max_length=1000)


# ---------------------------------------------------------------- exchanges
class ShipmentCreate(BaseModel):
    carrier_name: str = Field(min_length=2, max_length=160)
    carrier_reference: str | None = Field(default=None, max_length=120)
    origin_text: str = Field(min_length=2, max_length=255)
    destination_text: str = Field(min_length=2, max_length=255)
    dispatch_at: datetime | None = None
    eta_at: datetime | None = None

    @model_validator(mode="after")
    def _dates_ordered(self) -> ShipmentCreate:
        if self.dispatch_at and self.eta_at and self.eta_at < self.dispatch_at:
            raise ValueError("eta_at must be after dispatch_at.")
        return self


class ExchangeCreate(BaseModel):
    listing_id: uuid.UUID
    inquiry_id: uuid.UUID | None = None
    quantity: Quantity
    unit_code: UnitCode | None = None
    receiver_organisation_id: uuid.UUID
    terms: dict | None = None
    shipment: ShipmentCreate | None = None

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "listing_id": "3f0c9f0a-4a2f-4b6e-9f2a-0d1b2c3d4e5f",
                    "inquiry_id": "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d",
                    "quantity": "18.0000",
                    "receiver_organisation_id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
                    "shipment": {
                        "carrier_name": "Regional Flatbed Fleet",
                        "origin_text": "Udyambag, Belagavi",
                        "destination_text": "Kakati, Belagavi",
                    },
                }
            ]
        }
    }


class ExchangeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    listing_id: uuid.UUID | None
    inquiry_id: uuid.UUID | None
    supplier_organisation_id: uuid.UUID
    receiver_organisation_id: uuid.UUID
    quantity: Decimal
    unit_code: UnitCode
    status: ExchangeStatus
    terms: dict | None
    requested_at: datetime
    accepted_at: datetime | None
    confirmed_at: datetime | None
    rejected_at: datetime | None
    cancelled_at: datetime | None
    completed_at: datetime | None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def frontend_status(self) -> str:
        """The three labels the current frontend renders."""
        mapping = {
            ExchangeStatus.REQUESTED: "Initiated",
            ExchangeStatus.ACCEPTED: "Initiated",
            ExchangeStatus.CONFIRMED: "Active",
            ExchangeStatus.IN_TRANSIT: "Active",
            ExchangeStatus.DELIVERED: "Active",
            ExchangeStatus.COMPLETED: "Completed",
            ExchangeStatus.REJECTED: "Rejected",
            ExchangeStatus.CANCELLED: "Cancelled",
        }
        return mapping[self.status]


class ExchangeTransition(BaseModel):
    to_status: ExchangeStatus
    reason: str | None = Field(default=None, max_length=1000)


class ExchangeDetail(ExchangeRead):
    listing_title: str | None = None
    supplier_organisation_name: str | None = None
    receiver_organisation_name: str | None = None
    shipments: list[ShipmentRead] = Field(default_factory=list)
    history: list[AuditEventRead] = Field(default_factory=list)
    allowed_transitions: list[str] = Field(default_factory=list)


class ShipmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    exchange_id: uuid.UUID
    carrier_name: str
    carrier_reference: str | None
    origin_text: str
    destination_text: str
    dispatch_at: datetime | None
    eta_at: datetime | None
    delivered_at: datetime | None
    status: ShipmentStatus
    evidence_document_id: uuid.UUID | None
    evidence: dict | None
    created_at: datetime


class ShipmentUpdate(BaseModel):
    carrier_name: str | None = Field(default=None, min_length=2, max_length=160)
    carrier_reference: str | None = Field(default=None, max_length=120)
    origin_text: str | None = Field(default=None, min_length=2, max_length=255)
    destination_text: str | None = Field(default=None, min_length=2, max_length=255)
    dispatch_at: datetime | None = None
    eta_at: datetime | None = None
    evidence_document_id: uuid.UUID | None = None
    evidence: dict | None = None


class ShipmentTransition(BaseModel):
    to_status: ShipmentStatus
    reason: str | None = Field(default=None, max_length=1000)


class TraceabilityEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    exchange_id: uuid.UUID | None
    shipment_id: uuid.UUID | None
    organisation_id: uuid.UUID | None
    actor_user_id: uuid.UUID | None
    corrects_event_id: uuid.UUID | None
    event_type: str
    title: str
    detail: str | None
    reason: str | None
    payload: dict | None
    occurred_at: datetime
    created_at: datetime


class TraceabilityCorrection(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)
    detail: str | None = Field(default=None, max_length=2000)
