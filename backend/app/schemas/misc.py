"""Documents, impact and assistant schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import (
    ConversationStatus,
    DocumentType,
    ExtractionStatus,
    MessageRole,
    ReviewStatus,
    UnitCode,
)


class DocumentCreate(BaseModel):
    file_name: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=3, max_length=120)
    size_bytes: int = Field(ge=0, le=50 * 1024 * 1024, description="Maximum 50 MiB")
    document_type: DocumentType = DocumentType.OTHER
    inventory_item_id: uuid.UUID | None = None
    material_id: uuid.UUID | None = None
    checksum_sha256: str | None = Field(default=None, min_length=64, max_length=64)


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID
    inventory_item_id: uuid.UUID | None
    material_id: uuid.UUID | None
    document_type: DocumentType
    file_name: str
    content_type: str
    size_bytes: int
    extraction_status: ExtractionStatus
    review_status: ReviewStatus
    created_at: datetime


class DocumentUploadUrl(BaseModel):
    document: DocumentRead
    upload_url: str
    expires_in_seconds: int
    storage_key: str


class ImpactSummary(BaseModel):
    """Impact totals with the methodology needed to interpret them.

    ``co2e_available`` is false and ``co2e_avoided_kg`` is null whenever no
    sourced emission factor covers the organisation's materials.
    """

    organisation_id: uuid.UUID
    diverted_quantity_by_unit: dict[str, Decimal]
    co2e_avoided_kg: Decimal | None = None
    co2e_available: bool = False
    completed_exchanges: int
    verified_listings: int
    methodology_version: str | None
    methodology: dict = Field(default_factory=dict)
    measured: dict = Field(default_factory=dict)
    estimates: dict = Field(default_factory=dict)
    quality: dict = Field(default_factory=dict)


class ImpactRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID | None
    exchange_id: uuid.UUID | None
    methodology_version: str
    diverted_quantity: Decimal
    unit_code: UnitCode
    co2e_avoided_kg: Decimal | None
    confidence: Decimal
    inputs: dict = Field(default_factory=dict)
    outputs: dict = Field(default_factory=dict)
    assumptions: dict = Field(default_factory=dict)
    computed_at: datetime


class ConversationCreate(BaseModel):
    title: str = Field(default="New conversation", min_length=1, max_length=200)


class ConversationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID
    title: str
    status: ConversationStatus
    retention_expires_at: datetime | None
    created_at: datetime


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=8000)


class MessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: MessageRole
    content: str
    references: list | None = Field(default=None, validation_alias="references_json")
    created_at: datetime
