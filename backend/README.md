# ReLoop Backend — Phase 06

FastAPI + PostgreSQL service for ReLoop Belagavi. The schema and endpoints were
derived from the implemented frontend (audit in
[`docs/FRONTEND_REQUIREMENTS_MAP.md`](docs/FRONTEND_REQUIREMENTS_MAP.md)), not
from generic boilerplate.

## Stack

| Concern | Choice |
| --- | --- |
| Runtime | Python 3.11+ (verified on 3.13), FastAPI, Uvicorn |
| Database | PostgreSQL 16+ via SQLAlchemy 2.x + Alembic |
| Validation | Pydantic v2 / pydantic-settings |
| Identity | Supabase Auth JWTs (HS256 secret or JWKS) or local dev tokens |
| Storage | Private Supabase Storage bucket with short-lived signed upload URLs |
| Tests | Pytest + FastAPI TestClient (SQLite in-memory per test) |
| Local infra | Docker Compose (PostgreSQL + API) |

PostGIS is deliberately **not** enabled yet: the frontend filters by category,
text and a stored `distance_km`, so plain `numeric(9,6)` coordinates are enough.
Adopting PostGIS is documented as the change to make when proximity search or
service areas become real requirements.

## Layout

```
backend/
  app/
    main.py            app factory, middleware, error handlers
    core/              settings, db, security, logging, errors
    api/               health probes + v1 routers and dependencies
    models/            SQLAlchemy models (one module per domain)
    schemas/           Pydantic request/response models
    services/          authorisation, inventory, commerce, impact, ...
    repositories/      tenant-aware data access
    integrations/      storage + AI provider seams
    tasks/             reserved for background jobs (not wired in Phase 06)
  migrations/          Alembic environment + initial schema
  tests/               config, health, tokens, isolation, workflows
  scripts/             demo seed, dev-token minting
  docs/                requirements map, ER diagram, schema, API contract
```

## Local quick start

Prerequisites: Python 3.11+, a PostgreSQL 16+ server, and (optionally) Docker.

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    POSIX: source .venv/bin/activate
pip install -e ".[dev]"

cp .env.example .env          # adjust DATABASE_URL if needed
alembic upgrade head          # creates the schema from scratch
python scripts/seed_demo.py --yes   # optional, local-only demo rows
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open:

* API docs — http://127.0.0.1:8000/docs
* OpenAPI JSON — http://127.0.0.1:8000/openapi.json
* Liveness — http://127.0.0.1:8000/health
* Readiness — http://127.0.0.1:8000/ready

Create a local token and call an endpoint:

```bash
TOKEN=$(python scripts/mint_dev_token.py --subject dev:owner --email dev@reloop.local)
curl -s http://127.0.0.1:8000/api/v1/me -H "Authorization: Bearer $TOKEN"
```

### Docker Compose

```bash
cd backend
docker compose up --build
```

Compose starts PostgreSQL, waits for its health check, runs `alembic upgrade
head`, then serves the API on <http://127.0.0.1:8000>. Override any value from
`.env` (for example `AUTH_MODE`, `SUPABASE_URL`, `DEV_AUTH_SECRET`). The API
container runs as a non-root user.

## Configuration

All settings live in `app/core/config.py` and every variable is documented in
[`.env.example`](.env.example). Validation is fail-fast:

* `AUTH_MODE=supabase` requires `SUPABASE_URL` (JWKS) or `SUPABASE_JWT_SECRET`.
* `AUTH_MODE=dev` requires a 32+ character `DEV_AUTH_SECRET` and is rejected
  outside `local`/`test`.
* Staging/production reject dev mode, wildcard CORS, SQLite and `DEBUG=true`.

