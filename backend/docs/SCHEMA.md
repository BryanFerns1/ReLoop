# ReLoop Database Schema

Created by Alembic revision `0f9e63314771` (PostgreSQL). Naming convention:
`pk_`, `fk_`, `ix_`, `uq_`, `ck_` prefixes. All primary keys are UUIDs
(`uuid` on PostgreSQL). Business quantities are `numeric(18,4)`; scores are
`numeric(5,2)`; confidence is `numeric(3,2)`. Units are stored explicitly with
a check-constrained enum.

## Conventions

| Concern | Rule |
| --- | --- |
| Identity | `uuid` PK, generated application-side |
| Timestamps | `created_at`, `updated_at` `timestamptz` default `now()` |
| Soft delete | `deleted_at timestamptz NULL` on mutable business records; all reads filter it |
| History | exchanges, shipments, traceability, impact, matches are never deleted |
| Enums | `VARCHAR + CHECK` (`native_enum=False`) for portable migrations |
| JSON | `JSONB` on PostgreSQL, `JSON` elsewhere |
| Units | `unit_code` enum: `kg`, `mt`, `t`, `l`, `m3`, `pcs` |
| Created-by | actor user ids are nullable so history survives user removal |

## Tables

### Identity and tenancy

**users** — `auth_subject` (unique, indexed), `email` (unique, indexed),
`full_name`, `phone`, `status` (`active|invited|suspended`), `last_seen_at`,
`deleted_at`.

**organisations** — `name`, `slug` (unique), `industry`, `org_role`
(`supplier|receiver|both`), `registration_number`, `verification_status`
(`pending|verified|rejected`), `verified_at`, address fields, `country`,
`latitude`/`longitude numeric(9,6)`, `deleted_at`.
Checks: latitude in [-90, 90], longitude in [-180, 180].

**organisation_members** — `organisation_id`, `user_id`, `role`
(`owner|admin|member|viewer`), `status` (`active|invited|suspended`),
`invited_by_user_id`, `joined_at`. Unique `(organisation_id, user_id)`;
index `(user_id, status)`.
This table is the authorisation source of truth; a user may hold memberships in
several organisations (workspace switcher).

**organisation_material_interests** — onboarding interests. Unique
`(organisation_id, material_category_id)`.

### Catalog

**material_categories** — `code` (unique), `name`, `parent_id` (self FK),
`sort_order`, `is_active`.

**materials** — `category_id`, `name`, `grade`, `description`,
`standard_unit`, `is_active`. Unique `(category_id, name)`.

### Inventory and listings

**inventory_items** — `organisation_id`, `material_id` (nullable),
`category_id`, `title`, `grade`, `description`, `quantity numeric(18,4)`,
`unit_code`, `quantity_reserved numeric(18,4)` (default 0), `location_text`,
`latitude`/`longitude`, `available_from`, `available_until`, `is_available`,
`properties jsonb`, `deleted_at`.
Checks: `quantity > 0`, `quantity_reserved >= 0`,
`quantity_reserved <= quantity`, availability window ordered.
Index `(organisation_id, is_available)`.

**listings** — `organisation_id`, `inventory_item_id`, `material_id`,
`category_id` (denormalised for filtering), `title`, `description`, `status`
(`draft|active|pending_verification|matched|archived`), `visibility`
(`public|network|private`), `published_at`, `archived_at`, `terms jsonb`,
`deleted_at`.
Check: an `active` listing must have `published_at`.
Indexes: `(status, visibility)`, `(organisation_id, status)`.

**material_documents** — private storage metadata only: `organisation_id`,
`inventory_item_id`, `material_id`, `uploaded_by_user_id`, `storage_bucket`,
`storage_key`, `document_type`, `file_name`, `content_type`, `size_bytes`,
`checksum_sha256`, `extraction_status`, `extracted_data jsonb`, `review_status`,
`reviewed_by_user_id`, `reviewed_at`, `deleted_at`.
Unique `(storage_bucket, storage_key)` — one row per stored object.

### Requirements and matching

**buyer_requirements** — `organisation_id`, `material_id`, `category_id`,
`title`, `target_industry`, `quantity_min`, `quantity_max`, `unit_code`,
`max_distance_km`, `required_properties jsonb`, `location_text`,
`latitude`/`longitude`, `needed_by`, `status` (`open|closed|fulfilled`),
`deleted_at`. Checks: min > 0, max >= min, distance >= 0.
Index `(organisation_id, status)`.

