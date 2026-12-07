# ReLoop API Contract (v1)

Base URL: `/api/v1` (health probes live at the root). Interactive OpenAPI:
`/docs`, machine-readable `/openapi.json`.

## Conventions

* JSON keys are `snake_case`. The frontend maps them to its camelCase types in a
  thin client layer.
* Quantities are exact decimals serialised as **strings** (`"18.0000"`).
* Timestamps are ISO-8601 with offset.
* List endpoints return a bare array with `limit`/`offset` query parameters
  (default 50, max 100). No envelope until pagination UX is specified.
* Errors always use:

```json
{
  "error": {
    "code": "insufficient_quantity",
    "message": "Requested quantity exceeds available inventory.",
    "details": {"available": "24.0000", "unit": "mt"},
    "request_id": "0f0c…"
  }
}
```

Common codes: `missing_token`, `invalid_token`, `token_expired`, `forbidden`,
`not_found`, `conflict`, `validation_error`, `invalid_status_transition`,
`last_owner`, `storage_not_configured`, `internal_error`.

* Every response carries `X-Request-ID` (generated or echoed if safe).

## Authentication and tenancy

```
Authorization: Bearer <Supabase access token>
X-Organisation-Id: <uuid>        # optional; defaults to first active membership
```

* The API verifies signature, issuer, audience and expiry itself.
* A user row is provisioned from the verified `sub` on first request.
* Every organisation-scoped call re-checks active membership in the database.
* Cross-tenant reads/writes return `404` (no existence leak). Path ids must match
  the resolved tenant.
* Roles: `owner`, `admin`, `member`, `viewer`.

## Roles and permissions

| Action | owner | admin | member | viewer |
| --- | --- | --- | --- | --- |
| Read organisation, members, inventory, listings | ✓ | ✓ | ✓ | ✓ |
| Update organisation | ✓ | ✓ | – | – |
| Change member roles | ✓ | – | – | – |
| Create/update inventory, create/publish listings | ✓ | ✓ | ✓ | – |
| Submit inquiries | ✓ | ✓ | ✓ | – |
| Create exchanges, update shipment/exchange status | ✓ | ✓ | ✓ | – |

## Endpoints

### Identity

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/me` | User + memberships + organisations |
| GET | `/me/organisations` | Organisations the caller belongs to |
| POST | `/organisations` | Create organisation (onboarding); caller becomes owner |
| GET | `/organisations/{id}` | Organisation detail (member) |
| PATCH | `/organisations/{id}` | Update name/industry/address/coordinates (admin, owner) |
| GET | `/organisations/{id}/members` | Memberships (member) |
| PATCH | `/organisations/{id}/members/{member_id}` | Change role (owner only; last owner protected) |

`POST /organisations` body:

```json
{
  "name": "Belagavi Precision Castings",
  "industry": "Foundry & Metallurgy",
  "org_role": "both",
  "registration_number": "29ABCDE1234F1Z5",
  "address_line": "Udyambag Industrial Area",
  "city": "Belagavi",
  "state": "Karnataka",
  "latitude": 15.8497,
  "longitude": 74.4977,
  "material_category_codes": ["mineral_fines", "non_ferrous_metal"]
}
```

### Catalog

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/catalog/categories` | Active taxonomy (`code`, `name`, …) |
| GET | `/catalog/materials?category=&q=` | Canonical materials |

Seeded category codes: `mineral_fines`, `non_ferrous_metal`, `polymers`,
`industrial_slag`.

### Inventory

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/inventory` | Active organisation's items |
| POST | `/inventory` | Add a material stream |
| GET | `/inventory/{id}` | Item detail |
| PATCH | `/inventory/{id}` | Update quantity/grade/location/availability |

```json
POST /inventory
{
  "title": "Foundry Silica Sand (Reclaimed)",
  "category_code": "mineral_fines",
  "quantity": "42.0000",
  "unit_code": "mt",
  "grade": "Grade A - <2% moisture",
  "location_text": "Udyambag Industrial Area, Belagavi",
  "properties": {"SiO2": "96.4%", "moisture": "1.8%"}
}
```

Quantity cannot be reduced below `quantity_reserved`.

### Listings and marketplace

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/listings?status=&category=&q=&limit=&offset=` | Visible listings |
| POST | `/listings` | Create draft from `inventory_item_id` |
| GET | `/listings/{id}` | Detail incl. quantity/unit/location/grade |
| POST | `/listings/{id}/publish` | Publish |
| POST | `/listings/{id}/archive` | Archive |
| POST | `/listings/{id}/inquiries` | Buyer inquiry |

