# ReLoop Handover Package

## Executive Summary

**Project:** ReLoop Belagavi - Circular Materials Marketplace
**Version:** 0.6.0
**Date:** 2026-12-08
**Status:** Production-ready backend (Phases 06-10 complete); Frontend fully integrated (Phase 09 complete)

### What's Delivered

| Component | Status | Location |
|-----------|--------|----------|
| Backend API (FastAPI + PostgreSQL) | ✅ Complete | `backend/` |
| Database Schema (19 tables, migrations) | ✅ Complete | `backend/migrations/`, `backend/docs/SCHEMA.md` |
| ER Diagram | ✅ Complete | `backend/docs/ER_DIAGRAM.md` |
| API Contract (OpenAPI + Postman) | ✅ Complete | `backend/openapi.json`, `backend/docs/API_CONTRACT.md`, `backend/docs/Reloop-API.postman_collection.json` |
| Frontend (React + Vite + Tailwind) | ✅ Complete | `src/` |
| Frontend-Backend Integration | ✅ Complete | All pages use real API |
| E2E Tests (Playwright) | ✅ Complete | `e2e/` |
| CI/CD (GitHub Actions) | ✅ Complete | `.github/workflows/` |
| Staging Deployment Config | ✅ Complete | `backend/docker-compose.staging.yml`, `backend/.env.staging.example` |
| Production Deployment Config | ✅ Complete | `backend/docker-compose.prod.yml`, `backend/Dockerfile.prod`, `backend/.env.production.example` |
| Observability (Prometheus metrics, alerting) | ✅ Complete | `backend/app/core/metrics.py`, `backend/docs/ALERTING.md` |
| Operations Guide | ✅ Complete | `backend/docs/OPERATIONS.md` |
| Deployment Guide | ✅ Complete | `backend/docs/DEPLOYMENT.md` |
| Security Hardening | ✅ Complete | `backend/docs/SECURITY.md` |
| Backup/Restore Scripts | ✅ Complete | `backend/scripts/backup_database.py`, `backend/scripts/restore_database.py` |
| Release Preflight | ✅ Complete | `backend/scripts/release_preflight.py` |

---

## Access Information (Fill In)

| System | URL | Credentials |
|--------|-----|-------------|
| Production Frontend | https://reloop.example | Vercel/Netlify dashboard |
| Production API | https://api.reloop.example | SSH to VM / Render dashboard |
| Production Database | (managed) | Cloud provider console |
| Supabase Auth (Prod) | https://supabase.com/dashboard/project/... | Supabase account |
| Supabase Storage (Prod) | Same project | Same |
| Staging Frontend | https://staging.reloop.example | Vercel/Netlify preview |
| Staging API | https://staging-api.reloop.example | SSH to staging VM |
| GitHub Repository | https://github.com/Prathamwadiyar/MFB | GitHub |
| Monitoring (Grafana) | | |
| Alerting (Alertmanager/Slack) | | |

---

## Quick Start (Local Development)

