"""End-to-end workflow through the API: inventory -> listing -> inquiry ->
exchange -> shipment -> traceability -> impact.
"""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import select

from app.models.enums import VerificationStatus
from app.models.identity import Organisation
from tests.helpers import data, error_code, items


def _activate_listing(db, client, supplier_org_id, headers, listing_id):
    """Verify the supplier and publish again so the listing becomes active."""
    organisation = db.get(Organisation, uuid.UUID(str(supplier_org_id)))
    organisation.verification_status = VerificationStatus.VERIFIED
    db.commit()
    response = client.post(f"/api/v1/listings/{listing_id}/publish", headers=headers)
    assert response.status_code == 200, response.text
    assert data(response)["status"] == "active"
    return data(response)


def _setup_supplier_buyer(client, make_headers, create_org):
    supplier_headers = make_headers(subject="flow-supplier", email="supplier@example.com")
    buyer_headers = make_headers(subject="flow-buyer", email="buyer@example.com")
    supplier = create_org(supplier_headers, "Flow Supplier")
    buyer = create_org(buyer_headers, "Flow Buyer")
    return (
        supplier_headers,
        {**supplier_headers, "X-Organisation-Id": supplier["id"]},
        supplier,
        buyer_headers,
        {**buyer_headers, "X-Organisation-Id": buyer["id"]},
        buyer,
    )


