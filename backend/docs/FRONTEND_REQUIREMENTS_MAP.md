# Frontend → Backend Requirements Map

Audit performed on the implemented ReLoop frontend in this repository
(`src/app/App.tsx`, `src/features/**`, `src/services/demoService.ts`,
`src/types/platform.ts`, `src/store/useWorkspaceStore.ts`). Only behaviour that
actually exists in the UI is treated as a requirement; empty states and
placeholders are called out separately.

## Routes and what they require

| Route | Implemented UI | Backend requirement |
| --- | --- | --- |
| `/` | Marketing landing, sign-in/join dialogs | None (static) |
| `/login` | Email + password form, client-side validation | Supabase Auth handles credentials; API only verifies tokens |
| `/sign-up` | Full name, email, company, industry, phone, location, organisation role, password; verify-email screen | User provisioning from verified token; organisation creation; owner membership |
| `/forgot-password` | Email reset form | Supabase Auth (no API surface) |
| `/onboarding` | 6 steps: org name, industry, location, network role, material interests, optional verification documents | Organisation create/update, `organisation_material_interests`, private document upload |
| `/app/dashboard` | 4 KPI cards (active listings, potential matches, pending inquiries, exchanged volume), recommended matches table, recent activity, marketplace table | Org-scoped counts + listing/match/activity feeds |
| `/app/marketplace` | Search by material/location, category filter, table (ID, material, category, volume, location), save listing, inspect dialog → inquiry form (buyer org, requested volume, message) | Published listing feed with filters; saved listings (local); inquiry create |
| `/app/inventory` | Add-material dialog (title, category, quantity, grade, location) saving as draft; table with status and Publish action | Inventory CRUD, draft listing create, publish transition, unit handling |
| `/app/matches` | Table (material, target industry, score, compare button), property comparison dialog (source vs target, aligned flag), missing evidence list | Requirements, matches with score/explanation/comparison/evidence and rule/model version |
| `/app/verification` | Upload assay file (with material name), simulated extracted properties, status badges (`Verified`, `Pending Assay`, `Requires Info`, `Confirmed`, `Rejected`), Confirm/Reject | Private document metadata + extraction state + human review state |
| `/app/alternatives` | Empty state only ("select a material stream") | No backend until the discovery workflow is specified |
| `/app/logistics` | Shipment table (route, cargo, state), state select `Scheduled → In Transit → Delivered`, "Create Sample Exchange" | Exchanges, shipments, whitelisted status transitions, traceability events |
| `/app/traceability` | Timeline of events (title, actor, detail, timestamp) | Append-only traceability feed scoped to the tenant |
| `/app/impact` | Three illustrative metrics (diverted volume, avg haulage distance, verified batches) labelled sample | Impact records with methodology/inputs/outputs/assumptions/confidence + aggregates |
| `/app/assistant` | Chat input, "ready for backend integration" notice | Conversation + message persistence with retention; no model call yet |
| `/app/settings` | Organisation name field, save preferences | Organisation update (admin/owner) |
| `/app/profile` | Full name, business email | User profile read/update (read-only API in Phase 06) |

## Data shapes observed in the frontend

* `User`: id, fullName, email, phone, role, organisationId — **single org** in the
  type, but the shell switcher (`SAMPLE_ORGS`) and `activeOrgId` store imply
  multiple memberships.
* `Organisation`: name, industry, location (free text), role
  (`Supplier | Receiver | Both`), verified boolean.
* `MaterialListing`: id (`MAT-104` style), organisationId, materialId, title,
  category, quantity as a display string (`"42 MT"`), grade, location, status
  (`Draft | Active | Pending Verification | Matched | Archived`), updatedAt,
  `isDemo`.
* `BuyerRequirement`: targetIndustry, desiredCategory, minVolume, maxDistanceKm.
* `Match`: listingId, material, targetIndustry, compatibilityScore (0–100),
  estimatedVolume, distanceKm, status (`Recommended | In Review | Accepted`),
  propertyComparison[{property, source, target, aligned}], missingEvidence[].
* `Verification`: batchCode, material, labStatus, submittedAt,
  extractedProperties[{key, value, confidence}].
* `Inquiry`: listingId, listingTitle, buyerOrg (free text), requestedVolume
  (string), message, status (`Pending | Reviewed`).
* `Exchange`: listingId, material, supplierOrg, receiverOrg, volume (string),
  status (`Initiated | Active | Completed`).
* `Shipment`: exchangeId, route, material, carrier, eta, state
  (`Scheduled | In Transit | Delivered`).
* `TraceabilityEvent`: exchangeId, timestamp, title, actor, detail.
* `ImpactRecord`: label, value (display string), note.
* `ActivityItem`: action, subject, timestamp, type
  (`listing | match | verification | logistics`).

