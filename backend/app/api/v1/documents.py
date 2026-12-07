"""Private documents, extraction runs and mandatory human review."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_tenant
from app.core.config import Settings, get_settings
from app.core.pagination import (
    Page,
    PageParams,
    build_page,
    page_params,
)
from app.schemas.intelligence import (
    DocumentExtractionRead,
    ExtractionReview,
    ExtractionRunRead,
    ExtractionTextSubmission,
)
from app.schemas.misc import DocumentCreate, DocumentRead, DocumentUploadUrl
from app.services import documents as service
from app.services import extraction
from app.services.authorisation import TenantContext

router = APIRouter(prefix="/documents", tags=["documents"])


@router.get("", response_model=Page[DocumentRead])
def list_documents(
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    documents = service.list_documents(db, ctx)
    page_items = documents[params.offset : params.offset + params.limit]
    return build_page([DocumentRead.model_validate(d) for d in page_items], len(documents), params)


@router.post(
    "/upload-url",
    response_model=DocumentUploadUrl,
    status_code=status.HTTP_201_CREATED,
    summary="Register a document and receive a short-lived signed upload URL",
)
def create_upload_url(
    payload: DocumentCreate,
    request: Request,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentUploadUrl:
    storage = getattr(request.app.state, "storage", None)
    document, upload_url = service.register_document(
        db, ctx, payload, storage=storage, settings=settings
    )
    db.commit()
    return DocumentUploadUrl(
        document=DocumentRead.model_validate(document),
        upload_url=upload_url,
        expires_in_seconds=service.UPLOAD_URL_TTL_SECONDS,
        storage_key=document.storage_key,
    )


@router.put(
    "/{document_id}/content",
    response_model=DocumentRead,
    summary="Upload document bytes (local storage backend only)",
)
async def upload_document_content(
    document_id: uuid.UUID,
    request: Request,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentRead:
    storage = getattr(request.app.state, "storage", None)
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > settings.storage_max_bytes:
        from app.core.errors import BadRequestError

        raise BadRequestError(
            "The uploaded file is larger than the configured limit.",
            code="FILE_TOO_LARGE",
            context={"max_bytes": settings.storage_max_bytes},
        )
    body = await request.body()
    document = service.store_local(db, ctx, document_id, body, storage=storage, settings=settings)
    db.commit()
    return DocumentRead.model_validate(document)


@router.get(
    "/{document_id}/extraction",
    response_model=DocumentExtractionRead,
    summary="Extracted values, provenance and review state",
)
def read_extraction(
    document_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> DocumentExtractionRead:
    return DocumentExtractionRead.model_validate(extraction.read(db, ctx, document_id))


@router.get(
    "/{document_id}/extraction/runs",
    response_model=Page[ExtractionRunRead],
)
def list_extraction_runs(
    document_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    runs = extraction.runs(db, ctx, document_id)
    page_items = runs[params.offset : params.offset + params.limit]
    return build_page([ExtractionRunRead.model_validate(r) for r in page_items], len(runs), params)


@router.post(
    "/{document_id}/extraction/runs",
    response_model=ExtractionRunRead,
    status_code=status.HTTP_201_CREATED,
    summary="Start an extraction run",
)
def start_extraction_run(
    document_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ExtractionRunRead:
    run = extraction.start_run(db, ctx, document_id)
    db.commit()
    return ExtractionRunRead.model_validate(run)


@router.post(
    "/{document_id}/extraction/text",
    response_model=ExtractionRunRead,
    status_code=status.HTTP_201_CREATED,
    summary="Extract fields from submitted text (worker hand-off)",
)
def submit_extraction_text(
    document_id: uuid.UUID,
    payload: ExtractionTextSubmission,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ExtractionRunRead:
    run = extraction.submit_text(db, ctx, document_id, payload.text)
    db.commit()
    return ExtractionRunRead.model_validate(run)


@router.post(
    "/{document_id}/extraction/review",
    response_model=DocumentExtractionRead,
    summary="Approve or correct extracted values (owner/admin)",
)
def review_extraction(
    document_id: uuid.UUID,
    payload: ExtractionReview,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> DocumentExtractionRead:
    extraction.review(
        db,
        ctx,
        document_id,
        corrections=payload.corrections,
        approve=payload.approve,
        notes=payload.notes,
    )
    db.commit()
    return DocumentExtractionRead.model_validate(extraction.read(db, ctx, document_id))
