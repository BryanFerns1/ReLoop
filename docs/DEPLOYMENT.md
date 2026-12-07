# Deployment

Production deployment is a controlled, reproducible release. This document
covers environments, secrets, the first deploy, the repeatable release process,
database migrations and rollback.

Nothing here has been executed against a live provider yet: the target
hosting account, domains and Supabase projects must be confirmed by the project
owner first (see [HANDOVER.md](HANDOVER.md)). The repository-side prerequisites
are complete and verified.

## 1. Confirm the infrastructure

The defaults below reuse what the project already runs on and add the smallest
number of vendors. Change them only if the owner already has equivalent
infrastructure.

| Concern | Recommended | Alternative |
| --- | --- | --- |
| Frontend | Vercel (Vite preset, project root) | Netlify; `netlify.toml` is included |
| API | Render Web Service from `backend/Dockerfile` | Any container host with health checks |
| Database | Render/Neon managed PostgreSQL 16+ | Supabase Postgres |
| Auth | Supabase Auth (existing integration) | None — the API verifies Supabase JWTs |
| Storage | Supabase Storage, private bucket | S3-compatible with signed URLs |
| AI | Off until a key and budget are approved | Any OpenAI-compatible endpoint |
| DNS/TLS | Provider-managed HTTPS on custom domains | — |

Record the confirmed choices and the account owner in
[HANDOVER.md](HANDOVER.md) before creating resources.

## 2. Environments and secrets

Three environments, three credential sets. **Never reuse a production secret in
staging, local, CI or a chat message.**

| Variable | Where it lives | Notes |
| --- | --- | --- |
| `DATABASE_URL` | API host secret store | Managed Postgres DSN; require TLS if the provider offers it |
| `SUPABASE_URL` | API host + frontend build | Public project URL |
| `SUPABASE_JWT_SECRET` | API host secret store | Only for legacy HS256 projects; prefer JWKS |
| `SUPABASE_SERVICE_ROLE_KEY` | API host secret store | Storage signing only; never in the browser |
| `SUPABASE_AUDIENCE` | API host | Default `authenticated` |
| `ALLOWED_ORIGINS` | API host | JSON array of exact `https://` frontend origins |
| `PLATFORM_REVIEWER_SUBJECTS` | API host | JSON array of reviewer token `sub` values |
| `STORAGE_BUCKET`, `STORAGE_BACKEND=supabase` | API host | Private bucket name |
| `RATE_LIMIT_PER_MINUTE` | API host | `>= 30`; start at `240` |
| `AI_API_KEY`, `AI_PROVIDER` | API host secret store | Optional; keep `disabled` until approved |
| `VITE_API_BASE_URL` | Frontend build settings | `https://api.<domain>`, no trailing slash |
| `VITE_AUTH_MODE=supabase` | Frontend build settings | Never `dev` outside local/test |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Frontend build settings | Anon key is public; it is not a secret |

`.env.example` in the repository root and in `backend/` documents every name
with safe placeholders. Copy it, never commit the filled version.
`backend/.env.staging.example` feeds the staging compose file.

If any credential has ever been pasted into a chat, ticket, log or commit,
rotate it before production traffic. Rotate Supabase keys in the project
dashboard, database passwords in the managed database console, and AI keys at
the provider; redeploy the API afterwards.

## 3. Supabase (staging, then production)

1. Create a separate project per environment.
2. Authentication → URL configuration: set **Site URL** to the frontend origin
   and add exact redirect URLs (`https://app.<domain>/**`). No wildcards beyond
   the app origin.
3. Authentication → Providers: enable email/password. Email confirmation
   determines whether sign-up returns a session; the app already handles both
   paths.
4. Storage: create the `material-documents` bucket with **public access off**.
   Uploads are signed server-side; there is no anonymous read path.
5. Copy the project URL, anon key, service-role key and JWT settings into the
   API and frontend secret stores. The service-role key never leaves the API.
6. Apply storage lifecycle: delete unapproved/orphaned uploads after 30 days
   (bucket policy), keep evidence attached to retained exchanges.

## 4. Database

Managed PostgreSQL 16 or newer. Use a dedicated role that owns the application
schema and no more; do not use the provider's superuser in `DATABASE_URL`.

- Automated daily backups with point-in-time recovery where available.
- Connectivity over TLS (provider CA where required).
- `DB_POOL_SIZE`/`DB_MAX_OVERFLOW` per instance sized under the connection cap.
- Apply migrations with the release command below, never at request time.

Staging can run the provided compose stack instead of a managed database:

```bash
cd backend
cp .env.staging.example .env.staging     # fill with staging values
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build
curl -fsS http://127.0.0.1:8000/ready
```

This mirrors production configuration (Supabase auth, private storage, rate
limits, JSON logs) while keeping data and credentials non-production.

## 5. First API deploy (Render example)

1. New → Web Service → connect the repository.
2. Runtime **Docker**, root directory `backend`, Dockerfile `backend/Dockerfile`.
3. Health check path `/health` (liveness; it must not depend on the database).
4. Set the environment variables from section 2. `APP_ENV=production`,
   `DEBUG=false`, `LOG_JSON=true`, `TRUST_PROXY_HEADERS=true` (the platform
   proxy terminates TLS and overwrites `X-Forwarded-For`).
