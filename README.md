# ReLoop Belagavi

Circular-materials marketplace for industrial by-products: suppliers list
recoverable material, buyers post requirements, and both sides negotiate,
exchange, ship and trace material through to verified diversion.

The project ships as a React/Vite single-page app and a FastAPI/PostgreSQL API.

## Repository layout

```
src/            React 19 + TypeScript frontend (Vite, Tailwind, GSAP landing)
e2e/            Playwright supplier -> buyer journeys
backend/        FastAPI service, SQLAlchemy models, Alembic migrations, tests
docs/           contract matrix, staging and production handover documentation
scripts/        OpenAPI -> TypeScript type generation
.github/        CI: lint, tests, build, contract drift, migrations, E2E
```

## Local development

Prerequisites: Node 22+, Python 3.11+, PostgreSQL 16+.

```bash
# API
cd backend
python -m venv .venv
.venv/Scripts/pip install -e ".[dev]"     # POSIX: .venv/bin/pip
cp .env.example .env                       # dev auth + local database
alembic upgrade head
.venv/Scripts/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Web (second terminal, repository root)
cp .env.example .env
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. The API docs are at
<http://127.0.0.1:8000/docs>. Local sign-in uses the dev auth driver
(`VITE_AUTH_MODE=dev`, `AUTH_MODE=dev`); no password is required and tokens are
minted by the API. Supabase is used in staging and production.

## Checks

```bash
cd backend && ruff check app tests scripts && pytest
npm run typecheck && npm test && npm run build
npx playwright test        # real API + real UI, requires PostgreSQL
```

Regenerate the committed API contract after a backend schema change:

```bash
cd backend && python scripts/export_openapi.py && cd .. && npm run types:api
```

## Documentation

| Document | Purpose |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, data flow, tenancy and trust boundaries |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Environments, secrets, first deploy, migrations, rollback |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Monitoring, alerting, backups, restore, incident response |
| [docs/HANDOVER.md](docs/HANDOVER.md) | Ownership transfer checklist and live walkthrough |
| [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) | What is verified, what is blocked, known limitations |
| [docs/CONTRACT_MATRIX.md](docs/CONTRACT_MATRIX.md) | Frontend page -> API endpoints and states |
| [docs/STAGING_REPORT.md](docs/STAGING_REPORT.md) | Phase 09 staging gate results |
| [backend/docs/API_CONTRACT.md](backend/docs/API_CONTRACT.md) | Request/response contract per endpoint |
| [backend/docs/ER_DIAGRAM.md](backend/docs/ER_DIAGRAM.md) | Entity relationship diagram and schema notes |
| [backend/docs/Reloop-API.postman_collection.json](backend/docs/Reloop-API.postman_collection.json) | Importable API collection |

## Status

Staging was validated end to end (see the staging report). Production
deployment is **prepared but not executed**: it requires the project owner's
hosting/provider decisions, accounts and credentials. The readiness report
lists exactly what remains.
