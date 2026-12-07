"""Tenant-scoped inventory queries with locking support."""

from __future__ import annotations

import uuid

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from app.models.catalog import MaterialCategory
from app.models.inventory import InventoryItem, Listing


class InventoryRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    # ------------------------------------------------------------------ reads
    def get(self, item_id: uuid.UUID) -> InventoryItem | None:
        return self.db.scalar(
            select(InventoryItem).where(
                InventoryItem.id == item_id, InventoryItem.deleted_at.is_(None)
            )
        )

    def get_own(self, item_id: uuid.UUID, organisation_id: uuid.UUID) -> InventoryItem | None:
        return self.db.scalar(
            select(InventoryItem).where(
                InventoryItem.id == item_id,
                InventoryItem.organisation_id == organisation_id,
                InventoryItem.deleted_at.is_(None),
            )
        )

    def get_for_update(
        self, item_id: uuid.UUID, organisation_id: uuid.UUID
    ) -> InventoryItem | None:
        return self.db.scalar(
            select(InventoryItem)
            .where(
                InventoryItem.id == item_id,
                InventoryItem.organisation_id == organisation_id,
                InventoryItem.deleted_at.is_(None),
            )
            .with_for_update()
        )

    def get_listing_for_update(self, listing_id: uuid.UUID) -> Listing | None:
        return self.db.scalar(
            select(Listing)
            .where(Listing.id == listing_id, Listing.deleted_at.is_(None))
            .with_for_update()
        )

    def _filtered_stmt(
        self,
        *,
        organisation_id: uuid.UUID,
        category_code: str | None = None,
        search: str | None = None,
        is_available: bool | None = None,
    ) -> Select:
        stmt = select(InventoryItem).where(
            InventoryItem.organisation_id == organisation_id,
            InventoryItem.deleted_at.is_(None),
        )
        if category_code:
            stmt = stmt.join(
                MaterialCategory, MaterialCategory.id == InventoryItem.category_id
            ).where(MaterialCategory.code == category_code)
        if search:
            pattern = f"%{search}%"
            stmt = stmt.where(
                or_(InventoryItem.title.ilike(pattern), InventoryItem.grade.ilike(pattern))
            )
        if is_available is not None:
            stmt = stmt.where(InventoryItem.is_available.is_(is_available))
        return stmt

    def list_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        category_code: str | None = None,
        search: str | None = None,
        is_available: bool | None = None,
        sort: list | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[InventoryItem]:
        stmt = self._filtered_stmt(
            organisation_id=organisation_id,
            category_code=category_code,
            search=search,
            is_available=is_available,
        )
        for expression in sort or [InventoryItem.updated_at.desc()]:
            stmt = stmt.order_by(expression)
        return list(self.db.scalars(stmt.limit(limit).offset(offset)))

    def count_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        category_code: str | None = None,
        search: str | None = None,
        is_available: bool | None = None,
    ) -> int:
        stmt = self._filtered_stmt(
            organisation_id=organisation_id,
            category_code=category_code,
            search=search,
            is_available=is_available,
        )
        return int(self.db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
