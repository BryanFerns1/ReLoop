"""Model package. Import every model so Alembic sees complete metadata."""

from app.models.assistant import AiConversation, AiMessage
from app.models.audit import AuditEvent
from app.models.catalog import Material, MaterialCategory
from app.models.commerce import Exchange, Inquiry, Shipment
from app.models.documents import MaterialDocument
from app.models.idempotency import IdempotencyKey
from app.models.identity import Organisation, OrganisationMember, User
from app.models.impact import ImpactRecord
from app.models.intelligence import (
    AiUsageEvent,
    DocumentExtractionRun,
    LogisticsEstimate,
    MaterialAlternative,
)
from app.models.inventory import InventoryItem, Listing, OrganisationMaterialInterest
from app.models.requirements import BuyerRequirement, MaterialMatch
from app.models.traceability import TraceabilityEvent

__all__ = [
    "AiConversation",
    "AiMessage",
    "AiUsageEvent",
    "DocumentExtractionRun",
    "LogisticsEstimate",
    "MaterialAlternative",
    "AuditEvent",
    "BuyerRequirement",
    "Exchange",
    "IdempotencyKey",
    "ImpactRecord",
    "Inquiry",
    "InventoryItem",
    "Listing",
    "Material",
    "MaterialCategory",
    "MaterialDocument",
    "MaterialMatch",
    "Organisation",
    "OrganisationMaterialInterest",
    "OrganisationMember",
    "Shipment",
    "TraceabilityEvent",
    "User",
]
