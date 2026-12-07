"""Private document registration and signed upload URLs."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import NotFoundError, ServiceUnavailableError
from app.integrations.storage import StorageClient
from app.models.documents import MaterialDocument
from app.models.enums import ExtractionStatus, ReviewStatus
from app.schemas.misc import DocumentCreate
from app.services import audit
from app.services.authorisation import TenantContext

UPLOAD_URL_TTL_SECONDS = 900


def _safe_name(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "-", name).strip(".-")
    return cleaned[:120] or "document"


def register_document(
    db: Session,
    ctx: TenantContext,
    payload: DocumentCreate,
    *,
    storage: StorageClient | None,
    settings: Settings,
) -> tuple[MaterialDocument, str]:
    if settings.storage_backend == "local" and storage is None:  # pragma: no cover - app factory
        raise ServiceUnavailableError(
            "Private document storage is not configured for this environment.",
            code="storage_not_configured",
        )
    if storage is None and settings.storage_backend != "local":
        raise ServiceUnavailableError(
            "Private document storage is not configured for this environment.",
            code="storage_not_configured",
        )

    document_id = uuid.uuid4()
    key = f"{ctx.organisation_id}/{document_id}/{_safe_name(payload.file_name)}"
    document = MaterialDocument(
        id=document_id,
        organisation_id=ctx.organisation_id,
        inventory_item_id=payload.inventory_item_id,
        material_id=payload.material_id,
        uploaded_by_user_id=ctx.user.id,
        storage_bucket=settings.storage_bucket,
        storage_key=key,
        document_type=payload.document_type,
        file_name=payload.file_name,
        content_type=payload.content_type,
        size_bytes=payload.size_bytes,
        checksum_sha256=payload.checksum_sha256,
        extraction_status=ExtractionStatus.PENDING,
        review_status=ReviewStatus.PENDING,
    )
    db.add(document)
    db.flush()

    upload_url = storage.create_signed_upload_url(
        settings.storage_bucket, key, expires_in=UPLOAD_URL_TTL_SECONDS
    )
    if settings.storage_backend == "local":
        upload_url = f"{settings.api_v1_prefix}/documents/{document_id}/content"
    return document, upload_url


def list_documents(db: Session, ctx: TenantContext) -> list[MaterialDocument]:
    return list(
        db.scalars(
            select(MaterialDocument)
            .where(
                MaterialDocument.organisation_id == ctx.organisation_id,
                MaterialDocument.deleted_at.is_(None),
            )
            .order_by(MaterialDocument.created_at.desc())
        )
    )


def store_local(
    db: Session,
    ctx: TenantContext,
    document_id: uuid.UUID,
    data: bytes,
    *,
    storage: object,
    settings: Settings,
) -> MaterialDocument:
    """Persist bytes for the local backend only.

    Supabase uploads go straight from the browser to the signed URL, so this
    endpoint refuses to proxy them.
    """
    from app.core.errors import BadRequestError

    if settings.storage_backend != "local":
        raise BadRequestError(
            "This environment uploads documents directly to storage.",
            code="storage_direct_upload_required",
        )
    if len(data) == 0:
        raise BadRequestError(
            "The uploaded file is empty.",
            code="EMPTY_FILE",
            details=[{"field": "file", "reason": "is empty"}],
        )
    if len(data) > settings.storage_max_bytes:
        raise BadRequestError(
            "The uploaded file is larger than the configured limit.",
            code="FILE_TOO_LARGE",
            context={"max_bytes": settings.storage_max_bytes},
        )
    document = db.scalar(
        select(MaterialDocument).where(
            MaterialDocument.id == document_id,
            MaterialDocument.organisation_id == ctx.organisation_id,
            MaterialDocument.deleted_at.is_(None),
        )
    )
    if document is None:
        raise NotFoundError("Document not found.")
    put = getattr(storage, "put_object", None)
    if put is None:  # pragma: no cover - local backend always implements it
        raise ServiceUnavailableError(
            "Document storage is unavailable.", code="storage_unavailable"
        )
    put(document.storage_bucket, document.storage_key, data, document.content_type)
    document.size_bytes = len(data)
    db.flush()
    audit.record_for_tenant(
        db,
        ctx,
        action="document.uploaded",
        entity_type="material_document",
        entity_id=document.id,
        metadata={"size_bytes": len(data), "content_type": document.content_type},
    )
    return document


def retention_expiry(days: int = 90) -> datetime:
    return datetime.now(UTC) + timedelta(days=days)
