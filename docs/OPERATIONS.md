# Operations runbook

Whoever operates ReLoop needs four things: know it is down, know why, restore
data, and tell people what happened. This document covers each in the order it
is needed during an incident.

Operational owner, escalation contacts and provider accounts are recorded in
[HANDOVER.md](HANDOVER.md), not here.

## 1. Signals

### Health endpoints

| Endpoint | Meaning | Use |
| --- | --- | --- |
| `GET /health` | Process is alive; no dependencies touched | Platform liveness probe and uptime monitor |
| `GET /ready` | Database reachable, storage/auth configured | Readiness probe, deploy gate |
| `GET /openapi.json` | Contract served by the running version | Contract drift check after deploy |

`/ready` returns 503 with `components.database.status = "error"` when the
database is unreachable. It never returns DSNs, keys or stack traces.

### Structured logs

JSON lines on stdout (collected by the hosting provider). Every line includes
`timestamp`, `level`, `logger`, `message` and `request_id`; request lines add
`method`, `path`, `status_code`, `duration_ms`.

Never logged: query strings (they can carry tokens), `Authorization` headers,
request bodies, passwords, document contents or secrets.

Useful searches:

- Errors: `level=ERROR`
- One request end to end: `request_id="<id from the response header>"`
- Slow requests: `message="request_completed" AND duration_ms > 2000`
- Unhandled failures: `message="unhandled_exception"`

### Metrics to watch

| Signal | Source | Alert threshold (starting point) |
| --- | --- | --- |
| Uptime of `/health` | Uptime monitor, 1-minute interval | 2 consecutive failures |
| 5xx rate | Hosting logs / platform metrics | > 2% of requests over 5 minutes |
| p95 API latency | Platform metrics | > 2 s for 10 minutes |
| `/ready` failures | Platform probe | 2 consecutive failures |
| Database connections | Managed DB dashboard | > 80% of the connection limit |
| Database disk / CPU | Managed DB dashboard | > 80% for 15 minutes |
| Document upload failures | Logs (`storage` errors / 5xx on upload routes) | > 5 in 10 minutes |
| AI provider errors | Logs (`ai` provider failures) | > 20% of calls over 15 minutes |
| AI token spend | Provider dashboard | > 80% of the monthly budget |
| Rate-limit volume | Logs (`status_code=429`) | Sudden 10x increase |
| Backup job | Provider dashboard + operations log | Any missed daily backup |

Configure these in the hosting provider's monitoring and the managed database
console; no in-repo agent is required. Alerts must reach a named person, not
only a dashboard.

## 2. Backups and restore

### Policy

| Environment | Frequency | Retention | Where |
| --- | --- | --- | --- |
| Production | Automated daily snapshot + point-in-time recovery if available | 30 days daily, 12 monthly | Managed database |
| Production, before risky release | Manual `pg_dump` custom-format dump | Until the release is verified | Encrypted backup storage |
| Staging | Weekly | 7 days | Managed database |

RPO: ≤ 24 hours with snapshots, minutes with point-in-time recovery. RTO
target: 2 hours (restore into a new instance, preflight, switch `DATABASE_URL`,
redeploy). Confirm both with the provider's actual capability at handover.

### Manual backup

