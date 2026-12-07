# ReLoop Phase 09 — Staging gate report

Date: 2026-12-07 · Environment: local staging (non-production credentials, synthetic data)

## Scope validated

The React/Vite frontend is connected to the FastAPI backend for auth/profile,
organisation onboarding, inventory, marketplace, requirements/matches, inquiries and
exchanges, logistics, traceability, impact, assistant and settings. The existing
visual design, route structure, responsive layout and scroll-frame landing animation
were preserved; no generic dashboard replaced them.

## Environment

| Component | Configuration |
| --- | --- |
| API | FastAPI, `APP_ENV=local`, `AUTH_MODE=dev`, local PostgreSQL 18 (`reloop`), Alembic at head `6459f6b4b5e8` |
| Auth | Dev tokens via `POST /api/v1/auth/dev-token`; Supabase JWT path unchanged for production |
| Storage | `STORAGE_BACKEND=local` (staging only), files under `backend/var/e2e-documents` |
| AI / routing | Providers disabled (`AI_PROVIDER=disabled`, `ROUTING_PROVIDER=disabled`) to exercise degraded paths |
| Frontend | Vite dev server, `VITE_API_BASE_URL=http://127.0.0.1:8000`, `VITE_AUTH_MODE=dev` |
| Browser | Playwright Chromium (headless shell), desktop 1440×900 and mobile 390×844 viewports |
| Synthetic data | Accounts, organisations and listings use an `(E2E)` suffix and `@e2e.reloop.local` addresses |

All data created by the suite is labelled synthetic. The database is the local
development database, not a production instance.

## Automated results

| Check | Command | Result |
| --- | --- | --- |
| Backend lint | `ruff check app tests scripts` (from `backend/`) | passed |
| Backend tests | `pytest` (from `backend/`) | **45 passed** |
| Frontend types | `npm run typecheck` | passed |
| Frontend unit/component tests | `npm test` | **12 passed** (4 files) |
| Production build | `npm run build` | passed (largest chunk 930 kB, warning only) |
| Contract generation | `backend/scripts/export_openapi.py` + `npm run types:api` | 101 schemas, 73 routes emitted |
| E2E journeys | `npx playwright test` | **8 passed** |

### End-to-end journeys

1. **Supplier → buyer exchange (full)**: sign-up → onboarding → draft inventory →
   report upload (`PUT /documents/{id}/content`) → regex extraction → human approval
   → platform verification → listing publication → buyer requirement → deterministic
   match with "decision support" explanation → inquiry (invalid quantity first, then
   valid) → supplier accepts → exchange requested → accepted → confirmed → in transit
   → shipment in transit/delivered → receiver confirms delivery → exchange completed
   → traceability shows requested, accepted, confirmed, in transit, delivered and
   completed events → impact shows 10 MT diverted and "Not reported" for CO2e
   (no sourced factor configured) → methodology visible.
2. **Network interruption**: aborted listings request shows "Could not load this
   data"/"could not be reached"; retry after the network returns loads the marketplace.
3. **Unrecoverable session**: tampered/expired token with no refresh identity returns
   to sign-in with "Your session expired. Sign in again to continue."
4. **Cross-organisation / forged id**: unknown exchange id on traceability renders
   "Not found" and leaks no events.
5. **AI outage**: assistant answers with the deterministic fallback, "Provider
   unavailable; answered without a model", and the decision-support caveat.
6. **Responsive regression**: desktop and mobile landing pages show the hero and
   scroll canvas with no horizontal overflow; the mobile drawer opens.
7. **Reduced motion**: with `prefers-reduced-motion: reduce` the background canvas,
   hero and scroll interaction render without page errors.

### Backend coverage highlights

- Dev-token subject derivation, rejection outside dev mode, and organisation bootstrap.
- Local storage upload, content route, size/type enforcement and tenant scoping.
- Tenant isolation (cross-org reads/writes return 404) and role enforcement.
- Exchange/shipment state machines, idempotency and inquiry side rules.
- Extraction review permissions and mandatory human approval.
- Impact provenance, assistant degradation and budget errors.

## Manual acceptance

An automated browser walkthrough of every journey above was performed in Chromium.
A human acceptance review with the frontend owner has **not** been recorded in this
report; it remains required before production approval.

## Known limitations and defects

1. **Supabase not exercised in staging.** Sign-in uses the dev-token driver because no
   Supabase project credentials were supplied. The Supabase auth path is implemented
   but verified only by type/build, not end-to-end.
2. **Local filesystem storage.** Cloud pre-signed upload and extraction of binary
   documents (PDF) were not exercised; extraction is regex-based text matching.
3. **Platform verification has no product UI.** The reviewer decision is an
   operations-only endpoint; the E2E suite calls it directly, as operations would.
4. **AI and routing providers disabled.** Only degraded behaviour and citations from
   local records were verified; no external model output was tested.
5. **Browser matrix.** E2E ran in Chromium only. Firefox and WebKit are not installed
   in this environment, so cross-browser regression remains open.
6. **Reduced motion.** The canvas animation does not currently disable itself for
   `prefers-reduced-motion`; the regression check confirms it renders without errors
   but the motion-preference behaviour is a known gap.
7. **Synthetic records persist** in the local database after the run (names contain
   `(E2E)`); they are not automatically removed.
8. **Bundle size warning** (930 kB main chunk) and an ineffective dynamic-import
   warning for `authApi.ts`; neither blocks the gate.

No functional defects were open at the end of this run.