Secrets (`SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `DEV_AUTH_SECRET`)
are `SecretStr`s and are never logged or returned by readiness.

## Authentication and tenancy

1. The API verifies each bearer token itself: signature, issuer, audience,
   expiry and required claims (`exp`, `sub`, `aud`). Supabase mode supports
   asymmetric JWKS (`RS256`/`ES256`) and the legacy HS256 project secret.
2. The verified `sub` is mapped to a local `users` row, created on first sight.
   Unverified emails are stored under `<sub>@users.invalid` so a token can never
   claim someone else's address.
3. Organisation scope comes from the `X-Organisation-Id` header, defaulting to
   the caller's first active membership. Membership and role are re-read from
   `organisation_members` on **every** request, so revocation is immediate.
4. A caller cannot reach another tenant even with a valid token: cross-tenant
   reads return `404`, not `403`, to avoid leaking existence. Path ids must match
   the resolved tenant, so a spoofed header cannot redirect a write.

Roles: `owner`, `admin`, `member`, `viewer`. Owners/admins manage the
organisation; viewers cannot submit inquiries. A user may hold memberships in
several organisations, matching the workspace switcher in the frontend.

## API surface

`/api/v1` (full contract in [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md)):

* `GET /me`, `GET /me/organisations`
* `POST /organisations`, `GET|PATCH /organisations/{id}`, members + role changes
* `GET /catalog/categories`, `GET /catalog/materials`
* `GET|POST /inventory`, `GET|PATCH /inventory/{id}`
* `GET|POST /listings`, `GET /listings/{id}`, publish, archive, inquire
* `GET|POST /requirements`, `GET /requirements/{id}/matches`, `GET /matches`
* `GET /inquiries`, `PATCH /inquiries/{id}/status`
* `GET|POST /exchanges`, `GET /exchanges/{id}`, `POST /exchanges/{id}/status`
* `GET /shipments`, `POST /shipments/{id}/status`
* `GET /traceability`, `GET /exchanges/{id}/traceability`
* `GET /impact/summary`, `GET /impact/records`
* `GET /documents`, `POST /documents/upload-url`
* assistant conversations and messages (persistence only; no model calls)

Quantities are exact decimals and serialise as JSON **strings**; floats are
never used for business quantities.

## Database, history and retention

* UUID primary keys, `created_at`/`updated_at` (UTC), business timestamps in
  `timestamptz`, explicit units on every quantity column.
* Soft delete (`deleted_at`) on mutable records: users, organisations, inventory,
  listings, requirements, documents, conversations. Every read filters them out.
* Historical records are never deleted: exchanges, shipments, traceability
  events and impact records. Traceability is append-only at ORM level and, on
  PostgreSQL, enforced by the `trg_traceability_immutable` trigger created in
  the initial migration.
* Exchanges reserve inventory (`quantity_reserved`) and cannot exceed available
  quantity; status transitions are whitelisted (see the API contract).
* Demo data is produced only by `scripts/seed_demo.py`, is labelled `(Demo)` /
  `(Sample)`, and refuses to run outside `local`/`test`.

## Migrations

```bash
alembic upgrade head                          # apply
alembic revision --autogenerate -m "change"   # generate from model diff
alembic downgrade -1                          # roll back one revision
```

The initial revision was generated against PostgreSQL and creates all 19 tables
(catalog, identity/tenancy, inventory/listings, documents, requirements,
matches, inquiries, exchanges, shipments, traceability, impact, assistant) plus
the immutability trigger. A fresh empty database upgraded with
`alembic upgrade head` was verified during Phase 06.

## Tests

```bash
pytest             # 29 tests: config, health, tokens, isolation, workflows
ruff check app tests scripts
ruff format --check app tests scripts
```

Tests use an isolated in-memory SQLite database and the dev verifier, and cover
configuration safety, readiness behaviour, token rejection paths, organisation
isolation, listing visibility, the inventory→exchange→shipment→traceability
flow and append-only traceability.

## Operations

Release preflight, database backup/restore and the production-shaped staging
stack live in this directory. Deployment, monitoring and incident procedures
are in [`../docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md) and
[`../docs/OPERATIONS.md`](../docs/OPERATIONS.md).

```bash
python scripts/release_preflight.py
python scripts/backup_database.py --out-dir ../backups --label pre-release
python scripts/restore_database.py --file ../backups/<dump> --confirm <db-name>
```

## Known limitations / next phases

* Document uploads require `STORAGE_BACKEND=supabase` and a service-role key;
  without them the endpoint returns `503 storage_not_configured`.
* AI matching and assistant replies are decision support only (Phase 08); with
  `AI_PROVIDER=disabled` they return labelled deterministic fallbacks. See
  [`docs/AI_FEATURES.md`](docs/AI_FEATURES.md).
* No notifications, pricing/currency or background queue yet; `terms` is stored
  as JSON for later negotiation work.