5. Pre-deploy command: `alembic upgrade head`. It runs once per release before
   traffic shifts. If the provider has no pre-deploy step, run the migration as
   a one-off job from the same image and image tag.
6. Deploy. Then verify:

```bash
curl -fsS https://api.<domain>/health
curl -fsS https://api.<domain>/ready
curl -sS -o /dev/null -w '%{http_code}\n' https://api.<domain>/api/v1/me   # expect 401
curl -sSI https://api.<domain>/health | grep -i strict-transport-security
```

`/ready` must report `database: ok`. A 503 there means the migration, DSN or
network is wrong — do not send traffic.

For any other container host, the contract is the same: build
`backend/Dockerfile`, inject section 2 variables, probe `/health`, run
`alembic upgrade head` once per release, and trust proxy headers only if the
platform really is the edge.

## 6. Frontend deploy

**Vercel** (repository root, framework Vite, build `npm run build`, output
`dist`) — `vercel.json` already sets the SPA rewrite, immutable asset caching
and security headers.

**Netlify** — `netlify.toml` provides the same behaviour; build `npm run build`,
publish `dist`.

Set the four `VITE_*` build variables in the host's environment settings, then
deploy. Build-time values are baked into the bundle; changing the API URL
requires a rebuild.

Verify:

- `https://app.<domain>/` loads over HTTPS with no mixed content.
- Direct load of a deep link (for example `/app/marketplace`) returns the app,
  not a host 404 (SPA fallback).
- Response headers contain `Content-Security-Policy`, `X-Frame-Options: DENY`
  and `Strict-Transport-Security`.
- The browser console shows no CSP violations and no requests to
  `http://` origins.

Tighten the CSP `connect-src` from `https:` to the confirmed API origin once the
domain is fixed; keep `'unsafe-inline'` for scripts because `index.html` applies
the stored theme before first paint.

## 7. Release process

Every release follows the same path:

1. **CI green on the pull request** — backend lint and tests,
   migrations apply/rollback, frontend typecheck/tests/build, committed
   contract check, E2E journeys (`.github/workflows/ci.yml`).
2. **Back up before risky schema changes** —
   `python scripts/backup_database.py --out-dir ../backups --label pre-release`
   from `backend/`, with the production DSN. Record size and checksum.
3. **Deploy staging** from the release commit. Run
   `python scripts/release_preflight.py` against staging, then the acceptance
   walkthrough in [HANDOVER.md](HANDOVER.md).
4. **Owner sign-off** on staging. Record who approved and when.
5. **Production**: run preflight with `--allow-pending`, apply migrations
   (`alembic upgrade head`), deploy the image, confirm `/ready`, then run the
   production smoke checklist (section 9).
6. **Announce** the release with version, commit and time in the operations log.

Migration policy:

- Prefer **backward-compatible, expand/contract** changes so the previous and
  new application versions can run during the switch: add nullable columns and
  backfill first, switch reads, drop old columns in a later release.
- `alembic upgrade head` is the only approved migration command in a release.
- Autogenerate is a draft; review every migration for locking and data loss
  before committing. CI applies and rolls back the full chain on PostgreSQL.
- Never edit an applied migration; add a new revision.

## 8. Rollback

**Application (preferred).** Redeploy the previous image tag or the previous
deployment in the provider. The API is stateless, so this is fast and safe as
long as the schema is backward compatible (why expand/contract is required).

**Database.** Do not assume `alembic downgrade` is safe: it can drop columns and
data. In order of preference:

1. Fix forward with a new migration.
2. Restore the pre-release backup into a new database, verify with preflight and
   a smoke test, then switch `DATABASE_URL` and redeploy.
3. Only for a release whose migration is provably reversible and was written
   for it, run `alembic downgrade <revision>` immediately after the failed
   deploy, before new-version writes have occurred.

Record the RPO/RTO of the chosen restore path in [OPERATIONS.md](OPERATIONS.md).

## 9. Production smoke checklist

Run after every production deploy; all must pass before the release is called
complete.

- [ ] `/health` returns 200 and `/ready` returns 200 with `database: ok`.
- [ ] `https://app.<domain>` loads over HTTPS; no console errors; deep link works.
- [ ] Sign-up/sign-in through Supabase succeeds and `/api/v1/me` returns the user.
- [ ] Onboarding creates an organisation; a second account cannot see it
      (cross-organisation request returns 404).
- [ ] Supplier: draft inventory → upload evidence → approve → publish listing.
- [ ] Buyer: requirement → match → inquiry; invalid quantity is rejected with a
      field error; duplicate submit is prevented.
- [ ] Accept → exchange requested → accepted → confirmed → in transit →
      delivered → completed; traceability shows the ordered events.
- [ ] Impact shows diversion and omits CO2e unless a sourced factor is set.
- [ ] Document download requires a signed URL; the bucket is not publicly
      readable.
- [ ] Error paths: expired token returns to sign-in with a notice; unknown id
      shows not-found; network failure shows retry.
- [ ] Response headers include HSTS and `X-Content-Type-Options`; API responses
      are `no-store`.

## 10. Continuous checks

CI runs on every pull request and on `main`. Branch protection should require
the `backend`, `frontend`, `contract` and `e2e` jobs. Enable Dependabot (or an
equivalent weekly dependency job) for npm and pip, and treat security updates as
normal releases through the process above.
