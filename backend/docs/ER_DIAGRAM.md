# ReLoop Entity Relationship Diagram

Rendered from the SQLAlchemy models and the initial Alembic revision
(`0f9e63314771`). Every table has a UUID primary key, `created_at`/`updated_at`
unless noted, and explicit foreign keys.

```mermaid
erDiagram
    USERS {
        uuid id PK
        string auth_subject UK "Supabase sub"
        string email UK
        string full_name
        string phone
        enum status "active|invited|suspended"
        timestamptz deleted_at "soft delete"
    }

    ORGANISATIONS {
        uuid id PK
        string name
        string slug UK
        string industry
        enum org_role "supplier|receiver|both"
        enum verification_status "pending|verified|rejected"
        string address_line
        string city
        string state
        numeric latitude "9,6"
        numeric longitude "9,6"
        timestamptz deleted_at
    }

    ORGANISATION_MEMBERS {
        uuid id PK
        uuid organisation_id FK
        uuid user_id FK
        enum role "owner|admin|member|viewer"
        enum status "active|invited|suspended"
        uuid invited_by_user_id FK
        timestamptz joined_at
    }

    ORGANISATION_MATERIAL_INTERESTS {
        uuid id PK
        uuid organisation_id FK
        uuid material_category_id FK
    }

    MATERIAL_CATEGORIES {
        uuid id PK
        string code UK
        string name
        uuid parent_id FK
        int sort_order
        bool is_active
    }

    MATERIALS {
        uuid id PK
        uuid category_id FK
        string name
        string grade
        enum standard_unit "kg|mt|t|l|m3|pcs"
        bool is_active
    }

    INVENTORY_ITEMS {
        uuid id PK
        uuid organisation_id FK
        uuid material_id FK "nullable"
        uuid category_id FK
        string title
        numeric quantity "18,4"
        enum unit_code
        numeric quantity_reserved "18,4"
        string location_text
        numeric latitude "9,6"
        numeric longitude "9,6"
        bool is_available
        jsonb properties
        timestamptz deleted_at
    }

    LISTINGS {
        uuid id PK
        uuid organisation_id FK
        uuid inventory_item_id FK
        uuid material_id FK "nullable"
        uuid category_id FK
        string title
        enum status "draft|active|pending_verification|matched|archived"
        enum visibility "public|network|private"
        timestamptz published_at
        timestamptz archived_at
        jsonb terms
        timestamptz deleted_at
    }

    MATERIAL_DOCUMENTS {
        uuid id PK
        uuid organisation_id FK
        uuid inventory_item_id FK "nullable"
        uuid material_id FK "nullable"
        uuid uploaded_by_user_id FK
        string storage_bucket
        string storage_key
        enum document_type
        string file_name
        int size_bytes
        enum extraction_status
        enum review_status
        jsonb extracted_data
        timestamptz deleted_at
    }

    BUYER_REQUIREMENTS {
        uuid id PK
        uuid organisation_id FK
        uuid material_id FK "nullable"
        uuid category_id FK
        string title
        string target_industry
        numeric quantity_min "18,4"
        numeric quantity_max "18,4"
        enum unit_code
        int max_distance_km
        jsonb required_properties
        enum status "open|closed|fulfilled"
        timestamptz deleted_at
    }

    MATERIAL_MATCHES {
        uuid id PK
        uuid requirement_id FK
        uuid listing_id FK
        numeric score "5,2 range 0..100"
        text explanation
        jsonb property_comparison
        jsonb missing_evidence
        string rule_version
        string model_version
        enum status
        timestamptz generated_at
    }

    INQUIRIES {
        uuid id PK
        uuid listing_id FK
        uuid buyer_organisation_id FK
        uuid supplier_organisation_id FK
        uuid created_by_user_id FK
        numeric requested_quantity "18,4"
        enum unit_code
        text message
        enum status "pending|reviewed|accepted|declined|withdrawn"
        timestamptz responded_at
    }

    EXCHANGES {
        uuid id PK
        uuid listing_id FK "nullable"
        uuid supplier_organisation_id FK
        uuid receiver_organisation_id FK
        uuid created_by_user_id FK
        numeric quantity "18,4"
        enum unit_code
        jsonb terms
        enum status "initiated|active|completed|cancelled"
        timestamptz initiated_at
        timestamptz completed_at
    }

    SHIPMENTS {
        uuid id PK
        uuid exchange_id FK
        string carrier_name
        string carrier_reference
        string origin_text
        string destination_text
        timestamptz dispatch_at
        timestamptz eta_at
        timestamptz delivered_at
        enum status "scheduled|in_transit|delivered|cancelled|failed"
        uuid evidence_document_id FK
        jsonb evidence
    }

    TRACEABILITY_EVENTS {
        uuid id PK
        uuid exchange_id FK
        uuid shipment_id FK
        uuid organisation_id FK
        uuid actor_user_id FK
        string event_type
        string title
        text detail
        jsonb payload
        timestamptz occurred_at
        timestamptz created_at "no updated_at"
    }

    IMPACT_RECORDS {
        uuid id PK
        uuid organisation_id FK
        uuid exchange_id FK
        string methodology_version
        numeric diverted_quantity "18,4"
        enum unit_code
        numeric co2e_avoided_kg "18,4"
        numeric confidence "3,2 range 0..1"
        jsonb inputs
        jsonb outputs
        jsonb assumptions
        timestamptz computed_at
    }

    AI_CONVERSATIONS {
        uuid id PK
        uuid organisation_id FK
        uuid user_id FK
        string title
        enum status "active|archived"
        timestamptz retention_expires_at
        jsonb metadata
        timestamptz deleted_at
    }

    AI_MESSAGES {
        uuid id PK
        uuid conversation_id FK
        enum role "user|assistant|system|tool"
        text content
        jsonb references
        int token_count
        timestamptz created_at
    }

    USERS ||--o{ ORGANISATION_MEMBERS : "belongs to"
    ORGANISATIONS ||--o{ ORGANISATION_MEMBERS : "has members"
    ORGANISATIONS ||--o{ ORGANISATION_MATERIAL_INTERESTS : "interested in"
    MATERIAL_CATEGORIES ||--o{ ORGANISATION_MATERIAL_INTERESTS : "interest"
    MATERIAL_CATEGORIES ||--o{ MATERIALS : "classifies"
    MATERIAL_CATEGORIES ||--o{ INVENTORY_ITEMS : "classifies"
    MATERIALS ||--o{ INVENTORY_ITEMS : "canonical form"
    ORGANISATIONS ||--o{ INVENTORY_ITEMS : "holds"
    INVENTORY_ITEMS ||--o{ LISTINGS : "published as"
    ORGANISATIONS ||--o{ LISTINGS : "offers"
    MATERIAL_CATEGORIES ||--o{ LISTINGS : "filters"
    MATERIALS ||--o{ LISTINGS : "optional"
    ORGANISATIONS ||--o{ BUYER_REQUIREMENTS : "needs"
    MATERIAL_CATEGORIES ||--o{ BUYER_REQUIREMENTS : "requests"
    BUYER_REQUIREMENTS ||--o{ MATERIAL_MATCHES : "scored by"
    LISTINGS ||--o{ MATERIAL_MATCHES : "candidate"
    LISTINGS ||--o{ INQUIRIES : "receives"
    ORGANISATIONS ||--o{ INQUIRIES : "buyer side"
    ORGANISATIONS ||--o{ INQUIRIES : "supplier side"
    LISTINGS ||--o{ EXCHANGES : "source of"
    ORGANISATIONS ||--o{ EXCHANGES : "supplier side"
    ORGANISATIONS ||--o{ EXCHANGES : "receiver side"
    EXCHANGES ||--o{ SHIPMENTS : "fulfilled by"
    EXCHANGES ||--o{ TRACEABILITY_EVENTS : "history"
    SHIPMENTS ||--o{ TRACEABILITY_EVENTS : "history"
    ORGANISATIONS ||--o{ MATERIAL_DOCUMENTS : "owns"
    INVENTORY_ITEMS ||--o{ MATERIAL_DOCUMENTS : "evidence"
    MATERIAL_DOCUMENTS ||--o{ SHIPMENTS : "delivery evidence"
    EXCHANGES ||--o{ IMPACT_RECORDS : "yields"
    ORGANISATIONS ||--o{ IMPACT_RECORDS : "reports"
    ORGANISATIONS ||--o{ AI_CONVERSATIONS : "scopes"
    USERS ||--o{ AI_CONVERSATIONS : "owns"
    AI_CONVERSATIONS ||--o{ AI_MESSAGES : "contains"
```

## Notes

* `USERS.auth_subject` is unique and is the only identity link to Supabase; local
  user ids are never taken from the client.
* `ORGANISATION_MEMBERS` is the authorisation source of truth, with a unique
  `(organisation_id, user_id)` pair and role/status.
* `LISTINGS` denormalises `material_id` and `category_id` from inventory so
  marketplace filtering avoids extra joins.
* `MATERIAL_MATCHES` is unique per `(requirement_id, listing_id, rule_version)`,
  so re-scoring with a new rule version preserves history.
* `TRACEABILITY_EVENTS` has no `updated_at` and is append-only.
* `SHIPMENTS.evidence_document_id` points at a private `MATERIAL_DOCUMENTS` row,
  never at a public URL.
