# Idempotency and concurrency

## Idempotency keys

Retry-prone mutations accept `Idempotency-Key: <value>`:

| Endpoint |
| --- |
| `POST /api/v1/exchanges` |
| `POST /api/v1/exchanges/{id}/transition` |
| `POST /api/v1/shipments/{id}/transition` |
| `PATCH /api/v1/inquiries/{id}/status` |

Behaviour (`app/services/idempotency.py`):

1. Scope is `(organisation_id, endpoint, idempotency_key)`. The same key in a
   different organisation is a different key.
2. The request body is hashed. The first successful call stores the response
   status and body for 24 hours.
3. A retry with the same key and the same body replays the stored response and
   status. The mutation is **not** re-executed.
4. A retry with the same key but a different body returns
   `409 IDEMPOTENCY_KEY_REUSED`.
5. If two requests race, the unique constraint picks one winner; the loser
   rolls back and replays the winner's stored response instead of applying its
   side effects twice.

Only successful responses are stored. A failed request does not burn the key.

Example:

```bash
curl -X POST "$API/api/v1/exchanges" \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Organisation-Id: $ORG" \
  -H "Idempotency-Key: 9f2b-create-exchange-1" \
  -H "Content-Type: application/json" \
  -d '{"listing_id":"...","quantity":"18","receiver_organisation_id":"..."}'
```

## Concurrency

- Exchange creation locks the listing and inventory row (`FOR UPDATE`) before
  reading availability, so concurrent requests cannot both reserve the last
  tonne.
- Transitions lock the exchange row, then the listing and inventory rows when
  releasing or consuming a reservation.
- Availability is always computed as `quantity - quantity_reserved`, never
  from a cached counter.
- `409 INSUFFICIENT_QUANTITY` includes `context.available` and
  `context.unit` so the caller can retry with a valid quantity.
- Match recomputation is deterministic and upserts on
  `(requirement_id, listing_id, rule_version)`, so concurrent recomputes
  converge on the same rows.

## Audit

Every lifecycle change writes:

- a traceability event (material chain of custody), and
- an `audit_events` row with actor, organisation, from/to state, reason and
  request id.

Traceability rows are append-only at the database level.
