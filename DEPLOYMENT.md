# ReLoop Deployment Guide

## Overview

This document provides the deployment architecture and procedures for the ReLoop system. Detailed backend-specific documentation is in `backend/docs/DEPLOYMENT.md`.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            PRODUCTION DEPLOYMENT                              │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────────┐   │
│  │    Frontend     │────▶│    Backend      │────▶│    Database         │   │
│  │  (Vercel/       │     │  (Docker/       │     │  (Managed          │   │
│  │   Netlify)      │     │   Render/ECS)   │     │   PostgreSQL)       │   │
│  └─────────────────┘     └────────┬────────┘     └─────────────────────┘   │
│                                    │                                        │
│                    ┌───────────────┼───────────────┐                       │
│                    ▼               ▼               ▼                       │
│             ┌─────────────┐ ┌─────────────┐ ┌─────────────┐               │
│             │  Supabase   │ │   Object    │ │   AI        │               │
│             │   Auth      │ │   Storage   │ │   Provider  │               │
│             └─────────────┘ └─────────────┘ └─────────────┘               │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Quick Deployment Commands

### Frontend (Vercel/Netlify)
- Connect GitHub repository
- Build: `npm run build` | Output: `dist/`
- Environment variables: `VITE_API_BASE_URL`, `VITE_AUTH_MODE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

### Backend (Docker)
```bash
# Production
cd backend
cp .env.production.example .env.production
# Fill in production secrets (use secret manager!)
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# Staging
cd backend
cp .env.staging.example .env.staging
# Fill in staging secrets (SEPARATE from production)
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build
```

### CI/CD (GitHub Actions)
- **Staging**: Auto-deploys on push to `main` (`.github/workflows/deploy-staging.yml`)
- **Production**: Manual workflow dispatch with tag + `DEPLOY` confirmation (`.github/workflows/deploy-production.yml`)

## Pre-Deployment Checklist

See `backend/docs/DEPLOYMENT.md#pre-launch-checklist` for complete list.

Key items:
- [ ] All CI workflows pass
- [ ] `release_preflight.py` passes against production config
- [ ] Managed PostgreSQL with backups + PITR
- [ ] Supabase Auth configured with production URLs
- [ ] TLS certificates valid
- [ ] Rate limiting ≥ 30/min
- [ ] Security headers + HSTS enabled
- [ ] Backup/restore tested
- [ ] Rollback procedure documented

## Rollback Procedure

```bash
# On production server
cd /opt/reloop-production
# Revert to previous image tag
sed -i "s|IMAGE_TAG=.*|IMAGE_TAG=previous-working-tag|" .env.production
docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```

## Monitoring

- **Health**: `GET /health` (liveness), `GET /ready` (readiness + dependencies)
- **Metrics**: `GET /metrics` (Prometheus)
- **Alerting**: See `backend/docs/ALERTING.md`

## Documentation References

| Document | Location |
|----------|----------|
| Detailed Deployment Guide | `backend/docs/DEPLOYMENT.md` |
| Operations & Incident Response | `backend/docs/OPERATIONS.md` |
| Security Hardening | `backend/docs/SECURITY.md` |
| Alerting Rules | `backend/docs/ALERTING.md` |
| Handover Package | `backend/docs/HANDOVER.md` |
| API Contract | `backend/docs/API_CONTRACT.md` |
| Database Schema | `backend/docs/SCHEMA.md` |