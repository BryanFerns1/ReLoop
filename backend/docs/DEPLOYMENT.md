# ReLoop Deployment Guide

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Production                                │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────────────┐  │
│  │   Frontend  │    │   Backend   │    │     Database        │  │
│  │  (Vercel/   │◄───│  (Docker/   │◄───│  (Managed PostgreSQL│  │
│  │   Netlify)  │    │  Render/    │    │   + PITR Backups)   │  │
│  └─────────────┘    │   ECS/VM)   │    └─────────────────────┘  │
│         │           └──────┬──────┘             │               │
│         │                  │                    │               │
│         ▼           ┌──────▼──────┐    ┌────────▼────────┐     │
│  ┌─────────────┐    │   Supabase  │    │  Object Storage │     │
│  │   Auth      │    │   Auth      │    │  (Supabase      │     │
│  │  (JWTs)     │    │  (Verify)   │    │   Storage)      │     │
│  └─────────────┘    └─────────────┘    └─────────────────┘     │
│         │                                       │              │
│         ▼                                       ▼              │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │              AI Provider (OpenAI-compatible)            │   │
│  └─────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

---

## Frontend Deployment (Vercel / Netlify)

### Vercel

1. Connect repository to Vercel
2. Configure:
   - Framework: Vite
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Install Command: `npm ci`
3. Environment Variables:
   ```
   VITE_API_BASE_URL=https://api.reloop.example
   VITE_AUTH_MODE=supabase
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
4. Deploy - automatic on push to main

### Netlify

1. Connect repository to Netlify
2. Build settings (same as Vercel)
3. Add `netlify.toml` (already in repo)
4. Environment Variables (same as Vercel)
5. Deploy

### Required Headers (configured in vercel.json / netlify.toml)

- HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy
- Cache-Control for assets (1 year immutable) and index.html (no-cache)

---

## Backend Deployment

### Option A: Docker on VM (Current)

**Prerequisites:**
- Linux VM with Docker + Docker Compose
- Managed PostgreSQL (RDS, Cloud SQL, Supabase DB)
- Domain with TLS certificate (Let's Encrypt or ACM)
- Reverse proxy (Caddy, Nginx, Traefik) for TLS termination

**Setup:**
```bash
# On VM
mkdir -p /opt/reloop-production
cd /opt/reloop-production

# Copy docker-compose.prod.yml and .env.production.example
# Fill in .env.production with production values (use secret manager!)

# Pull and start
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# Verify
curl -sf http://127.0.0.1:8000/health
curl -sf http://127.0.0.1:8000/ready
```

**Reverse Proxy (Caddy example):**
```caddy
api.reloop.example {
    reverse_proxy 127.0.0.1:8000
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
    }
}
```

### Option B: Render

1. Create new Web Service
2. Connect repository
3. Settings:
   - Runtime: Docker
   - Dockerfile: `backend/Dockerfile.prod`
   - Build Command: (empty - Docker builds)
   - Start Command: (empty - Dockerfile has ENTRYPOINT)
4. Environment Variables: Add all from `.env.production.example`
5. Add managed PostgreSQL database
6. Configure custom domain + TLS

### Option C: AWS ECS / Google Cloud Run / Azure Container Apps

Similar pattern: container image from `Dockerfile.prod`, environment variables from secret manager, managed PostgreSQL.

---

## Database Setup

### Managed PostgreSQL (Required for Production)

| Provider | Setup Notes |
|----------|-------------|
| **Supabase** | Create project → Settings → Database → Connection pooling (PgBouncer) → Copy connection string |
| **AWS RDS** | Create instance → Parameter group: `shared_preload_libraries=pg_stat_statements` → Enable automated backups (7+ days) + PITR |
| **Google Cloud SQL** | Create instance → Enable automatic backups + PITR → Private IP + Cloud SQL Auth Proxy |
| **Azure Database for PostgreSQL** | Flexible Server → Enable zone-redundant HA → Backup retention 30 days |

**Required Extensions:** `uuid-ossp`, `pg_trgm` (for search), `btree_gin` (for composite indexes)

**Connection String Format:**
```
postgresql+psycopg://user:password@host:5432/dbname?sslmode=require
```

### Initial Migration

```bash
# First deployment only
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm api alembic upgrade head
```

---

## Supabase Auth Configuration

1. Create production Supabase project
2. Authentication → Settings:
   - Site URL: `https://reloop.example`
   - Redirect URLs: `https://reloop.example/**`
   - Enable email/password provider
   - Disable email confirmations (or configure SMTP)
