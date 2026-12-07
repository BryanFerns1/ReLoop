"""Listing data access with tenant-aware visibility rules."""

from __future__ import annotations

import uuid

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.orm import Session

from app.models.catalog import MaterialCategory
from app.models.enums import ListingStatus, ListingVisibility
from app.models.inventory import Listing

# Statuses a different organisation may discover.
DISCOVERABLE_STATUSES = (ListingStatus.ACTIVE, ListingStatus.MATCHED)
# Statuses the owning organisation sees in the marketplace feed (drafts and
# archives stay in inventory only).
OWN_FEED_STATUSES = (
    ListingStatus.ACTIVE,
    ListingStatus.MATCHED,
    ListingStatus.PENDING_VERIFICATION,
)

SORTABLE = {
    "updated_at": Listing.updated_at,
    "created_at": Listing.created_at,
    "published_at": Listing.published_at,
    "title": Listing.title,
}


class ListingRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get(self, listing_id: uuid.UUID) -> Listing | None:
        return self.db.scalar(
            select(Listing).where(Listing.id == listing_id, Listing.deleted_at.is_(None))
        )

    def _filtered_stmt(
        self,
        *,
        organisation_id: uuid.UUID,
        status: ListingStatus | None = None,
        category_code: str | None = None,
        search: str | None = None,
        own_only: bool = False,
    ) -> Select:
        stmt = select(Listing).where(Listing.deleted_at.is_(None))

        if own_only:
            stmt = stmt.where(Listing.organisation_id == organisation_id)
            if status is not None:
                stmt = stmt.where(Listing.status == status)
        elif status is not None:
            stmt = stmt.where(Listing.status == status)
            if status in DISCOVERABLE_STATUSES:
                stmt = stmt.where(
                    or_(
                        Listing.organisation_id == organisation_id,
                        and_(
                            Listing.organisation_id != organisation_id,
                            Listing.visibility != ListingVisibility.PRIVATE,
                        ),
                    )
                )
            else:
                # Non-public states can only ever be requested by their owner.
                stmt = stmt.where(Listing.organisation_id == organisation_id)
        else:
            stmt = stmt.where(
                or_(
                    and_(
                        Listing.organisation_id == organisation_id,
                        Listing.status.in_(OWN_FEED_STATUSES),
                    ),
                    and_(
                        Listing.organisation_id != organisation_id,
                        Listing.visibility != ListingVisibility.PRIVATE,
                        Listing.status.in_(DISCOVERABLE_STATUSES),
                    ),
                )
            )

        if category_code:
            stmt = stmt.join(MaterialCategory, MaterialCategory.id == Listing.category_id).where(
                MaterialCategory.code == category_code
            )
        if search:
            pattern = f"%{search}%"
            stmt = stmt.where(or_(Listing.title.ilike(pattern), Listing.description.ilike(pattern)))
        return stmt

    def list_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        status: ListingStatus | None = None,
        category_code: str | None = None,
        search: str | None = None,
        own_only: bool = False,
        sort: list | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[Listing]:
        stmt = self._filtered_stmt(
            organisation_id=organisation_id,
            status=status,
            category_code=category_code,
            search=search,
            own_only=own_only,
        )
        for expression in sort or [Listing.updated_at.desc()]:
            stmt = stmt.order_by(expression)
        return list(self.db.scalars(stmt.limit(min(limit, 100)).offset(offset)))

    def count_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        status: ListingStatus | None = None,
        category_code: str | None = None,
        search: str | None = None,
        own_only: bool = False,
    ) -> int:
        stmt = self._filtered_stmt(
            organisation_id=organisation_id,
            status=status,
            category_code=category_code,
            search=search,
            own_only=own_only,
        )
        return int(self.db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)

    def can_view(self, listing: Listing, organisation_id: uuid.UUID) -> bool:
        if listing.deleted_at is not None:
            return False
        if listing.organisation_id == organisation_id:
            return True
        return (
            listing.status in DISCOVERABLE_STATUSES
            and listing.visibility != ListingVisibility.PRIVATE
        )

    def list_for_organisation(self, organisation_id: uuid.UUID) -> list[Listing]:
        return list(
            self.db.scalars(
                select(Listing)
                .where(
                    Listing.organisation_id == organisation_id,
                    Listing.deleted_at.is_(None),
                )
                .order_by(Listing.updated_at.desc())
            )
        )
