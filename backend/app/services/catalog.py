"""Canonical catalog lookups and demo taxonomy seeding."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError
from app.models.catalog import Material, MaterialCategory

# Mirrors the frontend category filter plus the onboarding interest list.
DEFAULT_CATEGORIES: tuple[tuple[str, str, int], ...] = (
    ("mineral_fines", "Mineral Fines", 10),
    ("non_ferrous_metal", "Non-Ferrous Metal", 20),
    ("polymers", "Polymers", 30),
    ("industrial_slag", "Industrial Slag", 40),
)


def seed_catalog(db: Session) -> dict[str, MaterialCategory]:
    """Idempotently ensure the default taxonomy exists."""
    created: dict[str, MaterialCategory] = {}
    for code, name, sort_order in DEFAULT_CATEGORIES:
        category = db.scalar(select(MaterialCategory).where(MaterialCategory.code == code))
        if category is None:
            category = MaterialCategory(code=code, name=name, sort_order=sort_order)
            db.add(category)
            db.flush()
        created[code] = category
    return created


def resolve_category(db: Session, code: str) -> MaterialCategory:
    category = db.scalar(
        select(MaterialCategory).where(
            MaterialCategory.code == code, MaterialCategory.is_active.is_(True)
        )
    )
    if category is None:
        raise BadRequestError(
            "Unknown material category code.",
            code="unknown_category",
            details={"category_code": code},
        )
    return category


def resolve_material(
    db: Session, material_id: uuid.UUID | None, category_id: uuid.UUID
) -> Material | None:
    if material_id is None:
        return None
    material = db.scalar(
        select(Material).where(Material.id == material_id, Material.is_active.is_(True))
    )
    if material is None or material.category_id != category_id:
        raise BadRequestError(
            "Material does not exist or does not belong to the selected category.",
            code="invalid_material",
        )
    return material


def list_categories(db: Session) -> list[MaterialCategory]:
    return list(
        db.scalars(
            select(MaterialCategory)
            .where(MaterialCategory.is_active.is_(True))
            .order_by(MaterialCategory.sort_order, MaterialCategory.name)
        )
    )


def list_materials(
    db: Session, *, category_code: str | None = None, search: str | None = None
) -> list[Material]:
    stmt = select(Material).where(Material.is_active.is_(True))
    if category_code:
        stmt = stmt.join(MaterialCategory, MaterialCategory.id == Material.category_id).where(
            MaterialCategory.code == category_code
        )
    if search:
        stmt = stmt.where(Material.name.ilike(f"%{search}%"))
    return list(db.scalars(stmt.order_by(Material.name).limit(200)))
