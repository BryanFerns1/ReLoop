# Phase 10 — Production readiness report

Date: 2026-12-07

## Status: prepared, not deployed

The application, release tooling and operational documentation are ready.
**No production or public staging environment exists yet**, because deploying
requires the project owner's provider accounts, domains and Supabase projects.
Inventing those would violate the requirement to reuse working infrastructure
and to keep secrets out of chat and source control.

What that means precisely:

- Staging **was** validated end to end on this machine with non-production
  credentials and synthetic data ([STAGING_REPORT.md](STAGING_REPORT.md)).
- Production deployment, HTTPS verification, provider monitoring and the live
  supplier → buyer acceptance run are **pending owner confirmation**.
- The repository contains everything needed to execute those steps:
  [DEPLOYMENT.md](DEPLOYMENT.md), [OPERATIONS.md](OPERATIONS.md),
  [HANDOVER.md](HANDOVER.md).

## Verification performed in this phase

| Check | Command | Result |
| --- | --- | --- |
| Backend lint | `ruff check app tests scripts` (from `backend/`) | passed |
| Backend tests | `pytest` (from `backend/`) | **50 passed**, was 45 |
| Release preflight | `python scripts/release_preflight.py` | passed; head `6459f6b4b5e8` = DB revision |
| Database backup | `python scripts/backup_database.py --label smoke` | 146,881 byte dump + SHA-256 sidecar |
| Restore guard | `restore_database.py --confirm wrong-db` | refused before touching data (exit 1) |
| Restore exercise | restore dump into scratch database | **25 tables, 8 listings, revision at head**, preflight passed |
| Frontend typecheck | `npm run typecheck` | passed |
| Frontend unit tests | `npm test` | **12 passed** (4 files) |
| Production build | `npm run build` | passed |
| E2E journeys | `npx playwright test` against the hardened API | **8 passed** |
| Config fail-fast | test suite | production without a rate limit, with dev auth, wildcard CORS or SQLite is rejected |
| Transport headers | test suite | `nosniff`, `DENY`, no-referrer, `no-store`; HSTS only in production |
| Rate limiting | test suite | enveloped 429 with `Retry-After`; probes exempt; forwarded address only when trusted |

New in this phase:

- `SecurityHeadersMiddleware` and `RateLimitMiddleware`, wired in a documented
  order; staging/production refuse to start without rate limiting.
- Container hardening: non-root user, `HEALTHCHECK` on `/health`, `.dockerignore`.
- `release_preflight.py`, `backup_database.py`, `restore_database.py` with
  cross-platform PostgreSQL client discovery.
- `docker-compose.staging.yml` and `.env.staging.example`: production-shaped
  staging (Supabase auth, private storage, rate limits, JSON logs).
- CI: backend lint/tests/migration up-down-up, frontend typecheck/tests/build,
  committed contract drift check, and the Playwright suite on PostgreSQL.
- `vercel.json` and `netlify.toml`: SPA fallback, immutable asset caching,
  HSTS/CSP/frame/no-sniff headers.
- Documentation: architecture, deployment, operations, handover.

## Definition of done

