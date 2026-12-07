"""Phase 07 services and Phase 08 intelligence schema.

Revision ID: 6459f6b4b5e8
Revises: 0f9e63314771
Create Date: 2026-12-07 17:29:44.545376

Data-safe notes:

* ``exchanges.initiated_at`` is renamed in effect to ``requested_at``; existing
  values are copied before the old column is dropped.
* Existing exchange statuses are migrated ``initiated -> requested`` and
  ``active -> confirmed`` before the CHECK constraint is replaced. The new
  lifecycle is documented in ``docs/STATE_MACHINE.md``.
* New NOT NULL columns are added with a temporary server default so existing
  rows remain valid.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "6459f6b4b5e8"
down_revision: str | None = "0f9e63314771"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")

NEW_EXCHANGE_STATUSES = (
    "requested",
    "accepted",
    "confirmed",
    "in_transit",
    "delivered",
    "completed",
    "rejected",
    "cancelled",
)


def upgrade() -> None:
    # ---------------------------------------------------------- Phase 08 tables
    op.create_table(
        "ai_usage_events",
        sa.Column("organisation_id", sa.Uuid(), nullable=True),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("feature", sa.String(length=60), nullable=False),
        sa.Column("provider", sa.String(length=80), nullable=False),
        sa.Column("model", sa.String(length=80), nullable=True),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False),
        sa.Column("completion_tokens", sa.Integer(), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("outcome", sa.String(length=40), nullable=False),
        sa.Column("trace_id", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_ai_usage_events_organisation_id_organisations"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_ai_usage_events_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_usage_events")),
    )
    op.create_index(
        "ix_ai_usage_events_org_created",
        "ai_usage_events",
        ["organisation_id", "created_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_ai_usage_events_organisation_id"),
        "ai_usage_events",
        ["organisation_id"],
        unique=False,
    )
    op.create_table(
        "audit_events",
        sa.Column("organisation_id", sa.Uuid(), nullable=True),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("entity_type", sa.String(length=60), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("from_state", sa.String(length=40), nullable=True),
        sa.Column("to_state", sa.String(length=40), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("metadata", JSON, nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name=op.f("fk_audit_events_actor_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_audit_events_organisation_id_organisations"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_events")),
    )
    op.create_index(
        op.f("ix_audit_events_actor_user_id"), "audit_events", ["actor_user_id"], unique=False
    )
    op.create_index(
        "ix_audit_events_entity", "audit_events", ["entity_type", "entity_id"], unique=False
    )
    op.create_index(
        op.f("ix_audit_events_entity_id"), "audit_events", ["entity_id"], unique=False
    )
    op.create_index(
        "ix_audit_events_org_created",
        "audit_events",
        ["organisation_id", "created_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_audit_events_organisation_id"),
        "audit_events",
        ["organisation_id"],
        unique=False,
    )
    op.create_table(
        "idempotency_keys",
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("endpoint", sa.String(length=120), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column("request_hash", sa.String(length=64), nullable=False),
        sa.Column("response_status", sa.Integer(), nullable=False),
        sa.Column("response_body", JSON, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_idempotency_keys_organisation_id_organisations"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_idempotency_keys_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_idempotency_keys")),
        sa.UniqueConstraint(
            "organisation_id",
            "endpoint",
            "idempotency_key",
            name="uq_idempotency_keys_scope",
        ),
    )
    op.create_index("ix_idempotency_keys_expiry", "idempotency_keys", ["expires_at"], unique=False)
    op.create_index(
        op.f("ix_idempotency_keys_organisation_id"),
        "idempotency_keys",
        ["organisation_id"],
        unique=False,
    )
    op.create_table(
        "material_alternatives",
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("organisation_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("known_properties", JSON, nullable=False),
        sa.Column("required_checks", JSON, nullable=False),
        sa.Column("evidence_note", sa.Text(), nullable=True),
        sa.Column("approved", sa.Boolean(), nullable=False),
        sa.Column("suppressed", sa.Boolean(), nullable=False),
        sa.Column("curated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("provenance", JSON, nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["material_categories.id"],
            name=op.f("fk_material_alternatives_category_id_material_categories"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["curated_by_user_id"],
            ["users.id"],
            name=op.f("fk_material_alternatives_curated_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_material_alternatives_organisation_id_organisations"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_material_alternatives")),
    )
    op.create_index(
        "ix_material_alternatives_category_approved",
        "material_alternatives",
        ["category_id", "approved"],
        unique=False,
    )
    op.create_index(
        op.f("ix_material_alternatives_category_id"),
        "material_alternatives",
        ["category_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_material_alternatives_organisation_id"),
        "material_alternatives",
        ["organisation_id"],
        unique=False,
    )
    op.create_table(
        "document_extraction_runs",
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "pending",
                "extracted",
                "failed",
                "not_applicable",
                name="extraction_status",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("provider", sa.String(length=80), nullable=True),
        sa.Column("model_version", sa.String(length=80), nullable=True),
        sa.Column("fields", JSON, nullable=True),
        sa.Column("provenance", JSON, nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["material_documents.id"],
            name=op.f("fk_document_extraction_runs_document_id_material_documents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_document_extraction_runs_organisation_id_organisations"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_extraction_runs")),
    )
    op.create_index(
        op.f("ix_document_extraction_runs_document_id"),
        "document_extraction_runs",
        ["document_id"],
        unique=False,
    )
    op.create_index(
        "ix_document_extraction_runs_document_started",
        "document_extraction_runs",
        ["document_id", "started_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_document_extraction_runs_organisation_id"),
        "document_extraction_runs",
        ["organisation_id"],
        unique=False,
    )
    op.create_table(
        "logistics_estimates",
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.Column("shipment_id", sa.Uuid(), nullable=True),
        sa.Column("provider", sa.String(length=80), nullable=False),
        sa.Column("approximate", sa.Boolean(), nullable=False),
        sa.Column("distance_km", sa.Float(), nullable=True),
        sa.Column("duration_minutes", sa.Float(), nullable=True),
        sa.Column("origin_label", sa.String(length=255), nullable=True),
        sa.Column("destination_label", sa.String(length=255), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("raw", JSON, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["organisation_id"],
            ["organisations.id"],
            name=op.f("fk_logistics_estimates_organisation_id_organisations"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["shipment_id"],
            ["shipments.id"],
            name=op.f("fk_logistics_estimates_shipment_id_shipments"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_logistics_estimates")),
    )
    op.create_index(
        op.f("ix_logistics_estimates_organisation_id"),
        "logistics_estimates",
        ["organisation_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_logistics_estimates_shipment_id"),
        "logistics_estimates",
        ["shipment_id"],
        unique=False,
    )

    # ---------------------------------------------------------- Phase 07 columns
    op.add_column("buyer_requirements", sa.Column("application", sa.Text(), nullable=True))
    op.add_column(
        "buyer_requirements",
        sa.Column("acceptable_alternatives", JSON, server_default=sa.text("'[]'"), nullable=False),
    )
    op.alter_column("buyer_requirements", "acceptable_alternatives", server_default=None)

    op.add_column("exchanges", sa.Column("inquiry_id", sa.Uuid(), nullable=True))
    op.add_column("exchanges", sa.Column("requested_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exchanges", sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exchanges", sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exchanges", sa.Column("rejected_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exchanges", sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE exchanges SET requested_at = initiated_at WHERE requested_at IS NULL")
    op.alter_column("exchanges", "requested_at", nullable=False)

    # Replace the old three-value lifecycle with the documented state machine.
    op.execute("ALTER TABLE exchanges DROP CONSTRAINT ck_exchanges_exchange_status")
    op.execute("UPDATE exchanges SET status = 'requested' WHERE status = 'initiated'")
    op.execute("UPDATE exchanges SET status = 'confirmed' WHERE status = 'active'")
    values = ", ".join(f"'{value}'" for value in NEW_EXCHANGE_STATUSES)
    op.create_check_constraint(
        "exchange_status", "exchanges", f"status IN ({values})"
    )
    op.drop_column("exchanges", "initiated_at")
    op.create_unique_constraint(op.f("uq_exchanges_inquiry_id"), "exchanges", ["inquiry_id"])
    op.create_foreign_key(
        op.f("fk_exchanges_inquiry_id_inquiries"),
        "exchanges",
        "inquiries",
        ["inquiry_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column("inquiries", sa.Column("match_id", sa.Uuid(), nullable=True))
    op.add_column("inquiries", sa.Column("reviewed_by_user_id", sa.Uuid(), nullable=True))
    op.create_index(op.f("ix_inquiries_match_id"), "inquiries", ["match_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_inquiries_reviewed_by_user_id_users"),
        "inquiries",
        "users",
        ["reviewed_by_user_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        op.f("fk_inquiries_match_id_material_matches"),
        "inquiries",
        "material_matches",
        ["match_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column("material_matches", sa.Column("factors", JSON, nullable=True))
    op.add_column(
        "material_matches",
        sa.Column(
            "classification", sa.String(length=24), server_default="potential", nullable=False
        ),
    )
    op.alter_column("material_matches", "classification", server_default=None)
    op.add_column("material_matches", sa.Column("inputs", JSON, nullable=True))
    op.add_column(
        "material_matches", sa.Column("input_hash", sa.String(length=64), nullable=True)
    )

    op.add_column("organisations", sa.Column("verification_reviewed_by_user_id", sa.Uuid(), nullable=True))
    op.add_column(
        "organisations", sa.Column("verification_reviewed_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_foreign_key(
        op.f("fk_organisations_verification_reviewed_by_user_id_users"),
        "organisations",
        "users",
        ["verification_reviewed_by_user_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column("traceability_events", sa.Column("corrects_event_id", sa.Uuid(), nullable=True))
    op.add_column("traceability_events", sa.Column("reason", sa.Text(), nullable=True))
    op.create_index(
        op.f("ix_traceability_events_corrects_event_id"),
        "traceability_events",
        ["corrects_event_id"],
        unique=False,
    )
    op.create_foreign_key(
        op.f("fk_traceability_events_corrects_event_id_traceability_events"),
        "traceability_events",
        "traceability_events",
        ["corrects_event_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_traceability_events_corrects_event_id_traceability_events"),
        "traceability_events",
        type_="foreignkey",
    )
    op.drop_index(
        op.f("ix_traceability_events_corrects_event_id"), table_name="traceability_events"
    )
    op.drop_column("traceability_events", "reason")
    op.drop_column("traceability_events", "corrects_event_id")

    op.drop_constraint(
        op.f("fk_organisations_verification_reviewed_by_user_id_users"),
        "organisations",
        type_="foreignkey",
    )
    op.drop_column("organisations", "verification_reviewed_at")
    op.drop_column("organisations", "verification_reviewed_by_user_id")

    op.drop_column("material_matches", "input_hash")
    op.drop_column("material_matches", "inputs")
    op.drop_column("material_matches", "classification")
    op.drop_column("material_matches", "factors")

    op.drop_constraint(
        op.f("fk_inquiries_match_id_material_matches"), "inquiries", type_="foreignkey"
    )
    op.drop_constraint(
        op.f("fk_inquiries_reviewed_by_user_id_users"), "inquiries", type_="foreignkey"
    )
    op.drop_index(op.f("ix_inquiries_match_id"), table_name="inquiries")
    op.drop_column("inquiries", "reviewed_by_user_id")
    op.drop_column("inquiries", "match_id")

    op.add_column("exchanges", sa.Column("initiated_at", sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE exchanges SET initiated_at = requested_at WHERE initiated_at IS NULL")

    op.drop_constraint(op.f("fk_exchanges_inquiry_id_inquiries"), "exchanges", type_="foreignkey")
    op.drop_constraint(op.f("uq_exchanges_inquiry_id"), "exchanges", type_="unique")
    op.execute("ALTER TABLE exchanges DROP CONSTRAINT ck_exchanges_exchange_status")
    op.execute("UPDATE exchanges SET status = 'initiated' WHERE status = 'requested'")
    op.execute("UPDATE exchanges SET status = 'active' WHERE status = 'confirmed'")
    op.execute(
        "UPDATE exchanges SET status = 'active' WHERE status IN "
        "('accepted', 'in_transit', 'delivered', 'rejected')"
    )
    op.create_check_constraint(
        "exchange_status",
        "exchanges",
        "status IN ('initiated', 'active', 'completed', 'cancelled')",
    )
    op.alter_column("exchanges", "initiated_at", nullable=False)
    op.drop_column("exchanges", "cancelled_at")
    op.drop_column("exchanges", "rejected_at")
    op.drop_column("exchanges", "confirmed_at")
    op.drop_column("exchanges", "accepted_at")
    op.drop_column("exchanges", "requested_at")
    op.drop_column("exchanges", "inquiry_id")

    op.drop_column("buyer_requirements", "acceptable_alternatives")
    op.drop_column("buyer_requirements", "application")

    op.drop_index(
        op.f("ix_logistics_estimates_shipment_id"), table_name="logistics_estimates"
    )
    op.drop_index(
        op.f("ix_logistics_estimates_organisation_id"), table_name="logistics_estimates"
    )
    op.drop_table("logistics_estimates")
    op.drop_index(
        op.f("ix_document_extraction_runs_organisation_id"),
        table_name="document_extraction_runs",
    )
    op.drop_index(
        "ix_document_extraction_runs_document_started", table_name="document_extraction_runs"
    )
    op.drop_index(
        op.f("ix_document_extraction_runs_document_id"), table_name="document_extraction_runs"
    )
    op.drop_table("document_extraction_runs")
    op.drop_index(
        op.f("ix_material_alternatives_organisation_id"), table_name="material_alternatives"
    )
    op.drop_index(
        op.f("ix_material_alternatives_category_id"), table_name="material_alternatives"
    )
    op.drop_index(
        "ix_material_alternatives_category_approved", table_name="material_alternatives"
    )
    op.drop_table("material_alternatives")
    op.drop_index(
        op.f("ix_idempotency_keys_organisation_id"), table_name="idempotency_keys"
    )
    op.drop_index("ix_idempotency_keys_expiry", table_name="idempotency_keys")
    op.drop_table("idempotency_keys")
    op.drop_index(op.f("ix_audit_events_organisation_id"), table_name="audit_events")
    op.drop_index("ix_audit_events_org_created", table_name="audit_events")
    op.drop_index(op.f("ix_audit_events_entity_id"), table_name="audit_events")
    op.drop_index("ix_audit_events_entity", table_name="audit_events")
    op.drop_index(op.f("ix_audit_events_actor_user_id"), table_name="audit_events")
    op.drop_table("audit_events")
    op.drop_index(
        op.f("ix_ai_usage_events_organisation_id"), table_name="ai_usage_events"
    )
    op.drop_index("ix_ai_usage_events_org_created", table_name="ai_usage_events")
    op.drop_table("ai_usage_events")
