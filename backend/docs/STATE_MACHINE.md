# Exchange and shipment state machines

All transitions are validated in `app/services/commerce.py` and
`app/services/traceability.py`. Handlers only pass the requested target state;
business rules never live in the API layer.

## Exchange

```
requested ──accept(supplier)──▶ accepted ──confirm(both)──▶ confirmed
    │                              │                          │
    │                              │                          ├─dispatch(supplier)─▶ in_transit
    │                              │                          │                        │
    ├─reject(supplier)──▶ rejected │                          │                        ├─deliver(both)─▶ delivered
    │                              │                          │                        │                   │
    └─cancel(both)──────▶ cancelled└─cancel(both)──▶ cancelled └─cancel(both)──▶ cancelled                   └─complete(both)──▶ completed
```

Notes:

- `in_transit` is reachable only from `confirmed`; `delivered` only from
  `in_transit`; `completed` only from `delivered`.
- `rejected` is a supplier decision on a request that has not been accepted.
- `cancelled` requires a reason and is allowed from `requested`, `accepted` and
  `confirmed`. It is not allowed once material is in transit.
- `completed`, `rejected` and `cancelled` are terminal.
- Repeating the current status is a no-op (`200`), not an error.

### Inventory effects

| Event | Effect |
| --- | --- |
| create exchange (`requested`) | reserves quantity (`quantity_reserved += qty`), listing becomes `matched` |
| `rejected` / `cancelled` | releases the reservation, listing returns to `active` |
| `completed` | consumes the reservation (`quantity -= qty`), archives the listing when nothing remains |

Rows are locked with `SELECT … FOR UPDATE` so two concurrent requests cannot
over-allocate the same stock.

### API

`POST /api/v1/exchanges/{id}/transition`

```json
{"to_status": "accepted", "reason": null}
```

Errors:

- `409 INVALID_STATUS_TRANSITION` with `context.current`, `context.target`,
  `context.allowed` and `context.actor`.
- `400 REASON_REQUIRED` for `rejected` / `cancelled` without a reason.

`GET /api/v1/exchanges/{id}` returns `allowed_transitions` for the caller's side.

### Frontend labels

`ExchangeRead.frontend_status` maps the lifecycle onto the three existing UI
labels so the current frontend keeps working:

| Lifecycle | `frontend_status` |
| --- | --- |
| requested, accepted | Initiated |
| confirmed, in_transit, delivered | Active |
| completed | Completed |
| rejected | Rejected |
| cancelled | Cancelled |

## Shipment

```
scheduled ──dispatch──▶ in_transit ──deliver──▶ delivered
    │                        │
    └─cancel──▶ cancelled    └─fail──▶ failed
```

- A shipment may be planned while the exchange is `requested`, `accepted`,
  `confirmed` or `in_transit`.
- `cancelled` and `failed` require a reason.
- `delivered` requires `delivered_at` to be set (service does this).

`POST /api/v1/shipments/{id}/transition` with `{"to_status": "in_transit"}`.

## Requirements

```
open ⇄ paused
open ──▶ closed
paused ──▶ closed
closed / fulfilled are terminal
```

`POST /api/v1/requirements/{id}/status`.

## Traceability

Traceability rows are append-only (database trigger). A correction is a new
event with `corrects_event_id` pointing at the original; corrections cannot
themselves be corrected.
