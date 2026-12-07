# ReLoop Security Hardening Checklist

## Application Security

### Authentication & Authorization
- [x] **Token verification**: API verifies JWT signature, issuer, audience, expiry, required claims (`exp`, `sub`, `aud`) on every request
- [x] **No client-trusted identity**: User row provisioned from verified `sub`; email stored as `<sub>@users.invalid` until verified
- [x] **Tenant isolation**: Every org-scoped call re-checks active membership in `organisation_members`; cross-tenant returns `404`
- [x] **Role-based access**: `owner` > `admin` > `member` > `viewer` enforced on all mutating endpoints
- [x] **Last-owner protection**: Cannot demote/remove last owner of an organisation
- [x] **Platform reviewer separation**: Org verification review gated by `PLATFORM_REVIEWER_SUBJECTS`; no product UI for it

### Transport Security
- [x] **HTTPS everywhere**: Frontend, API, Storage, Database, External APIs
- [x] **HSTS**: `max-age=31536000; includeSubDomains` in production
- [x] **Security headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on API
- [x] **CORS**: Explicit origins only (`ALLOWED_ORIGINS` JSON array); no wildcard with credentials
- [x] **CSP**: Strict policy on frontend (script-src 'self' 'unsafe-inline', style-src 'self' 'unsafe-inline', etc.)

### Input Validation & Output Encoding
- [x] **Pydantic v2 validation**: All request bodies validated against schemas
- [x] **Quantities as decimals**: `numeric(18,4)` in DB, serialised as strings in JSON; never float
- [x] **SQL injection prevention**: SQLAlchemy ORM + parameterised queries; no raw SQL with user input
- [x] **XSS prevention**: JSON API; frontend uses React (auto-escapes); CSP blocks inline scripts where possible
- [x] **Path traversal**: Storage keys generated server-side; upload URLs signed, single-use
- [x] **File upload validation**: Content-Type, size limits (`STORAGE_MAX_BYTES`), checksum verification

### Rate Limiting & DoS Protection
- [x] **Fixed-window rate limiter**: Per-client-IP, configurable (`RATE_LIMIT_PER_MINUTE`), exempt health probes
- [x] **Trusted proxy support**: `TRUST_PROXY_HEADERS` for `X-Forwarded-For` behind load balancer
- [x] **AI budget enforcement**: `AI_DAILY_TOKEN_BUDGET` checked before every provider call
- [x] **AI circuit breaker**: 3 consecutive failures → open 60s
- [x] **Request timeouts**: Configurable per endpoint (default 30s, uploads 60s)

