# ReLoop Phase 09 — Frontend/API contract matrix

Generated from `backend/openapi.json` (101 schemas, 73 routes) and the typed client in
`src/services/api.ts`. Regenerate types with `npm run types:api` after exporting the
contract with `backend/scripts/export_openapi.py`.

- Base URL: `VITE_API_BASE_URL` (only `VITE_*` values reach the browser; no server secrets).
- Envelope: success `{success, data, meta.request_id}`; error
  `{success:false, error:{code, message, details, context, request_id}}`.
- Auth: `Authorization: Bearer <token>`; `X-Organisation-Id` selects the active organisation.
  Dev mode mints tokens through `POST /api/v1/auth/dev-token`; production uses Supabase JWTs.
- Paging: `?page&page_size` → `{items, page, page_size, total, pages, has_next}`.
- Cross-tenant access returns `404` by design.

## Page and component coverage

| UI surface | API method + endpoint | Request / response schema | Auth | States handled |
| --- | --- | --- | --- | --- |
| `LoginPage`, landing auth dialog | `POST /auth/v1/token` (Supabase) or `POST /api/v1/auth/dev-token`; `GET /api/v1/me` | `DevTokenRequest` → `DevTokenResponse`; `MeResponse` | Public sign-in | validation, invalid credentials, network, session-expired notice |
| `SignUpPage` | Supabase `signup` or dev token; `PATCH /api/v1/me` | `UserUpdate` → `UserRead` | Bearer | validation, duplicate email, recoverable failure keeps input |
| `ForgotPasswordPage` | Supabase `recover` or explicit dev-mode notice | — | Public | validation, provider error, honest dev limitation |
| `OnboardingPage` | `POST /api/v1/organisations`; `PATCH /api/v1/me` (phone) | `OrganisationCreate` → `OrganisationRead` | Bearer | per-step validation, server error, duplicate org name |
| `RequireAuth`, `AppShell`, `SessionWatcher` | `GET /api/v1/me`, `GET /api/v1/me/organisations` | `MeResponse` | Bearer | 401 → refresh → sign-in with explanation; role/verification badges |
| `DashboardPage` | `GET /impact/summary`, `/inventory`, `/listings?own_only=true`, `/exchanges` | `ImpactSummary`, `Page<InventoryItemRead>`, `Page<ListingRead>`, `Page<ExchangeRead>` | Bearer + org | loading skeleton, empty, server error |
| `MarketplacePage` | `GET /listings`, `/catalog/categories`, `/listings/{id}`; `POST /listings/{id}/inquiries` | `ListingQuery` → `Page<ListingRead>`; `ListingDetail`; `InquiryCreate` | Bearer | loading, empty, 404, 409 insufficient quantity, pagination, network |
| `InventoryPage` | `GET/POST /inventory`, `PATCH /inventory/{id}`, `POST /inventory/{id}/archive`; `POST /listings`, `/listings/{id}/publish|archive`; `GET /documents` | `InventoryItemCreate/Update`; `ListingCreate`; `DocumentRead` | Member write; owner/admin review | field validation, duplicate submit guard, forbidden, conflict |
| `VerificationPage` | `POST /documents/upload-url`, `PUT` pre-signed/local URL, `GET /documents`, `GET /documents/{id}/extraction`, `POST /documents/{id}/extraction/text|runs`, `POST /documents/{id}/extraction/review` | `DocumentUploadUrl`, `DocumentExtractionRead`, `ExtractionReview` | Owner/admin review | upload failure, extraction failure, pending review, provenance shown |
| `MatchesPage` | `GET/POST /requirements`, `PATCH /requirements/{id}`, `POST /requirements/{id}/status|matches|matches/recompute`; `GET /matches`, `PATCH /matches/{id}/status`; `GET /requirements/{id}/alternatives` | `RequirementCreate`, `MatchRead`, `AlternativeRead` | Bearer + org | empty matches, missing evidence, explanation caveat, not-found |
| `AlternativesPage` | `GET/POST /alternatives`, `PATCH /alternatives/{id}` | `AlternativeRead`, `AlternativeCreate` | Owner/admin to curate | loading, empty, forbidden, validation |
| `ExchangesPage` | `GET /inquiries`, `POST /inquiries/{id}/status`, `POST /exchanges`, `GET /exchanges/{id}`, `POST /exchanges/{id}/transition`, `POST /exchanges/{id}/shipments`, `POST /shipments/{id}/transition` | `InquiryStatusUpdate`, `ExchangeCreate`, `TransitionRequest`, `ShipmentCreate` | Side-specific transitions; reason required to reject/cancel | forbidden action hidden; conflict, insufficient quantity, idempotent retry |
| `LogisticsPage` | `GET /shipments`, `PATCH /shipments/{id}`, `POST /shipments/{id}/transition`, `POST /logistics/estimates`, `GET /logistics/consolidation-suggestions` | `Page<ShipmentRead>`, `ShipmentUpdate`, `RouteEstimate` | Bearer | loading, empty, provider-unavailable disclaimer |
| `TraceabilityPage` | `GET /traceability`, `GET /exchanges/{id}/traceability`, `POST /exchanges/{id}/traceability/{event_id}/corrections` | `Page<TraceabilityEventRead>`, `TraceabilityCorrectionCreate` | Authorised parties | chronological events, 404 for cross-org/forged id, empty history |
| `ImpactPage` | `GET /impact/summary`, `GET /impact/records` | `ImpactSummary`, `Page<ImpactRecordRead>` | Bearer + org | measured vs unavailable factors, methodology, empty |
| `AssistantPage` | `POST /assistant/ask` | `AssistantAsk` → `AssistantAnswer` | Bearer + org | degraded provider, budget exhausted (`AI_BUDGET_EXHAUSTED`), citations, caveat |
| `SettingsPage` | `PATCH /organisations/{id}`, `GET /organisations/{id}/members`, `PATCH .../members/{id}`, `GET .../audit-events`; `PATCH /me` | `OrganisationUpdate`, `MemberRead`, `MemberUpdate`, `AuditEventRead` | Owner/admin | forbidden, last-owner conflict, validation, audit list |
| `ProfilePage` | `PATCH /api/v1/me` | `UserUpdate` → `UserRead` | Bearer | validation, preserved input |
| Platform verification (operations API, no product UI) | `POST /organisations/{id}/verification-review` | `VerificationUpdate` | Reviewer token subject in `PLATFORM_REVIEWER_SUBJECTS` | forbidden unless configured reviewer |

## Error handling standard

`ApiError` in `src/services/http.ts` carries `status`, stable `code`, `details[]`,
`context`, `requestId` and a `fieldErrors` map. Screens render `ErrorState` for
recoverable failures with retry, `FormAlert` for form-level errors, and inline field
messages that keep the user's input. Duplicate mutations are blocked while pending;
`Idempotency-Key` is sent for exchange transitions and submissions.

## Contract verification

- `backend/scripts/export_openapi.py` exports `backend/openapi.json`.
- `scripts/gen-api-types.mjs` emits `src/types/api.generated.ts` including `API_ROUTES`.
- `src/test/apiClient.test.ts` verifies envelope parsing, field details, network and
  cancellation behaviour.
- Playwright journeys exercise every endpoint above through the real UI.
