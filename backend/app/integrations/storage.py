"""Private object storage adapter.

Supabase Storage is used with the server-side service key. Browsers only ever
receive a short-lived signed upload URL scoped to one object key; the key and
the credentials never leave the server.

A local filesystem backend exists so local/test environments (and the staging
gate) can exercise the real upload and extraction flows without cloud
credentials. It is refused by configuration outside local/test.
"""

from __future__ import annotations

from pathlib import Path
from typing import Protocol
from urllib.parse import quote

import httpx

from app.core.config import Settings
from app.core.errors import ServiceUnavailableError


class StorageClient(Protocol):
    def create_signed_upload_url(self, bucket: str, key: str, *, expires_in: int = 900) -> str: ...

    def put_object(self, bucket: str, key: str, data: bytes, content_type: str) -> None: ...


class SupabaseStorageClient:
    def __init__(self, base_url: str, service_key: str, timeout: float = 10.0) -> None:
        self._base_url = base_url.rstrip("/")
        self._service_key = service_key
        self._timeout = timeout

    def create_signed_upload_url(self, bucket: str, key: str, *, expires_in: int = 900) -> str:
        url = f"{self._base_url}/storage/v1/object/upload/sign/{bucket}/{quote(key, safe='/')}"
        headers = {
            "Authorization": f"Bearer {self._service_key}",
            "apikey": self._service_key,
        }
        try:
            response = httpx.post(
                url, headers=headers, json={"expiresIn": expires_in}, timeout=self._timeout
            )
            response.raise_for_status()
            payload = response.json()
        except httpx.HTTPError as exc:
            raise ServiceUnavailableError(
                "Document storage is temporarily unavailable.", code="storage_unavailable"
            ) from exc

        signed = payload.get("signedURL") or payload.get("signed_url")
        if not signed:
            raise ServiceUnavailableError(
                "Document storage returned an unexpected response.", code="storage_unavailable"
            )
        if signed.startswith("http"):
            return signed
        return f"{self._base_url}/storage/v1{signed}"

    def put_object(self, bucket: str, key: str, data: bytes, content_type: str) -> None:
        # Browsers upload directly with the signed URL; the API never proxies
        # bytes into a Supabase bucket.
        raise ServiceUnavailableError(
            "Direct uploads are required for Supabase storage.",
            code="storage_direct_upload_required",
        )


class LocalStorageClient:
    """Filesystem-backed storage for local/test only."""

    def __init__(self, root: Path) -> None:
        self._root = root

    def _path(self, bucket: str, key: str) -> Path:
        root = (self._root / bucket).resolve()
        target = (root / key).resolve()
        if root not in target.parents and target != root:
            raise ServiceUnavailableError("Invalid storage key.", code="storage_invalid_key")
        return target

    def create_signed_upload_url(self, bucket: str, key: str, *, expires_in: int = 900) -> str:
        # The document route builds the local upload URL; nothing signed exists.
        return ""

    def put_object(self, bucket: str, key: str, data: bytes, content_type: str) -> None:
        target = self._path(bucket, key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def read_object(self, bucket: str, key: str) -> bytes | None:
        target = self._path(bucket, key)
        if not target.exists():
            return None
        return target.read_bytes()


def build_storage_client(settings: Settings) -> StorageClient | None:
    if settings.storage_backend == "local":
        return LocalStorageClient(Path(settings.storage_local_path))
    if not settings.storage_enabled or settings.storage_backend != "supabase":
        return None
    assert settings.supabase_url is not None
    assert settings.supabase_service_role_key is not None
    return SupabaseStorageClient(
        settings.supabase_url,
        settings.supabase_service_role_key.get_secret_value(),
    )