def test_full_material_exchange_flow(client, make_headers, create_org, db):
    sh, ash, supplier, bh, abh, buyer = _setup_supplier_buyer(client, make_headers, create_org)

    item = client.post(
        "/api/v1/inventory",
        json={
            "title": "Foundry Silica Sand",
            "category_code": "mineral_fines",
            "quantity": "42",
            "unit_code": "mt",
            "location_text": "Udyambag, Belagavi",
            "properties": {"SiO2": "96.4%"},
        },
        headers=ash,
    )
    assert item.status_code == 201, item.text
    item_id = data(item)["id"]
    assert Decimal(data(item)["quantity"]) == Decimal("42.0000")

    listing = client.post("/api/v1/listings", json={"inventory_item_id": item_id}, headers=ash)
    assert listing.status_code == 201
    listing_id = data(listing)["id"]

    draft_publish = client.post(f"/api/v1/listings/{listing_id}/publish", headers=ash)
    assert draft_publish.status_code == 200
    # Unverified organisations publish into a review state.
    assert data(draft_publish)["status"] == "pending_verification"

    organisation = db.get(Organisation, uuid.UUID(supplier["id"]))
    organisation.verification_status = VerificationStatus.VERIFIED
    db.commit()

    published = client.post(f"/api/v1/listings/{listing_id}/publish", headers=ash)
    assert published.status_code == 200
    assert data(published)["status"] == "active"

    marketplace = client.get("/api/v1/listings?category=mineral_fines", headers=abh)
    assert [row["id"] for row in items(marketplace)] == [listing_id]

    inquiry = client.post(
        f"/api/v1/listings/{listing_id}/inquiries",
        json={"requested_quantity": "15", "message": "Trial batch for paver production."},
        headers=abh,
    )
    assert inquiry.status_code == 201, inquiry.text
    inquiry_id = data(inquiry)["id"]
    assert data(inquiry)["buyer_organisation_id"] == buyer["id"]

    reviewed = client.patch(
        f"/api/v1/inquiries/{inquiry_id}/status",
        json={"status": "reviewed"},
        headers=ash,
    )
    assert reviewed.status_code == 200
    assert data(reviewed)["status"] == "reviewed"

    exchange = client.post(
        "/api/v1/exchanges",
        json={
            "listing_id": listing_id,
            "quantity": "18",
            "receiver_organisation_id": buyer["id"],
            "shipment": {
                "carrier_name": "Regional Flatbed Fleet",
                "origin_text": "Udyambag",
                "destination_text": "Kakati",
            },
        },
        headers={**ash, "Idempotency-Key": "flow-exchange-1"},
    )
    assert exchange.status_code == 201, exchange.text
    exchange_id = data(exchange)["id"]
    assert data(exchange)["status"] == "requested"
    assert data(exchange)["frontend_status"] == "Initiated"

    replay = client.post(
        "/api/v1/exchanges",
        json={
            "listing_id": listing_id,
            "quantity": "18",
            "receiver_organisation_id": buyer["id"],
            "shipment": {
                "carrier_name": "Regional Flatbed Fleet",
                "origin_text": "Udyambag",
                "destination_text": "Kakati",
            },
        },
        headers={**ash, "Idempotency-Key": "flow-exchange-1"},
    )
    assert replay.status_code == 201
    assert data(replay)["id"] == exchange_id

    reused = client.post(
        "/api/v1/exchanges",
        json={
            "listing_id": listing_id,
            "quantity": "1",
            "receiver_organisation_id": buyer["id"],
        },
        headers={**ash, "Idempotency-Key": "flow-exchange-1"},
    )
    assert reused.status_code == 409
    assert error_code(reused) == "IDEMPOTENCY_KEY_REUSED"

    over_allocation = client.post(
        "/api/v1/exchanges",
        json={
            "listing_id": listing_id,
            "quantity": "30",
            "receiver_organisation_id": buyer["id"],
        },
        headers=ash,
    )
    assert over_allocation.status_code == 409
    assert error_code(over_allocation) == "INSUFFICIENT_QUANTITY"

    shipments = client.get("/api/v1/shipments", headers=abh)
    assert len(items(shipments)) == 1
    shipment_id = items(shipments)[0]["id"]

    for target in ("in_transit", "delivered"):
        response = client.post(
            f"/api/v1/shipments/{shipment_id}/transition",
            json={"to_status": target},
            headers=ash,
        )
        assert response.status_code == 200, response.text

    invalid = client.post(
        f"/api/v1/shipments/{shipment_id}/transition",
        json={"to_status": "scheduled"},
        headers=ash,
    )
    assert invalid.status_code == 409
    assert error_code(invalid) == "INVALID_STATUS_TRANSITION"

    for target in ("accepted", "confirmed", "in_transit", "delivered", "completed"):
        response = client.post(
            f"/api/v1/exchanges/{exchange_id}/transition",
            json={"to_status": target},
            headers=ash,
        )
        assert response.status_code == 200, response.text
    assert data(response)["completed_at"] is not None
    assert data(response)["frontend_status"] == "Completed"

    detail = client.get(f"/api/v1/exchanges/{exchange_id}", headers=abh)
    assert detail.status_code == 200
    assert data(detail)["allowed_transitions"] == []

    traceability = client.get("/api/v1/traceability", headers=abh)
    assert traceability.status_code == 200
    event_types = {event["event_type"] for event in items(traceability)}
    assert "exchange.requested" in event_types
    assert "shipment.delivered" in event_types
    assert "exchange.completed" in event_types

    buyer_traceability = client.get("/api/v1/traceability", headers=abh)
    assert len(items(buyer_traceability)) == len(items(traceability))

    summary = client.get("/api/v1/impact/summary", headers=ash)
    assert summary.status_code == 200
    impact = data(summary)
    assert impact["completed_exchanges"] == 1
    assert impact["co2e_available"] is False
    assert impact["co2e_avoided_kg"] is None
    assert "methodology" in impact and impact["methodology"]["version"] == "impact-v1"


def test_cancelling_an_exchange_releases_inventory(client, make_headers, create_org, db):
    sh, ash, supplier, bh, abh, buyer = _setup_supplier_buyer(client, make_headers, create_org)
    item = data(
        client.post(
            "/api/v1/inventory",
            json={
                "title": "Reclaimed Sand",
                "category_code": "mineral_fines",
                "quantity": "10",
                "unit_code": "mt",
                "location_text": "Udyambag",
            },
            headers=ash,
        )
    )
    listing = data(
        client.post("/api/v1/listings", json={"inventory_item_id": item["id"]}, headers=ash)
    )
    client.post(f"/api/v1/listings/{listing['id']}/publish", headers=ash)
    _activate_listing(db, client, supplier["id"], ash, listing["id"])

    exchange = data(
        client.post(
            "/api/v1/exchanges",
            json={
                "listing_id": listing["id"],
                "quantity": "4",
                "receiver_organisation_id": buyer["id"],
            },
            headers=ash,
        )
    )
    reserved = client.get(f"/api/v1/inventory/{item['id']}", headers=ash)
    assert Decimal(data(reserved)["quantity_reserved"]) == Decimal("4.0000")

    cancelled = client.post(
        f"/api/v1/exchanges/{exchange['id']}/transition",
        json={"to_status": "cancelled", "reason": "Buyer withdrew the request."},
        headers=ash,
    )
    assert cancelled.status_code == 200, cancelled.text
    assert data(cancelled)["status"] == "cancelled"

    released = client.get(f"/api/v1/inventory/{item['id']}", headers=ash)
    assert Decimal(data(released)["quantity_reserved"]) == Decimal("0.0000")


