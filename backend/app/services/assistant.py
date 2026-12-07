"""Conversation persistence for the assistant.

Stores conversations and messages with retention. Model calls and retrieval
live in ``app/services/rag.py``; this module never invokes a provider.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.models.assistant import AiConversation, AiMessage
from app.models.enums import MessageRole
from app.services.authorisation import TenantContext
from app.services.documents import retention_expiry


def list_conversations(db: Session, ctx: TenantContext) -> list[AiConversation]:
    return list(
        db.scalars(
            select(AiConversation)
            .where(
                AiConversation.organisation_id == ctx.organisation_id,
                AiConversation.user_id == ctx.user.id,
                AiConversation.deleted_at.is_(None),
            )
            .order_by(AiConversation.updated_at.desc())
        )
    )


def create_conversation(db: Session, ctx: TenantContext, title: str) -> AiConversation:
    conversation = AiConversation(
        organisation_id=ctx.organisation_id,
        user_id=ctx.user.id,
        title=title.strip()[:200],
        retention_expires_at=retention_expiry(90),
    )
    db.add(conversation)
    db.flush()
    return conversation


def get_conversation(db: Session, ctx: TenantContext, conversation_id: uuid.UUID) -> AiConversation:
    conversation = db.scalar(
        select(AiConversation).where(
            AiConversation.id == conversation_id,
            AiConversation.organisation_id == ctx.organisation_id,
            AiConversation.user_id == ctx.user.id,
            AiConversation.deleted_at.is_(None),
        )
    )
    if conversation is None:
        raise NotFoundError("Conversation not found.")
    return conversation


def list_messages(db: Session, ctx: TenantContext, conversation_id: uuid.UUID) -> list[AiMessage]:
    get_conversation(db, ctx, conversation_id)
    return list(
        db.scalars(
            select(AiMessage)
            .where(AiMessage.conversation_id == conversation_id)
            .order_by(AiMessage.created_at)
        )
    )


def append_user_message(
    db: Session, ctx: TenantContext, conversation_id: uuid.UUID, content: str
) -> AiMessage:
    get_conversation(db, ctx, conversation_id)
    message = AiMessage(
        conversation_id=conversation_id,
        role=MessageRole.USER,
        content=content.strip(),
    )
    db.add(message)
    db.flush()
    return message
