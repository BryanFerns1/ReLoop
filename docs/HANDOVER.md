# Handover

Everything needed to run, change and recover ReLoop, who owns it, and what is
still waiting on the project owner.

Status: **prepared, not yet transferred.** The repository-side deliverables are
complete and verified. Live URLs, provider accounts and production credentials
do not exist yet, so the rows marked *pending* cannot be filled in until the
owner confirms hosting and provides access.

## 1. Deliverables

| Deliverable | Location | Status |
| --- | --- | --- |
| Source code (frontend + backend) | this repository, `src/`, `backend/` | complete |
| Local setup instructions | [README.md](../README.md), [backend/README.md](../backend/README.md) | complete |
| Architecture and trust boundaries | [ARCHITECTURE.md](ARCHITECTURE.md) | complete |
| Deployment runbook | [DEPLOYMENT.md](DEPLOYMENT.md) | complete |
| Operations, monitoring, backups, incidents | [OPERATIONS.md](OPERATIONS.md) | complete |
| OpenAPI specification | `backend/openapi.json`, runtime `/openapi.json` | complete |
| API collection | [backend/docs/Reloop-API.postman_collection.json](../backend/docs/Reloop-API.postman_collection.json) | complete |
| API contract detail | [backend/docs/API_CONTRACT.md](../backend/docs/API_CONTRACT.md) | complete |
| ER diagram and schema notes | [backend/docs/ER_DIAGRAM.md](../backend/docs/ER_DIAGRAM.md), [SCHEMA.md](../backend/docs/SCHEMA.md) | complete |
| Migrations | `backend/migrations/`, head `6459f6b4b5e8` | complete, applied and reversible in CI |
| Database backup/restore scripts | `backend/scripts/backup_database.py`, `restore_database.py` | complete, restore tested locally |
| Release preflight | `backend/scripts/release_preflight.py` | complete |
| CI pipeline | `.github/workflows/ci.yml` | complete, not yet run on GitHub |
| Test report | [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md), [STAGING_REPORT.md](STAGING_REPORT.md) | complete for staging |
| Frontend host config | `vercel.json`, `netlify.toml` | complete, both provided; use the chosen host only |
| Container image | `backend/Dockerfile`, `docker-compose.staging.yml` | complete |
| Production frontend URL | — | pending provider and domain |
| Production API URL | — | pending provider and domain |
| Swagger URL in production | `https://api.<domain>/docs` | pending deploy |
| Provider accounts and billing | — | pending owner |
| Custom domains and DNS | — | pending owner |
| Monitoring and alert recipients | — | pending owner and provider |

## 2. Owner decisions required before any deploy

1. **Hosting.** Confirm Vercel or Netlify for the frontend, and Render (or an
   equivalent container host) for the API. Reuse existing accounts where they
   exist.
2. **Database.** Confirm the managed PostgreSQL provider and plan, including
   automated backups and point-in-time recovery.
3. **Auth.** Confirm the Supabase organisation and create separate staging and
   production projects.
4. **Storage.** Confirm the private bucket and lifecycle policy.
5. **AI.** Decide whether to enable a provider in production, who pays, and the
   monthly token budget. Until then `AI_PROVIDER=disabled` is safe: the app uses
   deterministic, labelled fallbacks.
6. **Domains.** Provide `app.<domain>` and `api.<domain>`, and who controls DNS.
7. **Reviewer subjects.** Name the operations people whose token `sub` values go
   into `PLATFORM_REVIEWER_SUBJECTS`. There is intentionally no reviewer UI.

## 3. Access and ownership transfer

No credential should be known only to the developer.

- [ ] Repository ownership or admin access transferred to the owner's GitHub
      organisation; the developer account removed or downgraded as agreed.
- [ ] CI secrets and branch protection configured by the owner.
- [ ] Frontend host project owned by the owner's account/team.
- [ ] API host service owned by the owner's account/team.
- [ ] Database and Supabase projects owned by the owner.
- [ ] Object storage bucket owned by the owner.
- [ ] AI provider account owned by the owner, with a spend limit.
- [ ] Secrets stored in the provider secret managers, with a named holder for
      each and a rotation date.
- [ ] Any credential shared during development rotated before production
      traffic.
- [ ] Domain and DNS control confirmed.
- [ ] Billing responsibility and budget alerts confirmed.

## 4. Live walkthrough (60–90 minutes)

Run against staging with the owner present, then repeat the acceptance steps on
production after the first deploy.

1. **Orientation** (10 min) — repository layout, the two tiers, where
   configuration lives, how a request flows through the middleware.
2. **Local run** (10 min) — `npm run dev`, backend uvicorn, sign in with dev
   auth, show one screen's loading/empty/error states.
3. **Release process** (10 min) — CI jobs, contract drift check, staging deploy,
   preflight, the production checklist.
4. **Exercised journey** (20 min) — supplier registers, onboards, creates and
   publishes a listing with evidence; buyer posts a requirement, sees the match
   and its decision-support caveat, submits a valid inquiry after an invalid
   one is rejected; supplier accepts, exchange moves through confirmed, in
   transit, delivered, completed; traceability and impact reflect it.
5. **Failure behaviour** (10 min) — expired session, unknown id, cross-tenant
   request, network interruption, AI outage.
6. **Operations** (15 min) — where logs are, the dashboards, what each alert
   means, how to roll back, how to restore a backup, who to call.
7. **Open items** (10 min) — confirm the checklist in section 3 and record the
   owner's acceptance in section 5.

## 5. Acceptance record

| Item | Verified by | Date | Notes |
| --- | --- | --- | --- |
| Staging staging-gate report reviewed | | | Phase 09 report |
| Staging supplier → buyer journey | | | |
| Production deploy smoke checklist | | | after first production deploy |
| Production supplier → buyer journey | | | required by the definition of done |
| Backup and restore demonstrated | | | local restore verified 2026-12-07 |
| Rollback demonstrated | | | |
| Alerts reach the owner | | | |
| Access transfer complete | | | |

Leave this table blank until each item has genuinely been performed; an
automated check is not a human acceptance.
