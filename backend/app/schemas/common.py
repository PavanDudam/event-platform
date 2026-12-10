from typing import Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    """Paginated list response: {items, total, page, page_size} (ARCHITECTURE.md section 10)."""

    items: list[T]
    total: int
    page: int
    page_size: int


def strip_or_none(value: object) -> object:
    """Trim strings; an empty string becomes None so optional text fields can be cleared."""
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value