```bash
# Backend
cd backend
cp .env.example .env
# Edit .env with local DATABASE_URL (PostgreSQL) or use Docker Compose
docker compose up --build
# API at http://127.0.0.1:8000
# Docs at http://127.0.0.1:8000/docs

# Create dev token
python scripts/mint_dev_token.py --subject dev:owner --email dev@reloop.local

# Frontend (separate terminal)
cd ..
npm ci
npm run dev
# Frontend at http://127.0.0.1:5173
```

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              RELOOP SYSTEM                                    │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  FRONTEND (React 19, Vite, Tailwind)                                        │
│  ├── Landing: Marketing, Auth dialogs                                       │
│  ├── Auth: Login, Sign-up, Forgot Password, Onboarding (6 steps)           │
│  └── App (protected):                                                       │
│      ├── Dashboard: KPIs, matches, activity, marketplace preview           │
│      ├── Inventory: CRUD, draft listings, publish, document upload         │
│      ├── Marketplace: Search, filters, pagination, inquiry dialog          │
│      ├── Matches: Requirements, deterministic matching, explanations       │
│      ├── Verification: Document upload, extraction, human review           │
│      ├── Exchanges: Inquiries, state machine, shipments, audit history     │
│      ├── Logistics: Route estimates, consolidation suggestions             │
│      ├── Traceability: Append-only event timeline, corrections             │
│      ├── Impact: Measured diverted volume, CO2e (sourced factors only)     │
│      ├── Assistant: RAG chat, evidence-backed, degraded fallback           │
│      ├── Settings: Org details, members, roles, audit history              │
│      └── Profile: User details, memberships, sign-out                      │
│                                                                              │
│  BACKEND (FastAPI, Python 3.13, PostgreSQL 16)                             │
│  ├── /api/v1 Endpoints:                                                     │
│  │   ├── Identity: /me, /organisations, /members, /audit-events           │
│  │   ├── Catalog: /catalog/categories, /catalog/materials                  │
│  │   ├── Inventory: /inventory (CRUD, archive)                             │
│  │   ├── Listings: /listings (CRUD, publish, archive, inquire)            │
│  │   ├── Requirements: /requirements (CRUD, status, matches, recompute)   │
│  │   ├── Matches: /matches, /matches/{id}/status                           │
│  │   ├── Inquiries: /inquiries (list, detail, status)                     │
│  │   ├── Exchanges: /exchanges (CRUD, transition, shipments)              │
│  │   ├── Shipments: /shipments (list, update, transition)                 │
│  │   ├── Traceability: /traceability, /exchanges/{id}/traceability        │
│  │   ├── Impact: /impact/summary, /impact/records                          │
│  │   ├── Documents: /documents (list, upload-url, extraction, review)     │
│  │   ├── Assistant: /assistant/ask (RAG)                                   │
│  │   ├── Logistics: /logistics/estimates, /logistics/consolidation        │
│  │   └── Alternatives: /alternatives, /requirements/{id}/alternatives     │
│  ├── Health: /health (liveness), /ready (readiness + deps)                 │
│  ├── Metrics: /metrics (Prometheus)                                         │
│  └── Auth: Supabase JWT verification + local dev tokens                    │
│                                                                              │
│  DATABASE (19 Tables)                                                       │
│  ├── Identity: users, organisations, organisation_members, org_material_interests │
│  ├── Catalog: material_categories, materials                               │
│  ├── Inventory/Marketplace: inventory_items, listings, material_documents  │
│  ├── Requirements/Matching: buyer_requirements, material_matches           │
│  ├── Commerce: inquiries, exchanges, shipments                             │
│  ├── Audit/Impact: traceability_events, impact_records                     │
│  └── AI: ai_conversations, ai_messages, document_extraction_runs           │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Key Technical Decisions

| Area | Decision | Rationale |
|------|----------|-----------|
| **Quantities** | `numeric(18,4)` + explicit unit enum | No float precision issues; audit-compliant |
| **Soft Delete** | `deleted_at` on mutable; history immutable | Preserves exchange/traceability integrity |
| **Auth** | Supabase JWT + local dev mode | No password storage; dev-friendly |
| **Tenancy** | `X-Organisation-Id` header + membership re-check | Immediate revocation; no cross-tenant leaks |
| **Matching** | Hard filters + weighted ranking (v1) | Explainable, deterministic, reproducible |
| **AI** | Decision support only; org-scoped RAG | Safety; no cross-tenant data; degraded fallback |
| **Traceability** | Append-only + corrections (DB trigger) | Regulatory compliance; immutable chain |
| **Impact** | Measured only; CO2e with sourced factors | No invented numbers; methodology transparency |
| **State Machines** | Server-enforced whitelisted transitions | Consistency; audit trail on every change |
| **Idempotency** | `Idempotency-Key` header on mutating endpoints | Safe retries; duplicate prevention |

---

## API Contract Highlights