**material_matches** — `requirement_id`, `listing_id`, `score numeric(5,2)`,
`explanation`, `property_comparison jsonb`, `missing_evidence jsonb`,
`rule_version`, `model_version`, `status`, `generated_at`.
Unique `(requirement_id, listing_id, rule_version)`; score in [0, 100].
Index `(requirement_id, score)`.

### Commerce

**inquiries** — `listing_id`, `buyer_organisation_id`,
`supplier_organisation_id`, `created_by_user_id`, `requested_quantity`,
`unit_code`, `message`, `status`
(`pending|reviewed|accepted|declined|withdrawn`), `responded_at`.
Checks: quantity > 0, buyer ≠ supplier. Buyer/supplier status indexes.

**exchanges** — `listing_id` (nullable), `supplier_organisation_id`,
`receiver_organisation_id`, `created_by_user_id`, `quantity`, `unit_code`,
`terms jsonb`, `status` (`initiated|active|completed|cancelled`),
`initiated_at`, `completed_at`.
Checks: quantity > 0, parties distinct, completed requires `completed_at`.
Indexes on both party/status pairs.

**shipments** — `exchange_id`, `carrier_name`, `carrier_reference`,
`origin_text`, `destination_text`, `dispatch_at`, `eta_at`, `delivered_at`,
`status` (`scheduled|in_transit|delivered|cancelled|failed`),
`evidence_document_id`, `evidence jsonb`.
Check: delivered requires `delivered_at`. Index `(status, eta_at)`.

### Audit and impact

**traceability_events** — append-only. `exchange_id`, `shipment_id`,
`organisation_id`, `actor_user_id`, `event_type`, `title`, `detail`,
`payload jsonb`, `occurred_at`, `created_at`. No `updated_at`.
Check: at least one of exchange/shipment. Index `(exchange_id, occurred_at)`.
Protected by ORM listeners and PostgreSQL trigger
`trg_traceability_immutable` (rejects UPDATE/DELETE).

**impact_records** — `organisation_id`, `exchange_id`, `methodology_version`,
`diverted_quantity`, `unit_code`, `co2e_avoided_kg`, `confidence`,
`inputs jsonb`, `outputs jsonb`, `assumptions jsonb`, `computed_at`.
Checks: diverted ≥ 0, confidence in [0, 1], CO₂e ≥ 0.

### Assistant

**ai_conversations** — `organisation_id`, `user_id`, `title`, `status`,
`retention_expires_at`, `metadata jsonb`, `deleted_at`.
Index `(organisation_id, status)`, `(retention_expires_at)`.

**ai_messages** — `conversation_id`, `role`
(`user|assistant|system|tool`), `content`, `references jsonb`, `token_count`,
`created_at`. Index `(conversation_id, created_at)`.

## Soft delete and historical integrity

* Mutable records (users, organisations, inventory items, listings,
  requirements, documents, conversations) use `deleted_at`; queries always add
  `deleted_at IS NULL`. Rows are never reused.
* Exchanges, shipments, traceability events, impact records and matches have no
  soft-delete column: they are immutable history. A cancelled exchange stays
  visible with status `cancelled`.
* Foreign keys from history to mutable records use `RESTRICT` (e.g. exchange →
  listing/organisation) so a hard delete cannot orphan history; user references
  use `SET NULL` so removing a person does not erase the record.
* Traceability corrections are appended, never edited. The database trigger is
  the final guard.

## Quantity and unit rules

* `numeric(18,4)` stores up to 14 integer digits plus 4 decimals; no float
  columns exist for business quantities.
* Exchange quantity must be ≤ `quantity - quantity_reserved` on the inventory
  item and must use the item's unit; the excess is rejected with
  `409 insufficient_quantity`.
* Impact and summary endpoints return sums grouped by unit and never combine
  different units.

## Seeding

`python scripts/seed_demo.py --yes` inserts the four default categories and a
small labelled dataset (two organisations, owner/buyer users, one inventory
item, one active listing, one requirement, one match, one inquiry, one active
exchange with an in-transit shipment, traceability events and an impact record).
It is idempotent and refuses to run outside `local`/`test`.
