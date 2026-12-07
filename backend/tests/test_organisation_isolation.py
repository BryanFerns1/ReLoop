"""Organisation isolation foundations."""

from __future__ import annotations

from tests.helpers import data, error_code, items


def test_user_cannot_read_another_organisation(client, make_headers, create_org):
    headers_a = make_headers(subject="iso-a", email="iso-a@example.com")
    headers_b = make_headers(subject="iso-b", email="iso-b@example.com")
    org_a = create_org(headers_a, "Alpha Castings")
    org_b = create_org(headers_b, "Beta Polymers")

    assert client.get(f"/api/v1/organisations/{org_a['id']}", headers=headers_a).status_code == 200
    denied = client.get(f"/api/v1/organisations/{org_b['id']}", headers=headers_a)
    assert denied.status_code == 404
    assert error_code(denied) == "NOT_FOUND"


def test_organisation_header_cannot_be_spoofed(client, make_headers, create_org):
    headers_a = make_headers(subject="spoof-a", email="spoof-a@example.com")
    headers_b = make_headers(subject="spoof-b", email="spoof-b@example.com")
    create_org(headers_a, "Spoof Alpha")
    org_b = create_org(headers_b, "Spoof Beta")

    response = client.get(
        "/api/v1/inventory",
        headers={**headers_a, "X-Organisation-Id": org_b["id"]},
    )
    assert response.status_code == 404
    assert error_code(response) == "NOT_FOUND"


def test_inventory_is_scoped_to_active_organisation(client, make_headers, create_org):
    headers_a = make_headers(subject="inv-a", email="inv-a@example.com")
    headers_b = make_headers(subject="inv-b", email="inv-b@example.com")
    org_a = create_org(headers_a, "Inventory Alpha")
    org_b = create_org(headers_b, "Inventory Beta")

    created = client.post(
        "/api/v1/inventory",
        json={
            "title": "Alpha Foundry Sand",
            "category_code": "mineral_fines",
            "quantity": "12.5000",
            "unit_code": "mt",
            "location_text": "Udyambag, Belagavi",
        },
        headers={**headers_a, "X-Organisation-Id": org_a["id"]},
    )
    assert created.status_code == 201, created.text

    own = client.get("/api/v1/inventory", headers={**headers_a, "X-Organisation-Id": org_a["id"]})
    other = client.get("/api/v1/inventory", headers={**headers_b, "X-Organisation-Id": org_b["id"]})
    assert len(items(own)) == 1
    assert items(other) == []
    assert data(own)["total"] == 1
    assert data(own)["page"] == 1

    item_id = data(created)["id"]
    blocked = client.get(
        f"/api/v1/inventory/{item_id}",
        headers={**headers_b, "X-Organisation-Id": org_b["id"]},
    )
    assert blocked.status_code == 404


def test_draft_listings_are_not_discoverable(client, make_headers, create_org):
    headers_a = make_headers(subject="draft-a", email="draft-a@example.com")
    headers_b = make_headers(subject="draft-b", email="draft-b@example.com")
    org_a = create_org(headers_a, "Draft Alpha")
    org_b = create_org(headers_b, "Draft Beta")
    active_a = {**headers_a, "X-Organisation-Id": org_a["id"]}
    active_b = {**headers_b, "X-Organisation-Id": org_b["id"]}

    item = data(
        client.post(
            "/api/v1/inventory",
            json={
                "title": "Draft Polymer Purge",
                "category_code": "polymers",
                "quantity": "5",
                "unit_code": "mt",
                "location_text": "Kakati, Belagavi",
            },
            headers=active_a,
        )
    )
    listing = client.post(
        "/api/v1/listings",
        json={"inventory_item_id": item["id"]},
        headers=active_a,
    )
    assert listing.status_code == 201, listing.text
    listing_id = data(listing)["id"]
    assert data(listing)["status"] == "draft"

    marketplace_b = client.get("/api/v1/listings", headers=active_b)
    assert marketplace_b.status_code == 200
    assert [row["id"] for row in items(marketplace_b)] == []

    detail_b = client.get(f"/api/v1/listings/{listing_id}", headers=active_b)
    assert detail_b.status_code == 404

    marketplace_a = client.get("/api/v1/listings", headers=active_a)
    assert [row["id"] for row in items(marketplace_a)] == []


def test_members_endpoint_is_tenant_scoped(client, make_headers, create_org):
    headers_a = make_headers(subject="mem-a", email="mem-a@example.com")
    headers_b = make_headers(subject="mem-b", email="mem-b@example.com")
    org_a = create_org(headers_a, "Members Alpha")
    org_b = create_org(headers_b, "Members Beta")

    response = client.get(
        f"/api/v1/organisations/{org_b['id']}/members",
        headers={**headers_a, "X-Organisation-Id": org_a["id"]},
    )
    assert response.status_code == 404