3. Get JWT Secret or JWKS URL:
   - Settings → API → Project API Keys → `service_role` (for backend)
   - Settings → API → JWT Settings → Copy secret (legacy) or use JWKS
4. Add to backend `.env.production`

---

## Supabase Storage Configuration

1. Storage → Create bucket: `material-documents`
2. Policies:
   ```sql
   -- Private bucket: only authenticated users can upload to their org prefix
   CREATE POLICY "Users can upload to own org" ON storage.objects
   FOR INSERT WITH CHECK (
     bucket_id = 'material-documents' AND
     auth.uid()::text = (storage.foldername(name))[1]
   );
   ```
3. Get `service_role` key for backend (never expose to frontend)

---

## AI Provider Configuration

1. Choose provider (OpenAI, Azure OpenAI, self-hosted vLLM, etc.)
2. Create API key with limited scope/quota
3. Configure in `.env.production`:
   ```
   AI_PROVIDER=openai_compatible
   AI_BASE_URL=https://api.openai.com/v1
   AI_API_KEY=sk-...
   AI_MODEL=gpt-4o-mini
   AI_DAILY_TOKEN_BUDGET=40000
   ```
4. Backend enforces budget, timeouts, circuit breaker

---

## Routing Provider Configuration

For road-distance estimates (not straight-line):

1. **OSRM** (self-hosted or hosted):
   ```
   ROUTING_PROVIDER=openstreetmap
   ROUTING_BASE_URL=https://router.project-osrm.org
   ```
2. **Google Maps / Mapbox / GraphHopper**: Implement custom adapter in `app/integrations/logistics.py`

---

## Environment Variables Summary

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Managed PostgreSQL connection string |
| `SUPABASE_URL` | Yes | Production Supabase project URL |
| `SUPABASE_JWT_SECRET` | If legacy | HS256 secret (prefer JWKS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only storage access |
| `ALLOWED_ORIGINS` | Yes | JSON array of frontend origins (https only) |
| `PLATFORM_REVIEWER_SUBJECTS` | Yes | JWT `sub` values allowed to verify orgs |
| `RATE_LIMIT_PER_MINUTE` | Yes | ≥ 30 for production |
| `AI_API_KEY` | If AI enabled | Server-side only |
| `ROUTING_PROVIDER` | No | `disabled` or `openstreetmap` |
| `IMPACT_EMISSION_FACTORS` | No | JSON with sourced factors only |

---

## SSL/TLS

- **Frontend**: Handled by Vercel/Netlify (automatic)
- **Backend**: Terminated at reverse proxy (Caddy/Nginx/ALB)
- **Database**: `sslmode=require` in connection string
- **Storage**: Supabase Storage uses HTTPS
- **API → External**: All outbound HTTPS

---

## Scaling

| Component | Scaling Strategy |
|-----------|------------------|
| Frontend | CDN (automatic) |
| Backend API | Horizontal: increase `WEB_CONCURRENCY` or add containers |
| Database | Vertical (instance class) + read replicas for analytics |
| Storage | Supabase Storage (automatic) |
| AI | Provider handles; budget limits protect cost |

---

## DNS Configuration

| Record | Value |
|--------|-------|
| `reloop.example` | Vercel/Netlify CNAME |
| `api.reloop.example` | Backend load balancer / ALB / CNAME |
| `auth.reloop.example` | Supabase project domain (if custom) |

---

## Pre-Launch Checklist

- [ ] All CI workflows pass
- [ ] `release_preflight.py` passes against production config
- [ ] Managed PostgreSQL with backups + PITR
- [ ] Supabase Auth configured with production URLs
- [ ] Supabase Storage bucket + policies
- [ ] TLS certificates valid
- [ ] CORS origins exact (no wildcards with credentials)
- [ ] Rate limiting ≥ 30/min
- [ ] Security headers enabled
- [ ] HSTS enabled
- [ ] Structured JSON logging
- [ ] Prometheus `/metrics` accessible
- [ ] Alerting rules configured
- [ ] Backup/restore tested
- [ ] Rollback procedure documented
- [ ] Incident contacts updated