From `backend/`, with the production DSN in the environment (never in shell
history in a shared machine; use the provider's job runner):

```bash
python scripts/backup_database.py --out-dir ../backups --label pre-release
```

Writes `<db>-<UTC timestamp>-pre-release.dump` plus a `.sha256` sidecar and
prints the size and checksum. `pg_dump` must be the same or a newer major
version than the server; set `PG_BIN` if the client tools are not on `PATH`.

Copy the dump to encrypted storage outside the database host. Record the file
name, size, checksum and reason in the operations log.

### Restore (verified procedure)

Never restore directly over the database production is using.

1. Create an empty database of the same major version.
2. Point `DATABASE_URL` at it and restore:

   ```bash
   python scripts/restore_database.py \
     --file ../backups/reloop-<timestamp>-pre-release.dump \
     --confirm <target-database-name>
   ```

   The script verifies the SHA-256 sidecar, refuses a mismatched `--confirm`,
   and replaces the `public` schema.
3. Verify the restored copy:

   ```bash
   python scripts/release_preflight.py
   ```

   It checks the Alembic revision matches head and the database is reachable.
4. Run a read-only smoke test against the restored database (start the API
   against it, sign in, load marketplace and one exchange).
5. Switch `DATABASE_URL` to the restored database and redeploy, or promote it in
   the provider. Keep the old database until the restore is confirmed.
6. Test restoration at least quarterly and record the result, duration and
   problems found.

Last verified: 2026-12-07 on a local PostgreSQL 18 copy — dump 146,881 bytes,
restore into a scratch database produced 25 tables, 8 listings and revision
`6459f6b4b5e8`; preflight passed. See
[PRODUCTION_READINESS.md](PRODUCTION_READINESS.md).

## 3. Incident response

Severity:

| Level | Definition | Response |
| --- | --- | --- |
| SEV1 | Site or API unusable, data loss or exposure suspected | Immediate; all hands; owner notified |
| SEV2 | A major workflow broken (sign-in, upload, exchange) or sustained 5xx | Within 30 minutes |
| SEV3 | Degraded performance, one provider down, cosmetic/partial failure | Next business day |

Steps:

1. **Identify.** Check the uptime monitor, `/ready`, 5xx rate and the last
   release. Note the first failing `request_id` and timestamp.
2. **Assess impact.** Which environment, which tenants, which workflow, whether
   data was written incorrectly or exposed. Do not guess; read logs.
3. **Mitigate first, diagnose second.** Roll back the application to the
   previous image, disable the failing provider, or raise the rate limit. Do not
   run ad-hoc SQL on production without a backup and a second reviewer.
4. **Communicate.** Tell the owner and affected users what is unavailable, what
   works, and when the next update will come. Use plain language, no internal
   detail or credentials.
5. **Restore.** Follow the procedure for the failing component. Confirm with the
   production smoke checklist in [DEPLOYMENT.md](DEPLOYMENT.md#9-production-smoke-checklist).
6. **Record.** Write a short post-incident note: timeline (UTC), impact, cause,
   detection, mitigation, follow-up actions with owners and dates. Rotate any
   credential that may have been exposed.

### Common failures

| Symptom | Likely cause | Action |
| --- | --- | --- |
| `/ready` 503, app up | Database down, wrong DSN, migration not applied, connection cap | Check managed DB status, preflight, connection count; roll back last release |
| Sudden 401s for all users | Supabase project rotated keys / issuer or audience changed | Confirm project URL and JWT settings, update secrets, redeploy |
| All uploads 503 | `STORAGE_BACKEND` disabled or missing service-role key | Check startup config, set storage variables, redeploy |
| 429s for legitimate users | Limit too low or proxy address seen as one client | Check `TRUST_PROXY_HEADERS` and `X-Forwarded-For`; raise limit deliberately |
| Assistant answers without a model | AI provider disabled, key invalid, budget exhausted | Expected degradation; check provider dashboard before changing config |
| Slow queries, pool exhaustion | Long-running query or traffic spike | Inspect database activity, add index in a migration, raise pool within DB limits |
| Frontend blank page after deploy | Build pointed at wrong API URL, CSP blocking, asset 404 | Check browser console, `VITE_API_BASE_URL`, CSP and deployment logs; redeploy previous build |

## 4. Routine maintenance

| Task | Frequency | Owner action |
| --- | --- | --- |
| Dependency updates (npm, pip) | Monthly, security patches immediately | Open PR, CI must pass, normal release |
| Restore test from backup | Quarterly | Follow section 2, record result |
| Secret rotation (Supabase, DB, AI) | Quarterly and after any exposure | Rotate in provider, update secret store, redeploy, verify sign-in/uploads |
| Alembic head check | Every release | `python scripts/release_preflight.py` |
| Reviewer subject review | Every release | Confirm `PLATFORM_REVIEWER_SUBJECTS` still names the right operations people |
| Storage lifecycle | Monthly | Remove unapproved/orphaned uploads per policy |
| Log retention review | Quarterly | Keep 30–90 days, ensure no private data is retained |
| Alert test | Quarterly | Send a synthetic failure; confirm the alert reaches a person |

## 5. Third-party services and cost dependencies

| Service | Purpose | Failure impact | Cost model |
| --- | --- | --- | --- |
| Frontend host (Vercel/Netlify) | Static delivery, TLS | Site unreachable | Plan-based |
| Container host (Render) | API runtime, logs | API unreachable | Instance-based |
| Managed PostgreSQL | System of record | Full outage | Storage + compute |
| Supabase Auth | Sign-in | No new sign-ins; existing sessions continue until expiry | Per monthly active user |
| Supabase Storage | Evidence documents | Uploads/downloads fail | Storage + egress |
| AI provider | Optional decision support | Deterministic fallback answers continue | Per token, capped by `AI_DAILY_TOKEN_BUDGET` |
| OSRM public router | Optional distance estimates | Straight-line approximation labelled as such | Free public service, no SLA |
| Uptime monitor | Alerts | Silent failures | Plan-based |

Confirm current prices and plan limits with each provider at handover; they are
not committed in the repository.