Visibility rules: a tenant sees its own active/matched/pending-verification
listings, plus other tenants' `active`/`matched` listings whose visibility is
`network` or `public`. Drafts, archives and private listings are invisible to
others. Publishing from an unverified organisation yields
`pending_verification`; a verified organisation yields `active`.

Inquiry body: `{"requested_quantity": "15.0000", "unit_code": "mt",
"message": "Trial batch for paver production."}` — self-inquiry is rejected.

### Requirements and matches

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/requirements` | Active organisation's requirements |
| POST | `/requirements` | Create requirement |
| GET | `/requirements/{id}` | Detail |
| GET | `/requirements/{id}/matches` | Matches for a requirement (owner only) |
| GET | `/matches` | All matches for the active organisation |

### Inquiries

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/inquiries` | Inquiries where the tenant is buyer or supplier |
| PATCH | `/inquiries/{id}/status` | `reviewed`, `accepted`, `declined` (supplier) or `withdrawn` (buyer) |

### Exchanges

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/exchanges` | Exchanges where the tenant is a party |
| POST | `/exchanges` | Initiate from an active listing (listing owner only) |
| GET | `/exchanges/{id}` | Detail (parties only) |
| POST | `/exchanges/{id}/status` | Transition status |

```json
POST /exchanges
{
  "listing_id": "…",
  "quantity": "18.0000",
  "receiver_organisation_id": "…",
  "terms": {"incoterm": "EXW"},
  "shipment": {
    "carrier_name": "Regional Flatbed Fleet",
    "origin_text": "Udyambag, Belagavi",
    "destination_text": "Kakati, Belagavi",
    "eta_at": "2026-12-07T10:30:00Z"
  }
}
```

Allowed transitions:

```
initiated -> active | cancelled
active    -> completed | cancelled
completed, cancelled -> (terminal)
```

### Shipments and traceability

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/shipments` | Shipments for the tenant's exchanges |
| POST | `/shipments/{id}/status` | Transition shipment status |
| GET | `/traceability?limit=` | Tenant-scoped event feed, newest first |
| GET | `/exchanges/{id}/traceability` | Events for one exchange |

```
scheduled   -> in_transit | cancelled
in_transit  -> delivered  | failed
delivered, cancelled, failed -> (terminal)
```

Every exchange/shipment transition appends a traceability event; events are
read-only through the API by design.

### Impact

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/impact/summary` | Diverted quantity per unit, CO₂e, completed exchanges, verified listings, methodology version |
| GET | `/impact/records` | Impact records for the organisation |

### Documents

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/documents` | Document metadata for the tenant |
| POST | `/documents/upload-url` | Register metadata + get a signed upload URL |

```json
POST /documents/upload-url
{
  "file_name": "assay-2026-12.pdf",
  "content_type": "application/pdf",
  "size_bytes": 482133,
  "document_type": "assay",
  "inventory_item_id": "…",
  "checksum_sha256": "64-hex-characters…"
}
```

Returns `{document, upload_url, expires_in_seconds, storage_key}`. Requires
`STORAGE_BACKEND=supabase` with a server-side service-role key; otherwise
`503 storage_not_configured`.

### Assistant

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/assistant/conversations` | Caller's conversations in the tenant |
| POST | `/assistant/conversations` | Create conversation (90-day retention) |
| GET | `/assistant/conversations/{id}/messages` | Messages |
| POST | `/assistant/conversations/{id}/messages` | Append a user message |

Assistant answers are produced by `/assistant/ask` (see Phase 08 below).

## Phase 07: envelope, paging and lifecycle APIs

Every `/api/v1` JSON response is enveloped.

Success:

```json
{"success": true, "data": <payload>, "meta": {"request_id": "..."}}
```

Failure:

```json
{"success": false,
 "error": {"code": "INSUFFICIENT_QUANTITY", "message": "...",
           "details": [{"field": "quantity", "reason": "..."}],
           "context": {"available": "24.0000"},
           "request_id": "..."},
 "meta": {"request_id": "..."}}
