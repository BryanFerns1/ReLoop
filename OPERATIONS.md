# ReLoop Operations Guide

## Overview

This document provides operational procedures for the ReLoop system. Detailed backend-specific documentation is in `backend/docs/OPERATIONS.md`.

## Quick Reference

### Health Checks
```bash
# API Health
curl -sf https://api.reloop.example/health
# Expected: {"status":"ok","service":"reloop-api","version":"0.6.0","environment":"production"}

# API Readiness (checks DB, storage, auth)
curl -sf https://api.reloop.example/ready
# Expected: {"status":"ready","components":{"database":{"status":"ok"},"storage":{"status":"ok"},"auth":{"mode":"supabase"}}}
```

### Common Operations

| Task | Command |
|------|---------|
| View API logs | `docker logs reloop-api --tail 100 -f` |
| Restart API | `docker compose -f docker-compose.prod.yml restart api` |
| Run preflight | `docker compose -f docker-compose.prod.yml exec api python scripts/release_preflight.py` |
| Backup database | `docker compose -f docker-compose.prod.yml exec api python scripts/backup_database.py --out-dir /backups --label manual` |
| Check metrics | `curl -sf https://api.reloop.example/metrics` |

### Incident Response

| Severity | Response Time | Examples |
|----------|---------------|----------|
| **SEV-1** | Immediate (page) | API down, DB unavailable, auth broken |
| **SEV-2** | 30 minutes | High latency, AI provider down, partial feature failure |
| **SEV-3** | Next business day | Non-critical bug, cosmetic issue |

**Response Process:**
1. **Identify** - Alert fires or user reports issue
2. **Assess** - Determine severity, impact scope
3. **Mitigate** - Apply immediate fix/workaround
4. **Communicate** - Update status page, notify stakeholders
5. **Resolve** - Root cause fix, deploy
6. **Record** - Post-incident review within 5 business days

### Common Runbooks

#### API Down (SEV-1)
```bash
# 1. Check container status
docker ps --filter name=reloop-api

# 2. Check logs
docker logs reloop-api --tail 100

# 3. Restart if unhealthy
docker compose -f docker-compose.prod.yml restart api
```

#### Database Issues (SEV-1)
```bash
# 1. Check managed DB status (cloud console)
# 2. Restart API to clear connection pool
docker compose -f docker-compose.prod.yml restart api
```

#### High Error Rate (SEV-2)
```bash
# 1. Check error patterns
docker logs reloop-api --tail 500 | grep -i error

# 2. Common fixes:
# - 503 storage_not_configured: Check STORAGE_BACKEND + SUPABASE_SERVICE_ROLE_KEY
# - 429 RATE_LIMITED: Increase RATE_LIMIT_PER_MINUTE or block abusive IP
# - AI_BUDGET_EXHAUSTED: Wait for reset or increase AI_DAILY_TOKEN_BUDGET
```

### Backup & Restore

**Backup (automated via managed PostgreSQL + manual script):**
```bash
# Manual backup
docker compose -f docker-compose.prod.yml exec api python scripts/backup_database.py --out-dir /backups --label pre-release
```

**Restore (⚠️ DESTRUCTIVE - test on new DB first):**
```bash
# Safe pattern: restore to NEW database, test, then switch
docker compose -f docker-compose.prod.yml exec api python scripts/restore_database.py --file /backups/reloop-....dump --confirm reloop
```

### Routine Maintenance

| Frequency | Tasks |
|-----------|-------|
| **Daily** | Verify backup completed, check error rates/latency, review AI budget |
| **Weekly** | Run preflight, prune old backups (keep 30 days), check disk space, review Dependabot PRs |
| **Monthly** | Test restore to staging, rotate secrets, review alerting thresholds, security scan |
| **Quarterly** | DR drill, update runbooks, penetration test, review access controls |

### Security Operations

- **Secret Rotation**: Quarterly for `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_API_KEY`
- **Access Review**: Monthly audit of SSH keys, API tokens, DB users
- **Vulnerability Scanning**: `pip-audit` in CI; container scanning on image build
- **Log Retention**: ≥ 90 days; no tokens/PII in logs

### Contacts

| Role | Name | Contact |
|------|------|---------|
| Platform Owner | | |
| Backend On-Call | | |
| Frontend On-Call | | |
| Database Admin | | |
| Security Officer | | |

---

## Documentation References

| Document | Location |
|----------|----------|
| Detailed Operations Guide | `backend/docs/OPERATIONS.md` |
| Deployment Architecture | `backend/docs/DEPLOYMENT.md` |
| Security Hardening | `backend/docs/SECURITY.md` |
| Alerting Rules | `backend/docs/ALERTING.md` |
| Handover Package | `backend/docs/HANDOVER.md` |
| Runbooks | `backend/docs/OPERATIONS.md#common-runbooks` |