### Response Envelope (Phase 07+)
```json
// Success
{"success": true, "data": {...}, "meta": {"request_id": "..."}}

// Error
{"success": false, "error": {"code": "VALIDATION_ERROR", "message": "...", "details": [...], "context": {...}, "request_id": "..."}, "meta": {"request_id": "..."}}
```

### Pagination
```
?page=1&page_size=20 (max 100)
?sort=field or ?sort=-field
Response: {items, page, page_size, total, pages, has_next}
```

### Auth Headers
```
Authorization: Bearer <token>
X-Organisation-Id: <uuid>  # optional, defaults to first active membership
Idempotency-Key: <uuid>    # required for retry-prone mutations
```

### Error Codes
`missing_token`, `invalid_token`, `token_expired`, `forbidden`, `not_found`, `conflict`, `validation_error`, `invalid_status_transition`, `insufficient_quantity`, `last_owner`, `storage_not_configured`, `rate_limited`, `ai_budget_exhausted`, `internal_error`

---

## Database Schema Quick Reference

### Core Tables
| Table | Purpose | Key Fields |
|-------|---------|------------|
| `users` | Auth subjects | `auth_subject` (UK), `email` (UK), `status` |
| `organisations` | Tenants | `slug` (UK), `verification_status`, `org_role` |
| `organisation_members` | AuthZ source | `role` (owner/admin/member/viewer), `status` |
| `inventory_items` | Material streams | `quantity`, `quantity_reserved`, `unit_code`, `properties` |
| `listings` | Marketplace offers | `status` (draft/active/pending_verification/...), `visibility` |
| `buyer_requirements` | Buy-side needs | `quantity_min/max`, `required_properties`, `max_distance_km` |
| `material_matches` | Scored candidates | `score`, `explanation`, `factors`, `property_comparison`, `missing_evidence` |
| `inquiries` | Buyer→Supplier messages | `requested_quantity`, `status` |
| `exchanges` | Agreed transactions | `quantity`, `status` (requested→accepted→confirmed→in_transit→delivered→completed) |
| `shipments` | Physical transport | `status` (scheduled→in_transit→delivered), `evidence_document_id` |
| `traceability_events` | Append-only history | `event_type`, `title`, `detail`, `payload`, `corrects_event_id` |
| `impact_records` | Measured metrics | `diverted_quantity`, `co2e_avoided_kg`, `methodology_version`, `confidence` |

---

## Common Operations

### Create Local Dev Token
```bash
cd backend
python scripts/mint_dev_token.py --subject dev:owner --email dev@reloop.local
# Use token as: Authorization: Bearer <token>
```

### Run Migrations
```bash
cd backend
alembic upgrade head          # Apply
alembic revision --autogenerate -m "description"  # Generate
alembic downgrade -1          # Rollback one
```

### Seed Demo Data
```bash
cd backend
python scripts/seed_demo.py --yes  # Only works in local/test
```

### Backup Database
```bash
cd backend
python scripts/backup_database.py --out-dir ../backups --label pre-release
# Creates reloop-20260115T143000Z-pre-release.dump + .sha256
```

### Restore Database (⚠️ DESTRUCTIVE)
```bash
cd backend
python scripts/restore_database.py --file ../backups/reloop-....dump --confirm reloop
# Safe pattern: restore to NEW database, test, then switch
```

### Release Preflight
```bash
cd backend
python scripts/release_preflight.py
# Must pass before any production deployment
```

### Run Tests
```bash
# Backend
cd backend && pytest -v

# Frontend
npm run typecheck && npm test && npm run build

# E2E
npx playwright test
```

---

## Staging Deployment

```bash
# On staging server
cd /opt/reloop-staging
cp .env.staging.example .env.staging
# Fill in staging Supabase values (SEPARATE PROJECT from production)
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build

# Verify
curl -sf https://staging-api.reloop.example/health
curl -sf https://staging-api.reloop.example/ready
```

---

## Production Deployment

### Prerequisites
- Managed PostgreSQL with backups + PITR
- Supabase Auth project (production)
- Supabase Storage bucket + policies
- Domain with TLS
- Reverse proxy (Caddy/Nginx) or Render/ECS

