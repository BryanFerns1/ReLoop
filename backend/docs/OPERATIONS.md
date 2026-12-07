# ReLoop Operations Guide

## Overview

This document covers production operations for the ReLoop API:
- Release process and rollback procedures
- Database backup and restore
- Incident response
- Routine maintenance

---

## Release Process

### Pre-deployment Checklist

1. **Run release preflight locally:**
   ```bash
   cd backend
   python scripts/release_preflight.py
   ```

2. **Verify CI passes:**
   - All GitHub Actions workflows (backend, frontend, contract, e2e) are green
   - No drift in generated OpenAPI/TypeScript types

3. **Create deployment tag:**
   ```bash
   git tag -a v0.6.0 -m "Release v0.6.0"
   git push origin v0.6.0
   ```

4. **Deploy via GitHub Actions:**
   - Go to Actions → Deploy Production
   - Enter the tag (e.g., `v0.6.0`)
   - Type `DEPLOY` to confirm

### Deployment Architecture

```
Production:
├── Frontend: Vercel/Netlify (static SPA, HTTPS, CSP headers)
├── Backend:  Docker container on VM/ECS/Render (gunicorn + uvicorn workers)
├── Database: Managed PostgreSQL (Supabase/RDS/Cloud SQL) with backups + PITR
├── Auth:     Supabase Auth (production project)
├── Storage:  Supabase Storage (private buckets, signed URLs)
├── AI:       OpenAI-compatible endpoint (server-side keys only)
└── Routing:  OSRM or straight-line approximation
```

### Zero-Downtime Deployment

The production Docker Compose uses `gunicorn` with multiple workers. Deployment:

1. New container starts (health check passes on `/ready`)
2. Old containers receive SIGTERM, finish in-flight requests (30s grace)
3. Traffic shifts to new containers
4. Old containers removed

**Rollback** (if health checks fail or errors spike):
```bash
# On production server
cd /opt/reloop-production
# Revert to previous image tag
sed -i "s|IMAGE_TAG=.*|IMAGE_TAG=previous-tag|" .env.production
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --remove-orphans
```

---

## Database Operations

### Backup

**Automated** (recommended): Use managed PostgreSQL automated backups + PITR.

**Manual** (via script):
```bash
cd backend
python scripts/backup_database.py --out-dir /backups --label pre-release
```

Output: `reloop-20260115T143000Z-pre-release.dump` + `.sha256` sidecar.

Verify:
```bash
# Check size > 1KB and checksum matches
sha256sum -c reloop-20260115T143000Z-pre-release.dump.sha256
```

### Restore

**⚠️ DESTRUCTIVE** - drops and recreates `public` schema.

```bash
cd backend
python scripts/restore_database.py \
  --file /backups/reloop-20260115T143000Z-pre-release.dump \
  --confirm reloop
```

**Safe restore workflow:**
1. Restore into a **new database** (`reloop_restore_20260115`)
2. Run `release_preflight.py --allow-pending` against it
3. Smoke-test API against restored DB
4. Only then switch production `DATABASE_URL` or rename databases

### Migration Rollback

```bash
# Roll back one revision
alembic downgrade -1

# Roll back to specific revision
alembic downgrade <revision_id>
```

**Caveat:** Data migrations are not always reversible. Prefer backward-compatible migrations (add columns, never drop immediately).

---

## Incident Response

### Severity Levels

| Level | Definition | Response Time | Examples |
|-------|------------|---------------|----------|
| **SEV-1** | Customer-facing outage, data loss risk | Immediate (page) | API down, DB unavailable, auth broken |
| **SEV-2** | Degraded functionality, workaround exists | 30 min | High latency, AI provider down, partial feature failure |
| **SEV-3** | Minor issue, no customer impact | Next business day | Non-critical bug, cosmetic issue |

### Response Process

1. **Identify**: Alert fires or user reports issue
2. **Assess**: Determine severity, impact scope
3. **Mitigate**: Apply immediate fix/workaround (restart, scale, feature flag)
4. **Communicate**: Update status page, notify stakeholders
5. **Resolve**: Root cause fix, deploy
6. **Record**: Post-incident review within 5 business days

