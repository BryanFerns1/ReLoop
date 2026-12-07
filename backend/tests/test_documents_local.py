"""Local storage upload + extraction + human review flow.

The staging gate uses STORAGE_BACKEND=local because no cloud bucket is
available. This exercises the real document lifecycle without a provider.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.api.deps import get_db
from app.core.config import get_settings
from app.main import create_app
from tests.helpers import data

ASSAY_TEXT = """Laboratory: Belagavi Materials Lab
Material: Foundry Silica Sand (Reclaimed)
Sample ID: BGM-401
Test date: 03/12/2026
SiO2: 96.4%
Moisture: 1.8%
AFS: 52
"""


def _local_app(settings, db, tmp_path):
    local = settings.model_copy(
        update={
            "storage_backend": "local",
            "storage_local_path": str(tmp_path / "documents"),
        }
    )
    app = create_app(local)

    def override_db():
        yield db

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_settings] = lambda: local
    return local, app


def test_local_upload_extraction_and_review(settings, db, tmp_path, make_headers):
    _local, app = _local_app(settings, db, tmp_path)
    headers = make_headers(subject="doc-owner", email="doc-owner@example.com")
    with TestClient(app) as client:
        org = data(
            client.post("/api/v1/organisations", json={"name": "Doc Facility"}, headers=headers)
        )
        headers = {**headers, "X-Organisation-Id": org["id"]}

        registered = client.post(
            "/api/v1/documents/upload-url",
            json={"file_name": "assay.txt", "content_type": "text/plain", "size_bytes": 10},
            headers=headers,
        )
        assert registered.status_code == 201, registered.text
        payload = data(registered)
        document_id = payload["document"]["id"]
        assert payload["upload_url"].endswith(f"/documents/{document_id}/content")

        uploaded = client.put(payload["upload_url"], content=ASSAY_TEXT.encode(), headers=headers)
        assert uploaded.status_code == 200, uploaded.text
        assert data(uploaded)["size_bytes"] == len(ASSAY_TEXT.encode())

        run = client.post(
            f"/api/v1/documents/{document_id}/extraction/text",
            json={"text": ASSAY_TEXT},
            headers=headers,
        )
        assert run.status_code == 201, run.text
        run_body = data(run)
        assert run_body["status"] == "extracted"
        assert run_body["fields"]["properties"]["value"]["SiO2"] == "96.4%"

        reviewed = client.post(
            f"/api/v1/documents/{document_id}/extraction/review",
            json={
                "corrections": {"laboratory": "Belagavi Materials Lab (verified)"},
                "approve": True,
                "notes": "Checked against the signed PDF.",
            },
            headers=headers,
        )
        assert reviewed.status_code == 200, reviewed.text
        reviewed_body = data(reviewed)
        assert reviewed_body["review_status"] == "confirmed"
        assert reviewed_body["review"]["method"] == "human_review"
        assert reviewed_body["fields"]["laboratory"]["confidence"] == 1.0


def test_upload_requires_configured_storage(settings, db, make_headers):
    from tests.helpers import error_code

    disabled = settings.model_copy(update={"storage_backend": "disabled"})
    app = create_app(disabled)

    def override_db():
        yield db

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_settings] = lambda: disabled

    headers = make_headers(subject="no-storage", email="no-storage@example.com")
    with TestClient(app) as client:
        org = data(
            client.post(
                "/api/v1/organisations", json={"name": "No Storage Facility"}, headers=headers
            )
        )
        headers = {**headers, "X-Organisation-Id": org["id"]}
        response = client.post(
            "/api/v1/documents/upload-url",
            json={"file_name": "assay.txt", "content_type": "text/plain", "size_bytes": 10},
            headers=headers,
        )
    assert response.status_code == 503
    assert error_code(response) == "storage_not_configured"
