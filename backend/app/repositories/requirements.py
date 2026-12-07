"""Buyer requirement and compatibility-match queries."""

from __future__ import annotations

import uuid

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from app.models.requirements import BuyerRequirement, MaterialMatch


class RequirementRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get(self, requirement_id: uuid.UUID) -> BuyerRequirement | None:
        return self.db.scalar(
            select(BuyerRequirement).where(
                BuyerRequirement.id == requirement_id,
                BuyerRequirement.deleted_at.is_(None),
            )
        )

    def get_own(
        self, requirement_id: uuid.UUID, organisation_id: uuid.UUID
    ) -> BuyerRequirement | None:
        return self.db.scalar(
            select(BuyerRequirement).where(
                BuyerRequirement.id == requirement_id,
                BuyerRequirement.organisation_id == organisation_id,
                BuyerRequirement.deleted_at.is_(None),
            )
        )

    def _filtered_stmt(
        self,
        *,
        organisation_id: uuid.UUID,
        status: str | None = None,
        search: str | None = None,
    ) -> Select:
        stmt = select(BuyerRequirement).where(
            BuyerRequirement.organisation_id == organisation_id,
            BuyerRequirement.deleted_at.is_(None),
        )
        if status:
            stmt = stmt.where(BuyerRequirement.status == status)
        if search:
            pattern = f"%{search}%"
            stmt = stmt.where(
                or_(
                    BuyerRequirement.title.ilike(pattern),
                    BuyerRequirement.target_industry.ilike(pattern),
                    BuyerRequirement.application.ilike(pattern),
                )
            )
        return stmt

    def list_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        status: str | None = None,
        search: str | None = None,
        sort: list | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[BuyerRequirement]:
        stmt = self._filtered_stmt(organisation_id=organisation_id, status=status, search=search)
        for expression in sort or [BuyerRequirement.created_at.desc()]:
            stmt = stmt.order_by(expression)
        return list(self.db.scalars(stmt.limit(limit).offset(offset)))

    def count_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        status: str | None = None,
        search: str | None = None,
    ) -> int:
        stmt = self._filtered_stmt(organisation_id=organisation_id, status=status, search=search)
        return int(self.db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)

    def get_match(self, match_id: uuid.UUID) -> MaterialMatch | None:
        return self.db.scalar(select(MaterialMatch).where(MaterialMatch.id == match_id))

    def matches(
        self, *, requirement_id: uuid.UUID, limit: int = 20, offset: int = 0
    ) -> list[MaterialMatch]:
        return list(
            self.db.scalars(
                select(MaterialMatch)
                .where(MaterialMatch.requirement_id == requirement_id)
                .order_by(MaterialMatch.score.desc(), MaterialMatch.generated_at.desc())
                .limit(limit)
                .offset(offset)
            )
        )

    def count_matches(self, *, requirement_id: uuid.UUID) -> int:
        return int(
            self.db.scalar(
                select(func.count(MaterialMatch.id)).where(
                    MaterialMatch.requirement_id == requirement_id
                )
            )
            or 0
        )

    def _org_match_stmt(self, organisation_id: uuid.UUID, status: str | None = None) -> Select:
        requirement_ids = select(BuyerRequirement.id).where(
            BuyerRequirement.organisation_id == organisation_id,
            BuyerRequirement.deleted_at.is_(None),
        )
        stmt = select(MaterialMatch).where(MaterialMatch.requirement_id.in_(requirement_ids))
        if status:
            stmt = stmt.where(MaterialMatch.status == status)
        return stmt

    def list_matches(
        self,
        *,
        organisation_id: uuid.UUID,
        status: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[MaterialMatch]:
        stmt = self._org_match_stmt(organisation_id, status).order_by(
            MaterialMatch.score.desc(), MaterialMatch.generated_at.desc()
        )
        return list(self.db.scalars(stmt.limit(limit).offset(offset)))

    def count_org_matches(self, *, organisation_id: uuid.UUID, status: str | None = None) -> int:
        stmt = self._org_match_stmt(organisation_id, status)
        return int(self.db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
