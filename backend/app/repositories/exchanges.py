"""Exchange, shipment and traceability queries scoped to counterparties."""

from __future__ import annotations

import uuid

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from app.models.commerce import Exchange, Shipment
from app.models.traceability import TraceabilityEvent


def _party_filter(organisation_id: uuid.UUID):
    return or_(
        Exchange.supplier_organisation_id == organisation_id,
        Exchange.receiver_organisation_id == organisation_id,
    )


class ExchangeRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    # --------------------------------------------------------------- exchanges
    def get(self, exchange_id: uuid.UUID) -> Exchange | None:
        return self.db.scalar(select(Exchange).where(Exchange.id == exchange_id))

    def get_for_organisation(
        self, exchange_id: uuid.UUID, organisation_id: uuid.UUID
    ) -> Exchange | None:
        return self.db.scalar(
            select(Exchange).where(Exchange.id == exchange_id, _party_filter(organisation_id))
        )

    def get_for_update(self, exchange_id: uuid.UUID, organisation_id: uuid.UUID) -> Exchange | None:
        return self.db.scalar(
            select(Exchange)
            .where(Exchange.id == exchange_id, _party_filter(organisation_id))
            .with_for_update()
        )

    def get_by_inquiry(self, inquiry_id: uuid.UUID) -> Exchange | None:
        return self.db.scalar(select(Exchange).where(Exchange.inquiry_id == inquiry_id))

    def _filtered_stmt(
        self,
        *,
        organisation_id: uuid.UUID,
        status: str | None = None,
        role: str | None = None,
    ) -> Select:
        stmt = select(Exchange).where(_party_filter(organisation_id))
        if role == "supplier":
            stmt = stmt.where(Exchange.supplier_organisation_id == organisation_id)
        elif role == "receiver":
            stmt = stmt.where(Exchange.receiver_organisation_id == organisation_id)
        if status:
            stmt = stmt.where(Exchange.status == status)
        return stmt

    def list_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        status: str | None = None,
        role: str | None = None,
        sort: list | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[Exchange]:
        stmt = self._filtered_stmt(organisation_id=organisation_id, status=status, role=role)
        for expression in sort or [Exchange.requested_at.desc()]:
            stmt = stmt.order_by(expression)
        return list(self.db.scalars(stmt.limit(limit).offset(offset)))

    def count_filtered(
        self,
        *,
        organisation_id: uuid.UUID,
        status: str | None = None,
        role: str | None = None,
    ) -> int:
        stmt = self._filtered_stmt(organisation_id=organisation_id, status=status, role=role)
        return int(self.db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)

    # --------------------------------------------------------------- shipments
    def get_shipment(self, shipment_id: uuid.UUID) -> Shipment | None:
        return self.db.scalar(select(Shipment).where(Shipment.id == shipment_id))

    def get_shipment_for_organisation(
        self, shipment_id: uuid.UUID, organisation_id: uuid.UUID
    ) -> Shipment | None:
        exchange_ids = select(Exchange.id).where(_party_filter(organisation_id))
        return self.db.scalar(
            select(Shipment).where(
                Shipment.id == shipment_id, Shipment.exchange_id.in_(exchange_ids)
            )
        )

    def get_shipment_for_update(
        self, shipment_id: uuid.UUID, organisation_id: uuid.UUID
    ) -> Shipment | None:
        exchange_ids = select(Exchange.id).where(_party_filter(organisation_id))
        return self.db.scalar(
            select(Shipment)
            .where(Shipment.id == shipment_id, Shipment.exchange_id.in_(exchange_ids))
            .with_for_update()
        )

    def shipments_for_exchange(
        self, exchange_id: uuid.UUID, organisation_id: uuid.UUID
    ) -> list[Shipment]:
        return list(
            self.db.scalars(
                select(Shipment)
                .join(Exchange, Exchange.id == Shipment.exchange_id)
                .where(Shipment.exchange_id == exchange_id, _party_filter(organisation_id))
                .order_by(Shipment.created_at.asc())
            )
        )

    def _shipment_filter(
        self,
        organisation_id: uuid.UUID,
        *,
        exchange_id: uuid.UUID | None = None,
        status: str | None = None,
    ) -> Select:
        stmt = (
            select(Shipment)
            .join(Exchange, Exchange.id == Shipment.exchange_id)
            .where(_party_filter(organisation_id))
        )
        if exchange_id:
            stmt = stmt.where(Shipment.exchange_id == exchange_id)
        if status:
            stmt = stmt.where(Shipment.status == status)
        return stmt

    def list_shipments(
        self,
        organisation_id: uuid.UUID,
        *,
        exchange_id: uuid.UUID | None = None,
        status: str | None = None,
        sort: list | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[Shipment]:
        stmt = self._shipment_filter(organisation_id, exchange_id=exchange_id, status=status)
        for expression in sort or [Shipment.created_at.desc()]:
            stmt = stmt.order_by(expression)
        return list(self.db.scalars(stmt.limit(limit).offset(offset)))

    def count_shipments(
        self,
        organisation_id: uuid.UUID,
        *,
        exchange_id: uuid.UUID | None = None,
        status: str | None = None,
    ) -> int:
        stmt = self._shipment_filter(organisation_id, exchange_id=exchange_id, status=status)
        return int(self.db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)

    # ------------------------------------------------------------ traceability
    def get_event(self, event_id: uuid.UUID) -> TraceabilityEvent | None:
        return self.db.scalar(select(TraceabilityEvent).where(TraceabilityEvent.id == event_id))

    def events_for_exchange(
        self, exchange_id: uuid.UUID, *, limit: int = 100, offset: int = 0
    ) -> list[TraceabilityEvent]:
        return list(
            self.db.scalars(
                select(TraceabilityEvent)
                .where(TraceabilityEvent.exchange_id == exchange_id)
                .order_by(TraceabilityEvent.occurred_at.asc(), TraceabilityEvent.created_at.asc())
                .limit(limit)
                .offset(offset)
            )
        )

    def count_events_for_exchange(self, exchange_id: uuid.UUID) -> int:
        return int(
            self.db.scalar(
                select(func.count(TraceabilityEvent.id)).where(
                    TraceabilityEvent.exchange_id == exchange_id
                )
            )
            or 0
        )

    def _feed_stmt(
        self, organisation_id: uuid.UUID, *, exchange_id: uuid.UUID | None = None
    ) -> Select:
        exchange_ids = select(Exchange.id).where(_party_filter(organisation_id))
        stmt = select(TraceabilityEvent).where(
            or_(
                TraceabilityEvent.organisation_id == organisation_id,
                TraceabilityEvent.exchange_id.in_(exchange_ids),
            )
        )
        if exchange_id is not None:
            stmt = stmt.where(TraceabilityEvent.exchange_id == exchange_id)
        return stmt

    def traceability_feed(
        self,
        organisation_id: uuid.UUID,
        *,
        exchange_id: uuid.UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[TraceabilityEvent]:
        stmt = self._feed_stmt(organisation_id, exchange_id=exchange_id).order_by(
            TraceabilityEvent.occurred_at.desc(), TraceabilityEvent.created_at.desc()
        )
        return list(self.db.scalars(stmt.limit(limit).offset(offset)))

    def count_feed(
        self, organisation_id: uuid.UUID, *, exchange_id: uuid.UUID | None = None
    ) -> int:
        stmt = self._feed_stmt(organisation_id, exchange_id=exchange_id)
        return int(self.db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
