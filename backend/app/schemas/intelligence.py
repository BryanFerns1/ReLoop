"""Phase 08 schemas: alternatives, extraction, assistant and logistics."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import ExtractionStatus, ReviewStatus


# ------------------------------------------------------------- alternatives
class AlternativeSuggestion(BaseModel):
    name: str
    description: str | None = None
    source: str
    approved: bool = False
    confidence: float = Field(ge=0, le=1)
    known_properties: dict = Field(default_factory=dict)
    missing_information: list[str] = Field(default_factory=list)
    required_checks: list[str] = Field(default_factory=list)
    evidence_note: str | None = None
    disclaimer: str


class AlternativeCreate(BaseModel):
    category_code: str = Field(min_length=2, max_length=60)
    name: str = Field(min_length=2, max_length=160)
    description: str | None = None
    known_properties: dict = Field(default_factory=dict)
    required_checks: list[str] = Field(default_factory=list)
    evidence_note: str | None = Field(default=None, max_length=2000)
    approved: bool = False


class AlternativeReview(BaseModel):
    approved: bool | None = None
    suppressed: bool | None = None
    note: str | None = Field(default=None, max_length=1000)


class AlternativeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID | None
    category_id: uuid.UUID
    name: str
    description: str | None
    known_properties: dict
    required_checks: list
    evidence_note: str | None
    approved: bool
    suppressed: bool
    provenance: dict
    created_at: datetime


# --------------------------------------------------------------- extraction
class ExtractionRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID
    status: ExtractionStatus
    provider: str | None
    model_version: str | None
    fields: dict | None
    provenance: dict | None
    error: str | None
    started_at: datetime
    finished_at: datetime | None


class ExtractionReview(BaseModel):
    corrections: dict[str, Any] = Field(default_factory=dict)
    approve: bool = False
    notes: str | None = Field(default=None, max_length=2000)


class ExtractedField(BaseModel):
    value: Any = None
    confidence: float = Field(default=0, ge=0, le=1)
    page: int | None = None
    span: list[int] | None = None
    method: str | None = None


class DocumentExtractionRead(BaseModel):
    document_id: uuid.UUID
    extraction_status: ExtractionStatus
    review_status: ReviewStatus
    fields: dict = Field(default_factory=dict)
    provenance: dict = Field(default_factory=dict)
    review: dict = Field(default_factory=dict)
    runs: list[ExtractionRunRead] = Field(default_factory=list)


class ExtractionTextSubmission(BaseModel):
    text: str = Field(min_length=1, max_length=200_000)


# ---------------------------------------------------------------- assistant
class Evidence(BaseModel):
    source_type: str
    source_id: str | None = None
    label: str
    excerpt: str
    classification: str = "evidence_backed"


class AssistantAsk(BaseModel):
    message: str = Field(min_length=2, max_length=4000)
    conversation_id: uuid.UUID | None = None


class AssistantAnswer(BaseModel):
    conversation_id: uuid.UUID
    message_id: uuid.UUID
    answer: str
    evidence: list[Evidence] = Field(default_factory=list)
    evidence_quality: str
    warnings: list[str] = Field(default_factory=list)
    model: str | None = None
    degraded: bool = False


# ---------------------------------------------------------------- logistics
class RouteEstimateCreate(BaseModel):
    origin_lat: float = Field(ge=-90, le=90)
    origin_lon: float = Field(ge=-180, le=180)
    destination_lat: float = Field(ge=-90, le=90)
    destination_lon: float = Field(ge=-180, le=180)
    origin_label: str | None = Field(default=None, max_length=255)
    destination_label: str | None = Field(default=None, max_length=255)
    shipment_id: uuid.UUID | None = None


class RouteEstimateRead(BaseModel):
    id: uuid.UUID
    distance_km: float | None
    duration_minutes: float | None
    provider: str
    approximate: bool
    note: str | None
    origin_label: str | None
    destination_label: str | None
    created_at: datetime


class ConsolidationSuggestion(BaseModel):
    destination_label: str
    shipment_ids: list[uuid.UUID]
    reason: str
    disclaimer: str
