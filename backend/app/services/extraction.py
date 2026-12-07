"""Document extraction with provenance and mandatory human review.

Extraction is asynchronous-friendly and failure-safe: a failed or partial run
never replaces or deletes the original document. Extracted values stay pending
until an authorised reviewer approves or corrects them.
"""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ForbiddenError, NotFoundError, UnprocessableError
from app.models.documents import MaterialDocument
from app.models.enums import ExtractionStatus, MemberRole, ReviewStatus
from app.models.intelligence import DocumentExtractionRun
from app.schemas.intelligence import ExtractionRunRead
from app.services import audit
from app.services.authorisation import TenantContext

SUPPORTED_CONTENT_TYPES = {
    "text/plain": "text",
    "application/pdf": "pdf",
    "image/png": "image",
    "image/jpeg": "image",
}

FIELD_PATTERNS: dict[str, re.Pattern] = {
    "material_name": re.compile(
        r"(?:material|sample)\s*(?:name)?\s*[:\-]\s*([A-Za-z0-9 ,./%()\-]{3,120})", re.I
    ),
    "sample_id": re.compile(
        r"(?:sample|lot)\s*(?:id|no\.?)\s*[:\-]\s*([A-Za-z0-9\-/]{2,60})", re.I
    ),
    "test_date": re.compile(
        r"(?:test|report|sampled?)\s*date\s*[:\-]\s*([0-9]{1,2}[/\-][0-9]{1,2}[/\-][0-9]{2,4})",
        re.I,
    ),
    "laboratory": re.compile(r"lab(?:oratory)?\s*[:\-]\s*([A-Za-z0-9 ,.&\-]{3,120})", re.I),
    "report_reference": re.compile(
        r"(?:report|reference)\s*(?:no\.?|ref\.?)?\s*[:\-]\s*([A-Za-z0-9\-/]{2,60})", re.I
    ),
    "test_method": re.compile(
        r"(?:test\s*method|method|standard)\s*[:\-]\s*([A-Za-z0-9 ./\-]{2,80})", re.I
    ),
}
UNIT_PATTERN = re.compile(r"\b(kg|mt|t|l|m3|pcs|%)\b", re.I)
PROPERTY_PATTERN = re.compile(
    r"([A-Za-z][A-Za-z0-9 _\-]{1,30})\s*[:=]\s*([<>~]?=?\s*[0-9]+(?:[.,][0-9]+)?\s*%?)"
)


def _now() -> datetime:
    return datetime.now(UTC)


def _assert_reviewer(ctx: TenantContext) -> None:
    if not ctx.has_role(MemberRole.OWNER, MemberRole.ADMIN):
        raise ForbiddenError(
            "Only organisation owners or admins can review extracted values.",
            code="REVIEW_FORBIDDEN",
        )


def _document(db: Session, ctx: TenantContext, document_id: uuid.UUID) -> MaterialDocument:
    document = db.scalar(
        select(MaterialDocument).where(
            MaterialDocument.id == document_id,
            MaterialDocument.organisation_id == ctx.organisation_id,
            MaterialDocument.deleted_at.is_(None),
        )
    )
    if document is None:
        raise NotFoundError("Document not found.")
    return document


def start_run(db: Session, ctx: TenantContext, document_id: uuid.UUID) -> DocumentExtractionRun:
    document = _document(db, ctx, document_id)
    run = DocumentExtractionRun(
        document_id=document.id,
        organisation_id=ctx.organisation_id,
        status=ExtractionStatus.PENDING,
        provider="reloop_text_extractor",
        model_version="extract-v1",
        started_at=_now(),
    )
    db.add(run)
    db.flush()

    if document.content_type not in SUPPORTED_CONTENT_TYPES:
        run.status = ExtractionStatus.FAILED
        run.error = f"unsupported_format: {document.content_type}"
        run.finished_at = _now()
        document.extraction_status = ExtractionStatus.FAILED
    else:
        document.extraction_status = ExtractionStatus.PENDING
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="extraction.started",
        entity_type="material_document",
        entity_id=document.id,
        to_state=run.status.value,
        metadata={"run_id": str(run.id)},
    )
    return run


def parse_text(text: str) -> tuple[dict[str, dict], dict[str, dict]]:
    """Deterministic field extraction with page/offset provenance.

    Confidence reflects the extractor, not the truth of the document: every
    value still requires human review.
    """
    fields: dict[str, dict] = {}
    provenance: dict[str, dict] = {}
    for name, pattern in FIELD_PATTERNS.items():
        match = pattern.search(text)
        if match:
            fields[name] = {
                "value": match.group(1).strip(),
                "confidence": 0.62,
                "unit": None,
            }
            provenance[name] = {
                "page": 1,
                "span": [match.start(1), match.end(1)],
                "method": "regex_v1",
                "extracted_at": _now().isoformat(),
            }

    properties: dict[str, str] = {}
    for match in PROPERTY_PATTERN.finditer(text):
        key = match.group(1).strip()
        if key.lower() in {"sample", "lot", "report", "test"}:
            continue
        properties[key] = match.group(2).strip()
    if properties:
        fields["properties"] = {
            "value": properties,
            "confidence": 0.55,
            "unit": None,
        }
        provenance["properties"] = {"page": 1, "method": "regex_v1"}

    units = sorted({u.lower() for u in UNIT_PATTERN.findall(text)})
    if units:
        fields["units"] = {"value": units, "confidence": 0.5, "unit": None}
        provenance["units"] = {"page": 1, "method": "regex_v1"}

    unmatched = [
        key
        for key in ("material_name", "sample_id", "test_date", "laboratory", "report_reference")
        if key not in fields
    ]
    if unmatched:
        provenance["_missing"] = {"fields": unmatched, "method": "regex_v1"}
    return fields, provenance