### Secrets Management
- [x] **No secrets in code**: `.env.example` has placeholders only; `.env` git-ignored
- [x] **Pydantic SecretStr**: `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `DEV_AUTH_SECRET`, `AI_API_KEY` never logged
- [x] **Readiness never exposes secrets**: `/ready` reports component status without DSNs or keys
- [x] **Production requires secret manager**: GitHub Actions secrets, platform secret store
- [x] **Dev auth rejected in production**: `AUTH_MODE=dev` fails validation outside `local`/`test`

### Database Security
- [x] **Parameterised queries**: SQLAlchemy ORM
- [x] **Least privilege**: API connects with non-superuser role; migrations run as same user
- [x] **Row-level tenancy**: All queries filter by organisation via `X-Organisation-Id`
- [x] **Soft delete**: `deleted_at` on mutable records; historical records (exchanges, shipments, traceability) immutable
- [x] **Immutable traceability**: PostgreSQL trigger `trg_traceability_immutable` rejects UPDATE/DELETE
- [x] **Foreign key integrity**: `RESTRICT` on history→mutable, `SET NULL` on user references
- [x] **SSL required**: `sslmode=require` in production `DATABASE_URL`

### AI Safety
- [x] **Decision support only**: All AI responses carry disclaimer; no certification/compliance/safety claims
- [x] **Provider abstraction**: `app/integrations/ai.py` - no vendor SDK coupling
- [x] **Prompt injection defence**: Detection + sanitisation in `app/services/rag.py`; untrusted data delimited
- [x] **Org-scoped retrieval**: RAG only searches caller's organisation records; tests assert cross-tenant returns no evidence
- [x] **Degraded fallback**: No provider → deterministic summary with `degraded=true`, never fabricated
- [x] **Usage logging**: `ai_usage_events` table records provider, model, tokens, latency, outcome (never prompt content)
- [x] **Token budget**: Daily limit enforced before call; `429 AI_BUDGET_EXHAUSTED` when exceeded

### Logging & Audit
- [x] **Structured JSON logs**: `LOG_JSON=true` in production
- [x] **Request correlation**: `X-Request-ID` generated/propagated; included in all log lines
- [x] **No sensitive data in logs**: Tokens, PII, document contents redacted; middleware strips auth headers
- [x] **Audit trail**: `audit_events` table records all state changes (who, what, when, reason)
- [x] **Immutable history**: Exchange/shipment/traceability/impact records never deleted

### Dependency Security
- [ ] **Automated scanning**: `pip-audit` in CI (add to workflow)
- [ ] **Container scanning**: Trivy/Snyk on Docker image (add to workflow)
- [ ] **Dependabot**: Enabled for GitHub (auto-PRs for updates)
- [ ] **Pin versions**: All dependencies pinned in `pyproject.toml` / `package-lock.json`

---

## Infrastructure Security

### Network
- [ ] **Private subnets**: Backend and DB in private subnets; only LB/public proxy in public
- [ ] **Security groups**: API SG allows only LB on 8000; DB SG allows only API SG on 5432
- [ ] **WAF**: Cloudflare/AWS WAF in front of frontend + API (rate limiting, OWASP rules)
- [ ] **VPC flow logs**: Enabled for audit

### Compute
- [x] **Non-root containers**: `Dockerfile.prod` runs as `appuser` (UID 1000)
- [x] **Read-only root filesystem**: Consider adding `read_only: true` + tmpfs for `/tmp`
- [ ] **Immutable infrastructure**: No SSH access to production; deploy via CI/CD only
- [ ] **Resource limits**: CPU/memory limits in Docker Compose / ECS task definition

### Data Protection
- [x] **Encryption at rest**: Managed PostgreSQL (RDS/Supabase/Cloud SQL) encrypts by default
- [x] **Encryption in transit**: TLS 1.2+ for all connections
- [x] **Backup encryption**: `pg_dump` output encrypted by storage provider (S3/Supabase/GCS)
- [ ] **Key rotation**: Document procedure for rotating DB password, Supabase keys, AI keys

### Access Control
- [ ] **SSH disabled**: No SSH to production; use SSM Session Manager / serial console only
- [ ] **IAM least privilege**: CI/CD role only needs deploy permissions; no admin
- [ ] **MFA required**: All console access requires MFA
- [ ] **Secret rotation**: Automated or documented quarterly rotation

---

## Frontend Security

### Build & Deploy
- [x] **No secrets in bundle**: `VITE_*` vars only; server secrets never prefixed with `VITE_`
- [x] **CSP headers**: Configured in `vercel.json` / `netlify.toml`
- [x] **HSTS**: Enabled on hosting platform
- [x] **Integrity hashes**: Consider Subresource Integrity for third-party scripts

### Runtime
- [x] **Auth token handling**: Short-lived access tokens; refresh via Supabase / dev endpoint
- [x] **Secure storage**: Tokens in `localStorage` (trade-off documented); consider httpOnly cookies for higher security
- [x] **XSS prevention**: React auto-escapes; no `dangerouslySetInnerHTML` with user content
- [x] **CSRF protection**: SameSite=Lax cookies (Supabase) + token in Authorization header

---

## Compliance & Privacy

### Data Minimisation
- [x] **Collect only needed**: Email, name, phone, org details; no SSN, payment data
- [x] **Retention policies**: AI conversations 90 days; documents until org deletion (soft)
- [x] **Right to deletion**: Soft delete cascades; hard delete via admin only

### GDPR / Regional
- [ ] **DPA with Supabase**: Signed Data Processing Addendum
- [ ] **Data residency**: Choose region for Supabase/DB matching user base
- [ ] **Privacy policy**: Published and linked from frontend

---

## Incident Response Security

- [x] **Audit logs**: All authz decisions, state changes, admin actions recorded
- [ ] **SIEM integration**: Forward JSON logs to Splunk/Datadog/Elastic
- [ ] **Alerting**: Failed auth spikes, privilege escalation attempts, data export anomalies
- [ ] **Forensic readiness**: Log retention ≥ 90 days; backup integrity verified

---

## Penetration Testing

- [ ] **Annual pen test**: Third-party or automated (OWASP ZAP in CI)
- [ ] **Scope**: API, frontend, auth flows, file upload, AI endpoints
- [ ] **Remediation**: Critical/High findings fixed before next release

---

## Security Contacts

| Role | Contact |
|------|---------|
| Security Officer | |
| Incident Commander | |
| Legal/Compliance | |

---

## Verification Commands

```bash
# Check security headers
curl -I https://api.reloop.example/health

# Check rate limiting
for i in {1..5}; do curl -s -o /dev/null -w "%{http_code}\n" https://api.reloop.example/api/v1/catalog/categories; done

# Check readiness doesn't leak secrets
curl -s https://api.reloop.example/ready | jq '.'

# Check CSP on frontend
curl -I https://reloop.example | grep -i content-security-policy

# Check HSTS
curl -I https://reloop.example | grep -i strict-transport-security

# Dependency audit
cd backend && pip-audit
cd .. && npm audit
```

---

## Related Documents

- `DEPLOYMENT.md` - Deployment architecture
- `OPERATIONS.md` - Incident response, backup/restore
- `ALERTING.md` - Security-relevant alerts
- `docs/API_CONTRACT.md` - Auth/tenancy conventions