## Requirement gaps and decisions taken

The frontend is a demo shell with several display-only strings. These decisions
let the schema be built without inventing workflows that the UI does not show:

1. **Quantities.** UI stores `"42 MT"` / `"8.5 MT"`. Backend splits this into
   `numeric(18,4)` quantity plus an explicit unit enum (`kg, mt, t, l, m3, pcs`).
   Floats are never used. `MT` maps to `mt`.
2. **Categories.** UI has free-text categories ("Mineral Fines", "Non-Ferrous
   Metal", "Polymers", "Industrial Slag"). Backend adds a `material_categories`
   taxonomy with stable codes (`mineral_fines`, `non_ferrous_metal`, `polymers`,
   `industrial_slag`) and a `materials` table for canonical names/grades.
3. **Organisation location.** UI uses one free-text string. Backend keeps
   `location_text` on inventory/requirements and structured address/coordinates
   on `organisations`; distance is stored on matches (no live geocoding yet).
4. **Verification.** UI collapses lab status and reviewer status into one field.
   Backend splits into `extraction_status` (pending/extracted/failed/
   not_applicable) and `review_status` (pending/confirmed/rejected), plus
   `material_documents` for the private file.
5. **Organisation verification.** UI shows `verified: boolean`. Backend uses
   `verification_status` (pending/verified/rejected) and publishes an unverified
   organisation's listing as `pending_verification` until verified.
6. **Inquiry parties.** UI captures buyer organisation as free text. Backend
   requires an authenticated organisation and stores buyer + supplier ids;
   self-inquiry is rejected.
7. **Saved listings.** UI saves to localStorage; backend has no saved-listings
   table because the feature is device-local. Promote it to a table if it should
   sync across devices.
8. **Dashboard metrics / activity.** Hardcoded sample numbers in the frontend.
   Backend exposes computable primitives (listings, matches, inquiries,
   exchanges, impact) and impact aggregates; no activity feed table is added
   because it is derived data.
9. **Impact.** Only illustrative strings exist. Backend stores methodology
   version, inputs, outputs, assumptions and confidence, and aggregates diverted
   quantity per unit and CO₂e. No emission-factor methodology is invented.
10. **Alternatives.** Empty state only — no schema or endpoint.
11. **Assistant.** UI is a stub. Backend stores conversations/messages with a
    90-day default retention; model invocation is a later phase behind
    `app/integrations/ai.py`.
12. **Roles.** UI has organisation role (Supplier/Receiver/Both) and a role on the
    user type. Backend separates `organisations.org_role` (marketplace posture)
    from `organisation_members.role` (owner/admin/member/viewer permissions).

## Open questions for the frontend owner (needed before extending the schema)

1. May one user belong to several organisations, and may they act for an
   organisation they only recently joined? **Assumed yes** (workspace switcher);
   membership is explicit and re-checked per request.
2. Should an exchange be initiated only by the listing owner (supplier), or can a
   buyer initiate one from an accepted inquiry? **Assumed supplier-initiated**,
   with inquiries as a separate pre-exchange step.
3. Must an inquiry be accepted before an exchange can be created? **Assumed no**
   (no acceptance gate in the UI contract); confirm if the workflow requires it.
4. Are partial shipments of one exchange allowed? **Assumed no** in Phase 06:
   an exchange has one quantity and optionally several shipments, but reserved
   quantity is allocated once.
5. What is the verification rule that promotes a listing to "Verified" — lab
   assay only, or facility document review too? **Assumed human review after
   extraction**, and organisation verification is separate.
6. Which roles may publish listings and respond to inquiries? **Assumed**
   owner/admin/member may publish, viewers may not submit inquiries.
7. Is pricing/currency in scope? No price fields exist in the UI, so `terms` is
   stored as JSON only.
8. What retention applies to assay documents and AI conversations? **Assumed**
   90 days for conversations; documents retained until organisation deletion
   (soft delete) — confirm.
9. Should logistics evidence documents be mandatory to mark a shipment
   delivered? **Assumed optional** (`evidence_document_id` nullable).
10. Confirm the impact methodology and unit-mixing rules before real metrics are
    published; current API aggregates per unit and never combines them.

## API contract approach (for review)

* JSON uses `snake_case`; the frontend maps to its camelCase types in a thin
  client. Quantities are decimal strings.
* Every protected request carries `Authorization: Bearer <token>` and optionally
  `X-Organisation-Id`. Cross-tenant access returns `404`.
* Errors share one envelope: `{"error": {"code", "message", "details",
  "request_id"}}`.
* This document plus [`API_CONTRACT.md`](API_CONTRACT.md) and
  [`ER_DIAGRAM.md`](ER_DIAGRAM.md) are the artefacts for frontend-owner sign-off.