def submit_text(
    db: Session, ctx: TenantContext, document_id: uuid.UUID, text: str
) -> DocumentExtractionRun:
    """Run extraction for a trusted text submission (or a worker hand-off)."""
    document = _document(db, ctx, document_id)
    run = DocumentExtractionRun(
        document_id=document.id,
        organisation_id=ctx.organisation_id,
        status=ExtractionStatus.PENDING,
        provider="reloop_text_extractor",
        model_version="extract-v1",
        started_at=_now(),
    )
    db.add(run)
    db.flush()
    try:
        fields, provenance = parse_text(text)
    except Exception as exc:  # noqa: BLE001 - failure must be recorded, not raised
        run.status = ExtractionStatus.FAILED
        run.error = f"extraction_error: {type(exc).__name__}"
        run.finished_at = _now()
        document.extraction_status = ExtractionStatus.FAILED
        db.flush()
        return run

    run.status = ExtractionStatus.EXTRACTED if fields else ExtractionStatus.FAILED
    run.fields = fields
    run.provenance = provenance
    run.error = None if fields else "no_fields_extracted"
    run.finished_at = _now()
    document.extraction_status = run.status
    # Values stay pending review; the document is not mutated until then.
    document.extracted_data = {
        "fields": fields,
        "provenance": provenance,
        "run_id": str(run.id),
        "status": "pending_review",
    }
    document.review_status = ReviewStatus.PENDING
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="extraction.completed",
        entity_type="material_document",
        entity_id=document.id,
        to_state=run.status.value,
        metadata={"run_id": str(run.id), "field_count": len(fields)},
    )
    return run


def review(
    db: Session,
    ctx: TenantContext,
    document_id: uuid.UUID,
    *,
    corrections: dict[str, Any],
    approve: bool,
    notes: str | None,
) -> MaterialDocument:
    _assert_reviewer(ctx)
    document = _document(db, ctx, document_id)
    if document.extracted_data is None:
        raise UnprocessableError(
            "There is no extraction to review for this document.",
            code="NO_EXTRACTION",
        )

    latest = db.scalar(
        select(DocumentExtractionRun)
        .where(DocumentExtractionRun.document_id == document.id)
        .order_by(DocumentExtractionRun.started_at.desc())
        .limit(1)
    )
    current = dict(document.extracted_data.get("fields") or {})
    for key, value in corrections.items():
        if isinstance(value, dict) and "value" in value:
            current[key] = value
        else:
            previous = current.get(key, {})
            current[key] = {
                **(previous if isinstance(previous, dict) else {}),
                "value": value,
                "confidence": 1.0,
                "method": "human_correction",
            }

    review_meta = {
        "reviewer_user_id": str(ctx.user.id),
        "reviewed_at": _now().isoformat(),
        "notes": notes,
        "approved": approve,
        "corrected_fields": sorted(corrections),
        "method": "human_review",
    }
    document.extracted_data = {
        **(document.extracted_data or {}),
        "fields": current,
        "review": review_meta,
        "status": "approved" if approve else "rejected",
    }
    document.review_status = ReviewStatus.CONFIRMED if approve else ReviewStatus.REJECTED
    document.reviewed_by_user_id = ctx.user.id
    document.reviewed_at = _now()
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="extraction.reviewed",
        entity_type="material_document",
        entity_id=document.id,
        from_state="pending",
        to_state=document.review_status.value,
        reason=notes,
        metadata={"run_id": str(latest.id) if latest else None},
    )
    return document


def runs(db: Session, ctx: TenantContext, document_id: uuid.UUID) -> list[DocumentExtractionRun]:
    _document(db, ctx, document_id)
    return list(
        db.scalars(
            select(DocumentExtractionRun)
            .where(DocumentExtractionRun.document_id == document_id)
            .order_by(DocumentExtractionRun.started_at.desc())
        )
    )


def read(db: Session, ctx: TenantContext, document_id: uuid.UUID) -> dict:
    document = _document(db, ctx, document_id)
    payload = document.extracted_data or {}
    return {
        "document_id": document.id,
        "extraction_status": document.extraction_status,
        "review_status": document.review_status,
        "fields": payload.get("fields") or {},
        "provenance": payload.get("provenance") or {},
        "review": payload.get("review") or {},
        "runs": [ExtractionRunRead.model_validate(run) for run in runs(db, ctx, document_id)],
    }
