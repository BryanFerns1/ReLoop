"""API v1 router aggregation."""

from fastapi import APIRouter

from app.api.v1 import (
    assistant,
    auth,
    catalog,
    commerce,
    documents,
    identity,
    impact,
    inventory,
    logistics,
    requirements,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(identity.router)
api_router.include_router(catalog.router)
api_router.include_router(inventory.router)
api_router.include_router(requirements.router)
api_router.include_router(logistics.router)
api_router.include_router(commerce.router)
api_router.include_router(impact.router)
api_router.include_router(documents.router)
api_router.include_router(assistant.router)
