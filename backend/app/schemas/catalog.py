"""Catalog schemas."""

from __future__ import annotations

import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import UnitCode


class CategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    parent_id: uuid.UUID | None
    sort_order: int
    is_active: bool


class MaterialCreate(BaseModel):
    category_id: uuid.UUID
    name: str = Field(min_length=2, max_length=160)
    grade: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    standard_unit: UnitCode


class MaterialRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    category_id: uuid.UUID
    name: str
    grade: str | None
    description: str | None
    standard_unit: UnitCode
    is_active: bool
