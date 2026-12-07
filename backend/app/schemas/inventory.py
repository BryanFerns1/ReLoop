"""Inventory and listing schemas.

Quantities are Decimal and serialise as strings in JSON, which keeps exact
precision across the wire.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import ListingStatus, ListingVisibility, UnitCode

Quantity = Annotated[
    Decimal, Field(gt=0, max_digits=18, decimal_places=4, description="Exact decimal quantity")
]


class InventoryItemCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    category_code: str = Field(min_length=2, max_length=60)
    material_id: uuid.UUID | None = None
    grade: str | None = Field(default=None, max_length=120)
    description: str | None = None
    quantity: Quantity
    unit_code: UnitCode
    location_text: str = Field(min_length=2, max_length=255)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    available_from: date | None = None
    available_until: date | None = None
    properties: dict[str, str | float | int | bool | None] = Field(default_factory=dict)

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "title": "Foundry Silica Sand (Reclaimed)",
                    "category_code": "mineral_fines",
                    "quantity": "42.0000",
                    "unit_code": "mt",
                    "grade": "Grade A - <2% moisture",
                    "location_text": "Udyambag Industrial Area, Belagavi",
                    "properties": {"SiO2": "96.4%", "moisture": "1.8%"},
                }
            ]
        }
    }


class InventoryItemUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    category_code: str | None = Field(default=None, min_length=2, max_length=60)
    material_id: uuid.UUID | None = None
    grade: str | None = Field(default=None, max_length=120)
    description: str | None = None
    quantity: Annotated[Decimal | None, Field(gt=0, max_digits=18, decimal_places=4)] = None
    unit_code: UnitCode | None = None
    location_text: str | None = Field(default=None, min_length=2, max_length=255)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    available_from: date | None = None
    available_until: date | None = None
    is_available: bool | None = None
    properties: dict[str, str | float | int | bool | None] | None = None


class InventoryItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID
    material_id: uuid.UUID | None
    category_id: uuid.UUID
    title: str
    grade: str | None
    description: str | None
    quantity: Decimal
    unit_code: UnitCode
    quantity_reserved: Decimal
    location_text: str
    latitude: Decimal | None
    longitude: Decimal | None
    available_from: date | None
    available_until: date | None
    is_available: bool
    properties: dict
    created_at: datetime
    updated_at: datetime


class ListingCreate(BaseModel):
    inventory_item_id: uuid.UUID
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = None
    visibility: ListingVisibility = ListingVisibility.NETWORK
    terms: dict | None = None

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "inventory_item_id": "3f0c9f0a-4a2f-4b6e-9f2a-0d1b2c3d4e5f",
                    "visibility": "network",
                }
            ]
        }
    }


class ListingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID
    inventory_item_id: uuid.UUID
    material_id: uuid.UUID | None
    category_id: uuid.UUID
    title: str
    description: str | None
    status: ListingStatus
    visibility: ListingVisibility
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ListingDetail(ListingRead):
    quantity: Decimal | None = None
    quantity_available: Decimal | None = None
    unit_code: UnitCode | None = None
    location_text: str | None = None
    grade: str | None = None
    properties: dict | None = None
