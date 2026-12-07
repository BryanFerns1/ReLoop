"""Canonical material taxonomy endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.identity import User
from app.schemas.catalog import CategoryRead, MaterialRead
from app.services.catalog import list_categories, list_materials

router = APIRouter(prefix="/catalog", tags=["catalog"])


@router.get("/categories", response_model=list[CategoryRead])
def read_categories(
    _: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[CategoryRead]:
    return [CategoryRead.model_validate(c) for c in list_categories(db)]


@router.get("/materials", response_model=list[MaterialRead])
def read_materials(
    category: str | None = Query(default=None, max_length=60),
    q: str | None = Query(default=None, max_length=120),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MaterialRead]:
    return [
        MaterialRead.model_validate(m) for m in list_materials(db, category_code=category, search=q)
    ]