| Requirement | Status | Evidence / blocker |
| --- | --- | --- |
| Staging and production operational over HTTPS | **partial** | Staging validated locally over HTTP; public HTTPS staging and production need owner accounts/domains |
| CI checks pass and release process documented | **partial** | Workflow written, same commands pass locally; it has not run on GitHub yet |
| Production migrations applied and backups configured | **blocked** | Needs the production database; backup/restore tooling built and tested |
| Auth, tenant isolation, file privacy and critical workflows pass acceptance | **partial** | All pass in staging with dev auth; Supabase sign-in and private-bucket uploads not exercised (no project credentials) |
| Monitoring, logs, health checks and alerting configured | **partial** | Structured logs, probes and documented thresholds/runbooks exist; provider-side alerts need an account |
| Rollback, backup and restore documented | **yes** | [DEPLOYMENT.md](DEPLOYMENT.md#8-rollback), [OPERATIONS.md](OPERATIONS.md#2-backups-and-restore); restore executed |
| Source, docs, contracts, tests and deployment instructions handed over | **yes** | [HANDOVER.md](HANDOVER.md) |
| Frontend owner verifies the live exchange journey | **blocked** | Requires the deployed production environment and the owner |

A deployment is not complete because the homepage loads. By that standard this
phase is **not complete**, and is reported as such.

## Security controls

| Control | Implementation | Verified |
| --- | --- | --- |
| HTTPS everywhere | Enforced by hosts; HSTS on both tiers in production | Pending deploy |
| Secrets outside source and bundle | Server secrets in env/secret stores; only `VITE_*` public values in the bundle; `.env*` git-ignored | Yes (inspection) |
| Authn/authz on every protected route | Central `get_current_user` + organisation dependency; role checks | Yes (tests) |
| Tenant isolation | Membership re-read per request; cross-tenant 404; path ids bound to tenant | Yes (tests, E2E) |
| Private files | Private bucket, signed URLs, tenant-scoped, size/type checks | Yes (local storage); cloud path pending |
| Rate limits | Per-IP fixed window, exempt probes, 429 envelope | Yes (tests) |
| Input validation | Pydantic schemas; exact decimals as strings; field-level errors | Yes (tests, E2E) |
| Secure headers | API and static host headers, CSP on the frontend | API tested; host headers pending deploy |
| No sensitive logging | Query strings excluded, secrets are `SecretStr`, no bodies logged | Yes (code + tests) |
| Dependency updates | CI on every PR; enable Dependabot at handover | Action for owner |
| Backup and restore | Scripts + documented policy; restore exercised | Yes (local) |
| Credential rotation | Documented procedure; rotate anything exposed | Action at handover |

## Known limitations

1. **No live staging or production host.** Everything is prepared; nothing is
   published. HTTPS, DNS, provider probes and alerts cannot be verified without
   accounts and domains.
2. **Supabase path unexercised end to end.** Sign-in uses the dev driver; the
   Supabase implementation is type-checked and code-reviewed only. The first
   staging deploy must repeat the acceptance journey through Supabase.
3. **Cloud storage unexercised.** Uploads ran against the local storage backend.
   Pre-signed upload, bucket privacy and lifecycle rules need a real bucket.
4. **CI unexecuted.** The workflow uses the same commands that pass locally, but
   it has not run on GitHub Actions. The first pull request may surface
   environment differences (for example Playwright browser installation time).
5. **Monitoring is documented, not provisioned.** No alert currently reaches a
   person; the owner must create the uptime monitor, dashboards and alert
   recipients named in [OPERATIONS.md](OPERATIONS.md).
6. **Rate limiting is per instance.** With N containers the effective limit is
   N × `RATE_LIMIT_PER_MINUTE`; a shared limiter is needed at higher scale.
7. **CSP is permissive where dependencies are unknown.** `connect-src https:`
   and `script-src 'unsafe-inline'` (needed for the pre-paint theme script) must
   be narrowed to the confirmed API origin after deployment.
8. **No reviewer UI.** Organisation verification review is operations-only, by
   design; the reviewer calls the API or uses the collection.
9. **Browser matrix.** E2E runs in Chromium only. Firefox and WebKit are not
   installed here.
10. **Reduced motion.** The background canvas renders without errors under
    `prefers-reduced-motion` but does not disable its animation.
11. **Bundle size.** The main chunk is ~930 kB with a build warning; acceptable
    for the staging gate, worth code-splitting later.
12. **No human acceptance recorded.** Automated journeys pass; the frontend owner
    has not signed off.

## Immediate next steps (owner-dependent)

1. Owner confirms hosting, database, Supabase projects and domains
   ([HANDOVER.md](HANDOVER.md#2-owner-decisions-required-before-any-deploy)).
2. Create staging resources, deploy from `main`, run the staging acceptance
   journey with Supabase and the private bucket.
3. Owner signs off staging, then repeat for production using
   [DEPLOYMENT.md](DEPLOYMENT.md#7-release-process).
4. Configure monitoring, alerts and backup retention in the providers.
5. Record the live URLs, acceptance results and access transfer in
   [HANDOVER.md](HANDOVER.md).
