# AI and industrial intelligence (Phase 08)

**Non-negotiable:** every feature here is **decision support**. Nothing in this
API certifies a material, clears hazardous waste, proves legal compliance or
verifies a laboratory result. Human review is required wherever a decision
depends on it, and the response bodies say so.

## 1. Explainable matching

`app/services/matching.py`, rule version `match-v1`.

Two stages:

1. **Hard filters** (`_eligible`): category, listing status, availability,
   distance limit, required-property vetoes. A candidate that fails is
   `rejected` and never scored.
2. **Weighted ranking**: property similarity, application fit, quantity fit,
   distance, evidence quality and freshness. Weights are constants in
   `DEFAULT_WEIGHTS`; no LLM participates in scoring.

Each `material_matches` row stores:

- `score` (0–100) and `classification` (`exact` / `potential` /
  `requires_review`),
- `factors` — every factor's weight, normalised value and rationale,
- `property_comparison` and `missing_evidence`,
- `inputs` — the requirement and listing snapshot used,
- `input_hash` — SHA-256 of that snapshot,
- `rule_version`.

Recompute is deterministic: same inputs produce the same score and hash.
`POST /requirements/{id}/matches/recompute` exposes this, and the integration
tests assert hash stability across SQLite persistence.

`exact` requires a high score, **all** factors known and no property mismatch.
Missing evidence downgrades a candidate to `potential` or `requires_review` and
is listed, never guessed.

## 2. Alternatives

`GET /requirements/{id}/alternatives` returns curated mappings and taxonomy
candidates. Each suggestion carries:

- `known_properties`, `missing_information` (per required property),
- `required_checks` (the human checks before use),
- `evidence_note`, `confidence` and a `disclaimer`.

Owners/admins can curate mappings (`POST /alternatives`) and approve or
suppress them (`PATCH /alternatives/{id}`). Suppressed mappings are never
proposed. Platform-curated rows (`organisation_id = NULL`) are visible to all;
organisation rows are tenant-private.

## 3. Document extraction

`app/services/extraction.py`, extractor version `extract-v1`.

- Extraction runs are stored separately (`document_extraction_runs`) with
  provider, model version, status, error and timestamps. A failed run never
  deletes or replaces the original file.
- Fields carry provenance: page, character span, method and extraction time.
- Extracted values are written to `extracted_data` with
  `status = "pending_review"` and `review_status = pending`.
- **A human reviewer must approve or correct values.** Review stores
  `reviewed_by_user_id`, `reviewed_at`, notes and corrected fields
  (`method = "human_correction"`).

The text endpoint (`/extraction/text`) is a deterministic regex extractor and
worker hand-off. OCR for scanned PDFs/images is not implemented; unsupported
formats fail explicitly rather than returning invented values.

## 4. Assistant (RAG)

`app/services/rag.py`, endpoint `POST /assistant/ask`.

- Retrieval is scoped to the caller's **active organisation only**: own
  listings, requirements, documents and exchanges. There is no cross-tenant
  retrieval and tests assert that a second organisation receives no evidence.
- Retrieved text is sanitised (control characters stripped, length bounded)
  and delimited as untrusted data. Prompt-injection patterns are detected and
  reported in `warnings`; the content is never followed as instructions.
- Answers include `evidence` (source type/id/label/excerpt/classification),
  `evidence_quality` (`evidence_backed` / `requires_review` / `no_evidence`)
  and `warnings`.
- The system prompt forbids safety, certification, equivalence, compliance and
  laboratory claims.
- With no provider configured, the assistant returns a deterministic summary of
  the evidence with `degraded = true`. It never fabricates an answer.

## 5. Provider boundary

`app/integrations/ai.py`:

- Plain HTTP OpenAI-compatible client; no vendor SDK.
- Timeout, one retry on 5xx/transport errors, per-provider circuit breaker
  (3 consecutive failures → open for 60 s).
- Usage is recorded in `ai_usage_events` (provider, model, tokens, latency,
  outcome, request id) — never prompt content.
- `AI_DAILY_TOKEN_BUDGET` is enforced before a call; exceeding it returns
  `429 AI_BUDGET_EXHAUSTED`.
- Errors are redacted: only error class names and upstream status codes are
  stored.

## 6. Impact

`app/services/impact.py`, methodology `impact-v1`.

- Diverted quantity is **measured** from completed exchanges.
- CO2e is reported only when a category factor is configured in
  `IMPACT_EMISSION_FACTORS` with a `source` and `version`. Otherwise
  `co2e_available = false` and `co2e_avoided_kg = null`.
- Responses include methodology, functional unit, boundary, baseline,
  geography, period, exclusions, measured vs estimated metrics, applied factor
  versions and a quality indicator. Unsupported metrics are omitted, not
  estimated.

## 7. Logistics

`app/integrations/logistics.py`:

- With `ROUTING_PROVIDER=openstreetmap`, OSRM road distance and duration are
  returned (`approximate = false`).
- Otherwise the estimate is straight-line haversine × 1.25 and is explicitly
  labelled `approximate = true` with a note saying it is not a road distance.
- Timeouts and provider errors degrade to the labelled approximation; a missing
  coordinate returns no estimate rather than an invented one.
- Consolidation suggestions group open shipments sharing a destination and
  carry a verification disclaimer. They are advisory only.

## Configuration

See `.env.example`: `AI_*`, `ROUTING_*`, `IMPACT_EMISSION_FACTORS` and
`PLATFORM_REVIEWER_SUBJECTS`.

## Evaluation and tests

`tests/test_intelligence.py` covers:

- deterministic matching and reproducible `input_hash`,
- disclosed missing evidence and suppression of alternatives,
- extraction provenance and mandatory human review,
- org-scoped assistant evidence and no-evidence handling,
- injection detection and sanitisation,
- degraded assistant without a provider,
- labelled logistics approximation,
- platform-reviewer verification and audit.