### Deploy
```bash
# On production server
cd /opt/reloop-production
cp .env.production.example .env.production
# Fill in ALL production values (use secret manager!)
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# Or via GitHub Actions: Actions → Deploy Production → enter tag → type DEPLOY
```

### Verify
```bash
curl -sf https://api.reloop.example/health | jq '.status'
curl -sf https://api.reloop.example/ready | jq '.components.database.status'
```

---

## Monitoring & Alerting

### Key Metrics to Watch
| Metric | Healthy | Alert Threshold |
|--------|---------|-----------------|
| API p95 latency | < 500ms | > 2s |
| Error rate (5xx) | < 0.1% | > 5% |
| Rate limit hits | 0 | > 10% of requests |
| DB pool usage | < 50% | > 90% |
| AI daily budget | > 50% | < 1000 tokens |
| Backup age | < 24h | > 26h |

### Prometheus Endpoint
```
GET https://api.reloop.example/metrics
```

### Key Alerts (see `backend/docs/ALERTING.md`)
- **Critical**: API down, DB unavailable, high 5xx rate, AI budget exhausted, backup failed
- **Warning**: High latency, rate limiting, AI latency/errors, disk/memory pressure

---

## Incident Response Quick Reference

| Symptom | First Action |
|---------|--------------|
| API returns 5xx | Check `docker logs reloop-api`; restart container |
| `/ready` shows DB error | Check managed DB status; restart API to clear pool |
| High latency | Check DB slow queries; check AI provider status |
| Rate limited (429) | Check for abusive IP; increase `RATE_LIMIT_PER_MINUTE` |
| AI budget exhausted | Wait for daily reset or increase `AI_DAILY_TOKEN_BUDGET` |
| Backup missing | Run `backup_database.py` manually; check disk space |

### Rollback
```bash
cd /opt/reloop-production
sed -i "s|IMAGE_TAG=.*|IMAGE_TAG=previous-working-tag|" .env.production
docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```

---

## Security Checklist (Production)

- [ ] All secrets in platform secret manager (not `.env` files on disk)
- [ ] `AUTH_MODE=supabase` with production project
- [ ] `ALLOWED_ORIGINS` exact HTTPS origins only
- [ ] `RATE_LIMIT_PER_MINUTE >= 30`
- [ ] `SECURITY_HEADERS_ENABLED=true`, `HSTS_MAX_AGE_SECONDS=31536000`
- [ ] `TRUST_PROXY_HEADERS=true` behind load balancer
- [ ] `STORAGE_BACKEND=supabase` with `SUPABASE_SERVICE_ROLE_KEY`
- [ ] `AI_PROVIDER` configured with budget limits
- [ ] Database: automated backups + PITR enabled
- [ ] TLS terminated at reverse proxy; `sslmode=require` in DB URL
- [ ] Non-root containers; resource limits set
- [ ] Dependabot/security scanning enabled in CI

---

## Third-Party Dependencies & Costs

| Service | Purpose | Cost Model | Configuration |
|---------|---------|------------|---------------|
| **Supabase** | Auth, Database, Storage | Per project + usage | Production + Staging projects |
| **OpenAI / AI Provider** | Embeddings, Chat | Per token | `AI_DAILY_TOKEN_BUDGET` limits cost |
| **OSRM** | Road routing | Self-hosted or free tier | `ROUTING_PROVIDER=openstreetmap` |
| **Vercel/Netlify** | Frontend hosting | Per seat/bandwidth | Connected to main branch |
| **Cloud Provider** | VM/Container/DB | Per instance | VM for API, Managed PostgreSQL |
| **Monitoring** | Grafana/Alerting | Per series/alert | Self-hosted or SaaS |

---

## Known Limitations & Future Work

