"""Permission-filtered AI assistant endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_tenant
from app.core.pagination import Page, PageParams, build_page, page_params
from app.schemas.intelligence import AssistantAnswer, AssistantAsk
from app.schemas.misc import (
    ConversationCreate,
    ConversationRead,
    MessageCreate,
    MessageRead,
)
from app.services import assistant as service
from app.services import rag
from app.services.authorisation import TenantContext

router = APIRouter(prefix="/assistant", tags=["assistant"])


@router.get("/conversations", response_model=Page[ConversationRead])
def list_conversations(
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    conversations = service.list_conversations(db, ctx)
    page_items = conversations[params.offset : params.offset + params.limit]
    return build_page(
        [ConversationRead.model_validate(c) for c in page_items],
        len(conversations),
        params,
    )


@router.post(
    "/conversations",
    response_model=ConversationRead,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation(
    payload: ConversationCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ConversationRead:
    conversation = service.create_conversation(db, ctx, payload.title)
    db.commit()
    return ConversationRead.model_validate(conversation)


@router.get("/conversations/{conversation_id}", response_model=ConversationRead)
def read_conversation(
    conversation_id: uuid.UUID,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> ConversationRead:
    return ConversationRead.model_validate(service.get_conversation(db, ctx, conversation_id))


@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=Page[MessageRead],
)
def list_messages(
    conversation_id: uuid.UUID,
    params: PageParams = Depends(page_params),
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> Page:
    messages = service.list_messages(db, ctx, conversation_id)
    page_items = messages[params.offset : params.offset + params.limit]
    return build_page([MessageRead.model_validate(m) for m in page_items], len(messages), params)


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageRead,
    status_code=status.HTTP_201_CREATED,
    summary="Append a user message without generating a reply",
)
def append_message(
    conversation_id: uuid.UUID,
    payload: MessageCreate,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> MessageRead:
    message = service.append_user_message(db, ctx, conversation_id, payload.content)
    db.commit()
    return MessageRead.model_validate(message)


@router.post(
    "/ask",
    response_model=AssistantAnswer,
    summary="Ask the assistant; answers cite org-scoped evidence",
)
async def ask(
    payload: AssistantAsk,
    ctx: TenantContext = Depends(get_tenant),
    db: Session = Depends(get_db),
) -> AssistantAnswer:
    result = await rag.answer(
        db,
        ctx,
        question=payload.message,
        conversation_id=payload.conversation_id,
    )
    db.commit()
    return AssistantAnswer.model_validate(result)