```

`/health`, `/ready`, `/docs`, `/redoc` and `/openapi.json` stay raw.
Error codes are stable uppercase strings (for example `VALIDATION_ERROR`,
`NOT_FOUND`, `INVALID_STATUS_TRANSITION`, `IDEMPOTENCY_KEY_REUSED`).

Collections are paged: `?page=1&page_size=20` (max 100) and
`?sort=field` / `?sort=-field` against a per-endpoint whitelist. The payload is
`{items, page, page_size, total, pages, has_next}`.

| Method | Path | Purpose |
| --- | --- | --- |
| PATCH | `/me` | Update profile |
| PATCH | `/organisations/{id}` | Update organisation (owner/admin) |
| GET | `/organisations/{id}/audit-events` | Paged audit history (owner/admin) |
| POST | `/organisations/{id}/verification-review` | Platform reviewer decision |
| POST | `/inventory/{id}/archive` | Archive an inventory item |
| PATCH | `/requirements/{id}` | Edit a requirement |
| POST | `/requirements/{id}/status` | open/paused/closed transitions |
| POST | `/requirements/{id}/matches/recompute` | Recompute deterministic matches |
| GET | `/matches` | Paged matches for the organisation |
| POST | `/matches/{id}/status` | recommended/in_review/accepted/rejected |
| GET | `/inquiries/{id}` | Inquiry detail with history |
| GET | `/exchanges/{id}` | Exchange detail with shipments, history, allowed transitions |
| POST | `/exchanges/{id}/transition` | Documented state machine (idempotent) |
| POST | `/exchanges/{id}/shipments` | Add a shipment |
| PATCH | `/shipments/{id}` | Update shipment details |
| POST | `/shipments/{id}/transition` | Shipment state machine (idempotent) |
| GET | `/exchanges/{id}/traceability` | Paged chain of custody |
| POST | `/exchanges/{id}/traceability/{event_id}/corrections` | Append a correction |

## Phase 08: intelligence APIs

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/requirements/{id}/alternatives` | Suggestions with missing evidence and required checks |
| GET | `/alternatives` | Curated mappings (approved, not suppressed) |
| POST | `/alternatives` | Curate a mapping (owner/admin) |
| PATCH | `/alternatives/{id}` | Approve or suppress (owner/admin) |
| GET/POST | `/documents/{id}/extraction`, `/extraction/runs`, `/extraction/text` | Extraction with provenance |
| POST | `/documents/{id}/extraction/review` | Mandatory human review/corrections |
| POST | `/assistant/ask` | Permission-filtered RAG answer with citations |
| POST | `/logistics/estimates` | Provider route or labelled approximation |
| GET | `/logistics/consolidation-suggestions` | Advisory shipment grouping |

AI output is decision support only. See `docs/AI_FEATURES.md`.

## Health

| Method | Path | Behaviour |
| --- | --- | --- |
| GET | `/health` | Liveness: `{status, service, version, environment}` |
| GET | `/ready` | Checks database (`200`) or returns `503` with `components.database.status = "error"`; reports storage as `ok`/`not_configured` and auth mode. Never exposes DSNs or secrets |

## Local development tokens

With `AUTH_MODE=dev`:

```bash
python scripts/mint_dev_token.py --subject dev:owner --email dev@reloop.local
```

Use the printed token as `Authorization: Bearer …`. This mode is rejected
outside `local`/`test`, and production requires Supabase verification.

## Phase 09: full-stack integration additions

The frontend consumes the Phase 07 envelope/paging contract directly (the older
bare-array note under "Conventions" is superseded by that section).

### Development sign-in

`POST /auth/dev-token` exists only when `AUTH_MODE=dev` (rejected outside
`local`/`test`). It mints a short-lived HS256 token whose subject is
`dev:<email>`:

```json
{"email": "buyer@example.com"}
```

Response: `{access_token, token_type, expires_in, subject}`. The React client uses
this when `VITE_AUTH_MODE=dev`; production still verifies Supabase JWTs and never
exposes this route.

### Document content upload for local storage

`STORAGE_BACKEND=local` is accepted only outside production. It writes objects
under `STORAGE_LOCAL_PATH` and returns a rewrite URL instead of a cloud pre-sign:

| Method | Path | Notes |
| --- | --- | --- |
| PUT | `/documents/{document_id}/content` | Authenticated, tenant-scoped upload of the exact registered size/type; `409` if a different payload was already stored |

The frontend uploads to the URL returned by `POST /documents/upload-url`, so the
same flow works against S3/R2 pre-signed URLs or local staging storage.

### Verification review

`POST /organisations/{organisation_id}/verification-review` is an operations-only
capability gated by `PLATFORM_REVIEWER_SUBJECTS`; there is intentionally no
product UI for it. The staging E2E suite uses it to verify the synthetic supplier
before publishing a listing, mirroring the real operations runbook.
