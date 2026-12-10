"""Public URL slugs (ARCHITECTURE.md section 8). Generated once at creation, never changed."""

import re
import secrets
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Event

MAX_LEN = 60
RESERVED = {"admin", "api", "new", "login"}


def slugify(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")
    return slug[:MAX_LEN].rstrip("-") or "event"


def _with_suffix(base: str, suffix: str) -> str:
    return f"{base[: MAX_LEN - len(suffix) - 1].rstrip('-')}-{suffix}"


def candidate_slugs(name: str):
    """base, base-2 .. base-5, then random suffixes forever."""
    base = slugify(name)
    yield base
    for n in range(2, 6):
        yield _with_suffix(base, str(n))
    while True:
        yield _with_suffix(base, secrets.token_hex(3))


def unique_slug(db: Session, name: str) -> str:
    """First free candidate. The UNIQUE(slug) constraint is still the real guard against
    races; the caller retries on IntegrityError."""
    for slug in candidate_slugs(name):
        if slug in RESERVED:
            continue
        if db.scalar(select(Event.id).where(Event.slug == slug)) is None:
            return slug
    raise AssertionError("unreachable")
