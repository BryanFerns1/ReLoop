"""Controlled vocabularies shared by models, schemas and services."""

from __future__ import annotations

from enum import Enum


class UserStatus(str, Enum):
    ACTIVE = "active"
    INVITED = "invited"
    SUSPENDED = "suspended"


class OrganisationRole(str, Enum):
    """Network role chosen during sign-up/onboarding."""

    SUPPLIER = "supplier"
    RECEIVER = "receiver"
    BOTH = "both"


class VerificationStatus(str, Enum):
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"


class MemberRole(str, Enum):
    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"
    VIEWER = "viewer"


class MemberStatus(str, Enum):
    ACTIVE = "active"
    INVITED = "invited"
    SUSPENDED = "suspended"


class UnitCode(str, Enum):
    KG = "kg"
    MT = "mt"
    TONNE = "t"
    LITRE = "l"
    CUBIC_METRE = "m3"
    PIECE = "pcs"


class ListingStatus(str, Enum):
    DRAFT = "draft"
    ACTIVE = "active"
    PENDING_VERIFICATION = "pending_verification"
    MATCHED = "matched"
    ARCHIVED = "archived"


class ListingVisibility(str, Enum):
    PUBLIC = "public"
    NETWORK = "network"
    PRIVATE = "private"


class RequirementStatus(str, Enum):
    OPEN = "open"
    PAUSED = "paused"
    CLOSED = "closed"
    FULFILLED = "fulfilled"


class DocumentType(str, Enum):
    ASSAY = "assay"
    REGISTRATION = "registration"
    FACTORY_LICENSE = "factory_license"
    OTHER = "other"


class ExtractionStatus(str, Enum):
    PENDING = "pending"
    EXTRACTED = "extracted"
    FAILED = "failed"
    NOT_APPLICABLE = "not_applicable"


class ReviewStatus(str, Enum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"


class MatchStatus(str, Enum):
    RECOMMENDED = "recommended"
    IN_REVIEW = "in_review"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    EXPIRED = "expired"


class InquiryStatus(str, Enum):
    PENDING = "pending"
    REVIEWED = "reviewed"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    WITHDRAWN = "withdrawn"


class ExchangeStatus(str, Enum):
    """Documented lifecycle (see docs/STATE_MACHINE.md).

    ``requested -> accepted -> confirmed -> in_transit -> delivered ->
    completed`` plus terminal ``rejected`` and ``cancelled`` states. The
    frontend's Initiated/Active/Completed labels map onto these stages via the
    ``frontend_status`` field on API responses.
    """

    REQUESTED = "requested"
    ACCEPTED = "accepted"
    CONFIRMED = "confirmed"
    IN_TRANSIT = "in_transit"
    DELIVERED = "delivered"
    COMPLETED = "completed"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class ShipmentStatus(str, Enum):
    SCHEDULED = "scheduled"
    IN_TRANSIT = "in_transit"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"
    FAILED = "failed"


class ConversationStatus(str, Enum):
    ACTIVE = "active"
    ARCHIVED = "archived"


class MessageRole(str, Enum):
    USER = "user"
    ASSISTANT = "assistant"
    SYSTEM = "system"
    TOOL = "tool"