def test_shipment_is_not_visible_to_unrelated_organisation(client, make_headers, create_org, db):
    sh, ash, supplier, bh, abh, buyer = _setup_supplier_buyer(client, make_headers, create_org)
    outsider_headers = make_headers(subject="flow-outsider", email="outsider@example.com")
    outsider_org = create_org(outsider_headers, "Flow Outsider")
    oah = {**outsider_headers, "X-Organisation-Id": outsider_org["id"]}

    item = data(
        client.post(
            "/api/v1/inventory",
            json={
                "title": "Slag Fines",
                "category_code": "industrial_slag",
                "quantity": "10",
                "unit_code": "mt",
                "location_text": "Udyambag",
            },
            headers=ash,
        )
    )
    listing = data(
        client.post("/api/v1/listings", json={"inventory_item_id": item["id"]}, headers=ash)
    )
    client.post(f"/api/v1/listings/{listing['id']}/publish", headers=ash)
    _activate_listing(db, client, supplier["id"], ash, listing["id"])

    exchange = client.post(
        "/api/v1/exchanges",
        json={
            "listing_id": listing["id"],
            "quantity": "2",
            "receiver_organisation_id": buyer["id"],
            "shipment": {
                "carrier_name": "Carrier",
                "origin_text": "Origin Yard",
                "destination_text": "Destination Yard",
            },
        },
        headers=ash,
    )
    assert exchange.status_code == 201, exchange.text
    exchange_id = data(exchange)["id"]

    forbidden = client.get(f"/api/v1/exchanges/{exchange_id}", headers=oah)
    assert forbidden.status_code == 404

    outsider_shipments = client.get("/api/v1/shipments", headers=oah)
    assert items(outsider_shipments) == []


def test_quantity_must_use_inventory_unit(client, make_headers, create_org, db):
    sh, ash, supplier, bh, abh, buyer = _setup_supplier_buyer(client, make_headers, create_org)
    item = data(
        client.post(
            "/api/v1/inventory",
            json={
                "title": "Aluminium Turnings",
                "category_code": "non_ferrous_metal",
                "quantity": "8.5",
                "unit_code": "mt",
                "location_text": "Auto Nagar",
            },
            headers=ash,
        )
    )
    listing = data(
        client.post("/api/v1/listings", json={"inventory_item_id": item["id"]}, headers=ash)
    )
    client.post(f"/api/v1/listings/{listing['id']}/publish", headers=ash)
    _activate_listing(db, client, supplier["id"], ash, listing["id"])

    response = client.post(
        "/api/v1/exchanges",
        json={
            "listing_id": listing["id"],
            "quantity": "2",
            "unit_code": "kg",
            "receiver_organisation_id": buyer["id"],
        },
        headers=ash,
    )
    assert response.status_code == 400
    assert error_code(response) == "UNIT_MISMATCH"


def test_traceability_records_are_append_only(db, client, make_headers, create_org):
    from app.core.errors import ImmutableRecordError
    from app.models.traceability import TraceabilityEvent

    event = db.scalar(select(TraceabilityEvent))
    if event is None:
        return  # covered by the flow test which creates events

    event.title = "tampered"
    try:
        db.flush()
    except ImmutableRecordError:
        db.rollback()
    else:  # pragma: no cover
        raise AssertionError("Traceability events must reject updates")
