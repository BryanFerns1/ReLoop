"""Local-only demo seed.

Refuses to run in staging/production. Uses fixed, clearly labelled demo records
so it is idempotent and never mixes with real data.
"""

from __future__ import annotations

import argparse
import sys
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import build_engine, build_session_factory
from app.models.commerce import Exchange, Inquiry, Shipment
from app.models.enums import (
    ExchangeStatus,
    InquiryStatus,
    ListingStatus,
    MemberRole,
    MemberStatus,
    ShipmentStatus,
    UnitCode,
    VerificationStatus,
)
from app.models.identity import Organisation, OrganisationMember, User
from app.models.impact import ImpactRecord
from app.models.inventory import InventoryItem, Listing
from app.models.requirements import BuyerRequirement, MaterialMatch
from app.models.traceability import TraceabilityEvent
from app.services.catalog import seed_catalog

DEMO_TAG = "(Sample)"


def _user(db: Session, subject: str, email: str, name: str) -> User:
    user = db.scalar(select(User).where(User.auth_subject == subject))
    if user is None:
        user = User(auth_subject=subject, email=email, full_name=name)
        db.add(user)
        db.flush()
    return user


def _org(db: Session, slug: str, **kwargs) -> Organisation:
    org = db.scalar(select(Organisation).where(Organisation.slug == slug))
    if org is None:
        org = Organisation(slug=slug, **kwargs)
        db.add(org)
        db.flush()
    return org