### Common Runbooks

#### API Down (SEV-1)
```bash
# 1. Check container status
docker ps --filter name=reloop-api

# 2. Check logs
docker logs reloop-api --tail 100

# 3. Check health endpoints
curl -sf https://api.reloop.example/health
curl -sf https://api.reloop.example/ready

# 4. If containers unhealthy, restart
docker compose -f docker-compose.prod.yml --env-file .env.production restart api

# 5. If persistent, check database connectivity
docker compose -f docker-compose.prod.yml --env-file .env.production exec api python -c "
from app.core.db import build_engine
from app.core.config import Settings
e = build_engine(Settings())
with e.connect() as c: print(c.execute('SELECT 1').scalar())
"
```

#### Database Unavailable (SEV-1)
```bash
# 1. Check managed DB status (AWS RDS console, Supabase dashboard, etc.)
# 2. Check connection pool exhaustion
# 3. If pool exhausted: restart API to clear stale connections
docker compose -f docker-compose.prod.yml --env-file .env.production restart api
# 4. If DB down: fail over to replica / restore from backup
```

#### High Error Rate (SEV-2)
```bash
# 1. Check error patterns in logs
docker logs reloop-api --tail 500 | grep -i error

# 2. Check specific error codes
# - 503 storage_not_configured: STORAGE_BACKEND or SUPABASE_SERVICE_ROLE_KEY
# - 429 RATE_LIMITED: increase RATE_LIMIT_PER_MINUTE or block abusive IP
# - AI_BUDGET_EXHAUSTED: wait for reset or increase AI_DAILY_TOKEN_BUDGET

# 3. Check external dependencies (Supabase, AI provider, routing)
```

#### AI Provider Issues (SEV-2)
```bash
# 1. Check AI provider status page
# 2. Verify API key and quota
# 3. Circuit breaker may be open (auto-recovers after 60s)
# 4. Fallback: AI_PROVIDER=disabled returns deterministic responses
```

---

## Routine Maintenance

### Daily
- [ ] Verify backup completed (check backup directory / monitoring)
- [ ] Check error rates and latency in Grafana
- [ ] Review AI budget usage

### Weekly
- [ ] Run `release_preflight.py` against production
- [ ] Review and prune old backups (keep 30 days)
- [ ] Check disk space on API and DB hosts
- [ ] Review dependency updates (Dependabot PRs)

### Monthly
- [ ] Test restore from backup to staging
- [ ] Rotate Supabase service role key (if policy requires)
- [ ] Review and update alerting thresholds
- [ ] Security scan: `pip-audit`, `npm audit`, container scan

### Quarterly
- [ ] Full disaster recovery drill
- [ ] Review and update runbooks
- [ ] Penetration test (or automated scan)
- [ ] Review access controls (SSH keys, API tokens, DB users)

---

## Access & Credentials

| Credential | Rotation | Storage |
|------------|----------|---------|
| `DATABASE_URL` | Quarterly | Platform secret manager |
| `SUPABASE_JWT_SECRET` / JWKS | Automatic (Supabase) | N/A |
| `SUPABASE_SERVICE_ROLE_KEY` | Quarterly | Platform secret manager |
| `DEV_AUTH_SECRET` | Never (local only) | `.env` (git-ignored) |
| `AI_API_KEY` | Per provider policy | Platform secret manager |
| `PLATFORM_REVIEWER_SUBJECTS` | As needed | Platform secret manager |

**Principle:** No production secret in Git, `.env` files on servers, or browser bundles.

---

## Contacts

| Role | Name | Contact |
|------|------|---------|
| Platform Owner | | |
| Backend On-Call | | |
| Frontend On-Call | | |
| Database Admin | | |
| Security Officer | | |

---

## Related Documentation

- `DEPLOYMENT.md` - Deployment architecture and procedures
- `ALERTING.md` - Prometheus alerting rules
- `SECURITY.md` - Security hardening checklist
- `docs/API_CONTRACT.md` - API reference
- `docs/SCHEMA.md` - Database schema