| Area | Limitation | Planned |
|------|------------|---------|
| **Pricing/Currency** | Not implemented; `terms` stored as JSON | Phase 11+ |
| **Notifications** | No email/push/webhook system | Phase 11+ |
| **Background Jobs** | `tasks/` module exists but not wired | Phase 11+ |
| **OCR/PDF Extraction** | Text-only; PDF/image OCR not implemented | When needed |
| **PostGIS** | Not enabled; using `numeric(9,6)` coords | When proximity search needed |
| **Multi-currency** | Single org currency assumed | When international |
| **Mobile App** | Web only; PWA possible | Future |

---

## Support Contacts

| Role | Name | Email/Slack | Responsibility |
|------|------|-------------|----------------|
| Platform Owner | | | Business decisions, prioritization |
| Backend Lead | | | API, database, infrastructure |
| Frontend Lead | | | UI, integration, UX |
| DevOps / SRE | | | Deployments, monitoring, scaling |
| Security Officer | | | Incidents, compliance, audits |

---

## Repository Structure

```
MFB/
├── backend/                    # FastAPI application
│   ├── app/
│   │   ├── api/               # Routes (health + v1)
│   │   ├── core/              # Config, DB, security, logging, metrics
│   │   ├── models/            # SQLAlchemy models
│   │   ├── schemas/           # Pydantic request/response
│   │   ├── services/          # Business logic
│   │   ├── repositories/      # Data access
│   │   ├── integrations/      # Storage, AI, Logistics
│   │   └── tasks/             # Background jobs (future)
│   ├── migrations/            # Alembic migrations
│   ├── tests/                 # Pytest suite
│   ├── scripts/               # Ops scripts (seed, backup, preflight)
│   ├── docs/                  # Architecture, contracts, ops
│   ├── docker-compose*.yml    # Local, staging, production
│   ├── Dockerfile*            # Dev + production
│   └── pyproject.toml
├── src/                       # React frontend
│   ├── features/              # Pages by domain
│   ├── components/            # Shared UI components
│   ├── services/              # API client, auth, session
│   ├── hooks/                 # React hooks
│   ├── store/                 # Zustand stores
│   └── types/                 # TypeScript types (generated + manual)
├── e2e/                       # Playwright tests
├── .github/workflows/         # CI/CD
├── vercel.json / netlify.toml # Frontend deploy config
└── package.json
```

---

## Sign-Off

By signing below, the receiving team acknowledges receipt of all deliverables listed above and accepts operational responsibility for the ReLoop system.

| Role | Name | Signature | Date |
|------|------|-----------|------|
| Platform Owner | | | |
| Backend Lead | | | |
| Frontend Lead | | | |
| DevOps Lead | | | |
| Security Officer | | | |

---

## Appendix: Key Files Reference

| File | Purpose |
|------|---------|
| `backend/docs/FRONTEND_REQUIREMENTS_MAP.md` | Frontend audit → backend requirements |
| `backend/docs/ER_DIAGRAM.md` | Mermaid ER diagram |
| `backend/docs/SCHEMA.md` | Database schema documentation |
| `backend/docs/API_CONTRACT.md` | Complete API reference |
| `backend/docs/AI_FEATURES.md` | AI capabilities & guarantees |
| `backend/docs/STATE_MACHINE.md` | Exchange/shipment/requirement state machines |
| `backend/docs/OPERATIONS.md` | Incident response, backup/restore, maintenance |
| `backend/docs/DEPLOYMENT.md` | Deployment architecture & procedures |
| `backend/docs/SECURITY.md` | Security hardening checklist |
| `backend/docs/ALERTING.md` | Prometheus alerting rules |
| `backend/openapi.json` | Machine-readable API spec |
| `backend/docs/Reloop-API.postman_collection.json` | Postman collection for testing |
| `backend/scripts/release_preflight.py` | Pre-deployment validation |
| `backend/scripts/backup_database.py` | Verified pg_dump backup |
| `backend/scripts/restore_database.py` | Checksum-verified restore |
| `backend/scripts/seed_demo.py` | Local demo data (idempotent) |
| `backend/scripts/mint_dev_token.py` | Local development tokens |