def seed(db: Session) -> None:
    categories = seed_catalog(db)
    mineral = categories["mineral_fines"]
    polymers = categories["polymers"]
    metals = categories["non_ferrous_metal"]

    owner = _user(db, "demo:owner-a", "demo.owner.a@reloop.local", "Aarav Kulkarni (Demo)")
    buyer = _user(db, "demo:buyer-b", "demo.buyer.b@reloop.local", "Meera Patil (Demo)")

    supplier_org = _org(
        db,
        "belagavi-precision-castings-sample",
        name=f"Belagavi Precision Castings {DEMO_TAG}",
        industry="Foundry & Metallurgy",
        org_role="both",
        verification_status=VerificationStatus.VERIFIED,
        city="Belagavi",
        state="Karnataka",
        address_line="Udyambag Industrial Area",
    )
    receiver_org = _org(
        db,
        "kakati-precast-systems-sample",
        name=f"Kakati Precast Systems {DEMO_TAG}",
        industry="Construction & Precast",
        org_role="receiver",
        verification_status=VerificationStatus.VERIFIED,
        city="Belagavi",
        state="Karnataka",
        address_line="Kakati Industrial Zone",
    )

    for user, org, role in (
        (owner, supplier_org, MemberRole.OWNER),
        (buyer, receiver_org, MemberRole.OWNER),
    ):
        exists = db.scalar(
            select(OrganisationMember.id).where(
                OrganisationMember.organisation_id == org.id,
                OrganisationMember.user_id == user.id,
            )
        )
        if exists is None:
            db.add(
                OrganisationMember(
                    organisation_id=org.id,
                    user_id=user.id,
                    role=role,
                    status=MemberStatus.ACTIVE,
                    joined_at=datetime.now(UTC),
                )
            )
    db.flush()

    item = db.scalar(
        select(InventoryItem).where(
            InventoryItem.organisation_id == supplier_org.id,
            InventoryItem.title == "Foundry Silica Sand (Reclaimed) (Demo)",
        )
    )
    if item is None:
        item = InventoryItem(
            organisation_id=supplier_org.id,
            category_id=mineral.id,
            title="Foundry Silica Sand (Reclaimed) (Demo)",
            grade="Grade A - <2% moisture",
            quantity=Decimal("42.0000"),
            unit_code=UnitCode.MT,
            location_text="Udyambag Industrial Area, Belagavi",
            properties={"SiO2": "96.4%", "moisture": "1.8%", "AFS": "52"},
        )
        db.add(item)
        db.flush()

    listing = db.scalar(select(Listing).where(Listing.inventory_item_id == item.id))
    if listing is None:
        listing = Listing(
            organisation_id=supplier_org.id,
            inventory_item_id=item.id,
            category_id=mineral.id,
            title=item.title,
            status=ListingStatus.ACTIVE,
            published_at=datetime.now(UTC),
        )
        db.add(listing)
        db.flush()

    requirement = db.scalar(
        select(BuyerRequirement).where(
            BuyerRequirement.organisation_id == receiver_org.id,
            BuyerRequirement.title == "Precast silica sand requirement (Demo)",
        )
    )
    if requirement is None:
        requirement = BuyerRequirement(
            organisation_id=receiver_org.id,
            category_id=mineral.id,
            title="Precast silica sand requirement (Demo)",
            target_industry="Precast Concrete & Paver Manufacturing",
            quantity_min=Decimal("10.0000"),
            quantity_max=Decimal("40.0000"),
            unit_code=UnitCode.MT,
            max_distance_km=25,
            required_properties={"SiO2": ">= 92%", "moisture": "<= 3.0%"},
            location_text="Kakati Industrial Zone, Belagavi",
        )
        db.add(requirement)
        db.flush()

    match = db.scalar(
        select(MaterialMatch).where(
            MaterialMatch.requirement_id == requirement.id,
            MaterialMatch.listing_id == listing.id,
            MaterialMatch.rule_version == "demo-1",
        )
    )
    if match is None:
        db.add(
            MaterialMatch(
                requirement_id=requirement.id,
                listing_id=listing.id,
                score=Decimal("96.00"),
                explanation="Demo match: silica purity and moisture align with the receiving specification.",
                property_comparison=[
                    {
                        "property": "SiO2 Purity",
                        "source": "96.4%",
                        "target": ">= 92%",
                        "aligned": True,
                    },
                    {
                        "property": "Moisture",
                        "source": "1.8%",
                        "target": "<= 3.0%",
                        "aligned": True,
                    },
                ],
                missing_evidence=["Sieve distribution certificate"],
                rule_version="demo-1",
                model_version="demo-simulated",
            )
        )

    inquiry = db.scalar(select(Inquiry).where(Inquiry.listing_id == listing.id))
    if inquiry is None:
        db.add(
            Inquiry(
                listing_id=listing.id,
                buyer_organisation_id=receiver_org.id,
                supplier_organisation_id=supplier_org.id,
                created_by_user_id=buyer.id,
                requested_quantity=Decimal("15.0000"),
                unit_code=UnitCode.MT,
                message="Demo inquiry: trial batch for paver production.",
                status=InquiryStatus.PENDING,
            )
        )

    exchange = db.scalar(
        select(Exchange).where(
            Exchange.listing_id == listing.id,
            Exchange.receiver_organisation_id == receiver_org.id,
        )
    )
    if exchange is None:
        exchange = Exchange(
            listing_id=listing.id,
            supplier_organisation_id=supplier_org.id,
            receiver_organisation_id=receiver_org.id,
            created_by_user_id=owner.id,
            quantity=Decimal("18.0000"),
            unit_code=UnitCode.MT,
            status=ExchangeStatus.CONFIRMED,
            requested_at=datetime.now(UTC),
            accepted_at=datetime.now(UTC),
            confirmed_at=datetime.now(UTC),
        )
        db.add(exchange)
        db.flush()
        shipment = Shipment(
            exchange_id=exchange.id,
            carrier_name="Regional Flatbed Fleet (Demo)",
            origin_text="Udyambag, Belagavi",
            destination_text="Kakati, Belagavi",
            status=ShipmentStatus.IN_TRANSIT,
        )
        db.add(shipment)
        db.flush()
        db.add_all(
            [
                TraceabilityEvent(
                    exchange_id=exchange.id,
                    organisation_id=supplier_org.id,
                    actor_user_id=owner.id,
                    event_type="exchange.requested",
                    title="Exchange requested",
                    detail="18 MT allocated for precast trial (demo).",
                ),
                TraceabilityEvent(
                    exchange_id=exchange.id,
                    shipment_id=shipment.id,
                    organisation_id=supplier_org.id,
                    actor_user_id=owner.id,
                    event_type="shipment.in_transit",
                    title="Shipment in transit",
                    detail="Udyambag -> Kakati (demo).",
                ),
            ]
        )
        db.add(
            ImpactRecord(
                organisation_id=supplier_org.id,
                exchange_id=exchange.id,
                methodology_version="demo-1",
                diverted_quantity=Decimal("18.0000"),
                unit_code=UnitCode.MT,
                co2e_avoided_kg=Decimal("14500.0000"),
                confidence=Decimal("0.80"),
                inputs={"quantity": "18", "unit": "mt"},
                outputs={"co2e_avoided_kg": "14500"},
                assumptions={"haulage_km": 11, "virgin_material": "quarried sand"},
            )
        )

    # An extra draft inventory row so the inventory page shows mixed states.
    if (
        db.scalar(
            select(InventoryItem.id).where(
                InventoryItem.organisation_id == supplier_org.id,
                InventoryItem.title == "HDPE Purge (Demo Draft)",
            )
        )
        is None
    ):
        db.add(
            InventoryItem(
                organisation_id=supplier_org.id,
                category_id=polymers.id,
                title="HDPE Purge (Demo Draft)",
                grade="Natural - Unfilled",
                quantity=Decimal("14.0000"),
                unit_code=UnitCode.MT,
                location_text="Udyambag, Belagavi",
            )
        )

    print("Seeded demo data (clearly labelled '(Demo)' / '(Sample)').")
    _ = metals  # reserved for future demo rows


def main() -> int:
    settings = get_settings()
    if not settings.is_local_like:
        print("Refusing to seed demo data outside local/test.", file=sys.stderr)
        return 2

    parser = argparse.ArgumentParser(description="Seed local ReLoop demo data")
    parser.add_argument("--yes", action="store_true", help="Confirm the local-only seed")
    args = parser.parse_args()
    if not args.yes:
        print("Pass --yes to seed the local database.")
        return 1

    engine = build_engine(settings)
    factory = build_session_factory(engine)
    with factory() as session:
        seed(session)
        session.commit()
    engine.dispose()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
