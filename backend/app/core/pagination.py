"""Pagination and sorting conventions.

``?page=1&page_size=20`` with ``page_size`` capped at 100. Responses put the
collection in ``data.items`` and the paging state in the same object:

    {"items": [...], "page": 1, "page_size": 20, "total": 57,
     "pages": 3, "has_next": true}

Sorting uses ``?sort=field`` / ``?sort=-field`` (descending) against a
per-endpoint whitelist so arbitrary SQL ordering is never possible.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Annotated, Any, Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel
from sqlalchemy import ColumnElement, desc
from sqlalchemy.orm import InstrumentedAttribute

T = TypeVar("T")


@dataclass(frozen=True)
class PageParams:
    page: int
    page_size: int

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size

    @property
    def limit(self) -> int:
        return self.page_size


def page_params(
    page: Annotated[int, Query(ge=1, description="1-based page number")] = 1,
    page_size: Annotated[int, Query(ge=1, le=100, description="Items per page (max 100)")] = 20,
) -> PageParams:
    return PageParams(page=page, page_size=page_size)


class Page(BaseModel, Generic[T]):
    items: list[T]
    page: int
    page_size: int
    total: int
    pages: int
    has_next: bool


def build_page(items: list[Any], total: int, params: PageParams) -> Page:
    pages = math.ceil(total / params.page_size) if total else 0
    return Page(
        items=items,
        page=params.page,
        page_size=params.page_size,
        total=total,
        pages=pages,
        has_next=params.page < pages,
    )


SORTABLE = dict[str, InstrumentedAttribute]


def resolve_sort(
    sort: str | None,
    allowed: dict[str, InstrumentedAttribute],
    default: str,
) -> list[ColumnElement]:
    """Translate ``-updated_at`` into an ORDER BY expression.

    Unknown fields fall back to the default instead of raising, so a bad sort
    never breaks a page.
    """
    requested = sort or default
    descending = requested.startswith("-")
    field = requested.lstrip("-")
    column = allowed.get(field)
    if column is None:
        field = default.lstrip("-")
        descending = default.startswith("-")
        column = allowed[field]
    return [desc(column) if descending else column.asc()]
