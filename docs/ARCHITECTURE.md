# Architecture

ReLoop is a two-tier web application: a static single-page frontend and a
stateless JSON API backed by PostgreSQL and private object storage. No server
process holds session state, so the API can be scaled horizontally or replaced
during a deploy without draining users.

## Components

```mermaid
flowchart LR
  subgraph Client["Browser"]
    SPA["React 19 SPA<br/>Vite build, client routing"]
  end

  subgraph Edge["Edge / hosting"]
    CDN["Static host + CDN<br/>HTTPS, SPA fallback, cache & security headers"]
  end

  subgraph Service["API container"]
    MW["Middleware chain<br/>CORS · security headers · request id · rate limit · envelope"]
    APP["FastAPI routers<br/>auth · identity · catalog · inventory · commerce ·<br/>requirements · logistics · impact · assistant"]
    SVC["Services + repositories<br/>authorisation, state machines, tenancy"]
  end

  DB[("PostgreSQL<br/>25 tables, Alembic migrations")]
  AUTH["Supabase Auth<br/>JWT issuer"]
  STORE[("Private object storage<br/>signed URLs")]
  AI["AI provider<br/>optional, server-side key"]
  ROUTE["Routing provider<br/>OSRM, optional"]

  SPA -->|HTTPS| CDN
  CDN -->|static assets| SPA
  SPA -->|"Bearer JWT + X-Organisation-Id"| MW
  SPA -.->|"password / refresh grant"| AUTH
  MW --> APP --> SVC
  SVC --> DB
  SVC --> STORE
  SVC --> AI
  SVC --> ROUTE
  APP -->|"JWKS or shared secret"| AUTH
```

| Component | Responsibility | Source |
| --- | --- | --- |
| SPA | Rendering, routing, session storage, optimistic UI, error/empty/loading states | `src/` |
| Static host | HTTPS, SPA rewrite to `index.html`, immutable asset caching, security headers | `vercel.json` or `netlify.toml` |
| API | Authentication, authorisation, tenancy, business rules, persistence | `backend/app/` |
| PostgreSQL | System of record; append-only traceability with a DB trigger | `backend/app/models`, `backend/migrations` |
| Supabase Auth | Issues user JWTs; the API verifies them, it does not issue them in production | external |
| Object storage | Private evidence documents; upload/download via short-lived signed URLs | `backend/app/integrations/storage.py` |
| AI / routing | Decision support only, behind server-side provider seams; disabled by default | `backend/app/integrations` |

## Request lifecycle

Middleware is registered so that the order below is outermost to innermost
(`backend/app/main.py`):

1. **CORS** — only the exact origins in `ALLOWED_ORIGINS`; credentials allowed,
   so a wildcard is rejected at startup outside local/test.
2. **Security headers** — `nosniff`, `DENY` framing, no-referrer,
   permissions policy, `Cache-Control: no-store` on `/api/*`, HSTS in production.
3. **Request context** — validates or mints `X-Request-ID`, binds it to the log
   context, emits one structured access log line, returns the header.
4. **Rate limit** — fixed one-minute window per client address; `/health`,
   `/ready` and `/openapi.json` are exempt; 429 responses use the standard error
   envelope and carry `Retry-After`.
5. **Success envelope** — wraps 2xx `/api/v1` JSON as
   `{success, data, meta.request_id}`; error handlers already emit
   `{success:false, error}`.

## Identity, roles and tenancy

- The API verifies each JWT itself (signature, issuer, audience, expiry) using
  Supabase JWKS (asymmetric) or the legacy HS256 project secret.
- The verified `sub` maps to a local `users` row, created on first sight.
- Organisation scope comes from `X-Organisation-Id`, defaulting to the caller's
  first active membership. Membership and role are re-read on every request, so
  revocation is immediate.
- Cross-tenant access returns **404**, not 403, so existence is not leaked.
  Path IDs must match the resolved tenant, so a spoofed header cannot redirect a
  write.
- Roles: `owner`, `admin`, `member`, `viewer`. Organisation verification review
  is an operations-only endpoint gated by `PLATFORM_REVIEWER_SUBJECTS`; it is not
  a product role and has no UI.

## Data and state

- Exact business quantities are `numeric` and serialise as strings, never floats.
- UUID primary keys; UTC timestamps; soft delete on mutable records; exchanges,
  shipments, traceability and impact records are retained.
- Traceability is append-only at ORM level and enforced by the
  `trg_traceability_immutable` trigger created in the initial migration.
- Exchange and shipment transitions are whitelisted state machines with
  side-specific permissions; reject/cancel require a reason.
- Schema detail: [backend/docs/ER_DIAGRAM.md](../backend/docs/ER_DIAGRAM.md) and
  [backend/docs/SCHEMA.md](../backend/docs/SCHEMA.md).

## Environments

| Environment | Frontend | API | Database | Auth | Storage | Purpose |
| --- | --- | --- | --- | --- | --- | --- |
| local | Vite dev server | uvicorn, reload | local PostgreSQL | dev tokens | local filesystem | development |
| test | — | TestClient | in-memory SQLite | dev verifier | disabled | unit/integration |
| staging | static host preview | container, production-shaped | managed PostgreSQL | Supabase (staging project) | private bucket | acceptance |
| production | static host | container | managed PostgreSQL | Supabase (production project) | private bucket | live |

Staging and production never share a Supabase project, database, bucket or
secret. Configuration is environment-driven and validated at import time
(`backend/app/core/config.py`): a missing or unsafe value stops the process
instead of serving requests with defaults.

## Trust boundaries and private data

| Data | Exposure |
| --- | --- |
| Access/refresh tokens | Browser session storage only; never logged, never in URLs |
| Document contents | Private bucket, short-lived signed URLs, tenant-scoped |
| AI provider key | Server environment only |
| Database credentials | API environment only; never in the frontend bundle |
| Logs | Request id, method, path, status, duration; no query strings, tokens or bodies |

The frontend bundle is public by definition. Only `VITE_*` variables reach it,
and they hold the API base URL, the auth mode and Supabase's public anon key.

## Scaling notes

- The API is stateless apart from the in-process rate-limit counters. With more
  than one instance each enforces its own budget, so the effective limit is
  `instances x RATE_LIMIT_PER_MINUTE`; move to a shared limiter (Redis) when
  that matters.
- Database pool sizing is `DB_POOL_SIZE + DB_MAX_OVERFLOW` per instance; keep
  `instances x pool` below the managed database connection limit.
- `STORAGE_BACKEND=local` is rejected outside local/test, so containers hold no
  user data on their own filesystem.
