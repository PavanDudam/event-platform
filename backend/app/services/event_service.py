"""Event create/list/update/delete rules. Publish and the rest of the state machine arrive in block 5."""

from typing import Any, Literal

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ValidationFailed
from app.models import Event, Organization
from app.schemas.event import EventCreate, EventUpdate
from app.services import slug_service
from app.services.storage_service import save_image

SLUG_RETRIES = 3
NOT_NULL_FIELDS = ("name", "timezone", "mode")


def default_form_schema() -> dict[str, Any]:
    """New events start with full name, email (both locked) and phone (ARCHITECTURE.md section 6)."""
    return {
        "version": 1,
        "fields": [
            {"key": "full_name", "type": "text", "label": "Full Name", "required": True, "locked": True},
            {"key": "email", "type": "email", "label": "Email", "required": True, "locked": True},
            {"key": "phone", "type": "phone", "label": "Phone", "required": False},
        ],
    }


def default_page_config(event: Event) -> dict[str, Any]:
    return {
        "version": 1,
        "template": "classic",
        "theme": {"primary_color": "#4f46e5", "font": "Inter", "background": "#ffffff"},
        "hero": {"heading": event.name, "subheading": ""},
        "highlights": [],
        "sections": [
            {"id": "s1", "type": "about", "visible": True, "heading": "About the Event", "body": event.description or ""},
        ],
    }


def _check_times(event: Event) -> None:
    """Mirror the DB CHECKs so bad input is a 422 naming the field, not a 500."""
    errors: dict[str, str] = {}
    if event.starts_at and event.ends_at and event.ends_at <= event.starts_at:
        errors["ends_at"] = "The event must end after it starts."
    if event.reg_start_at and event.reg_end_at and event.reg_end_at <= event.reg_start_at:
        errors["reg_end_at"] = "Registration must close after it opens."
    if errors:
        raise ValidationFailed("Please fix the dates.", fields=errors)


def create_event(db: Session, org: Organization, data: EventCreate) -> Event:
    for attempt in range(SLUG_RETRIES):
        event = Event(org_id=org.id, **data.model_dump())
        _check_times(event)
        event.slug = slug_service.unique_slug(db, event.name)
        event.form_schema = default_form_schema()
        event.page_config = default_page_config(event)
        db.add(event)
        try:
            db.commit()
            return event
        except IntegrityError as exc:
            # Another request took the same slug between our check and insert: try the next one.
            db.rollback()
            if getattr(exc.orig.diag, "constraint_name", None) != "uq_events_slug" or attempt == SLUG_RETRIES - 1:
                raise
    raise AssertionError("unreachable")


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_events(
    db: Session,
    org: Organization,
    *,
    status: str | None,
    when: Literal["upcoming", "past"] | None,
    q: str | None,
    page: int,
    page_size: int,
) -> tuple[list[Event], int]:
    query = select(Event).where(Event.org_id == org.id)
    if status:
        query = query.where(Event.status == status)
    if when == "upcoming":
        # An event in progress still counts as upcoming; undated drafts land here too.
        query = query.where(or_(Event.ends_at.is_(None), Event.ends_at >= func.now()))
    elif when == "past":
        query = query.where(Event.ends_at < func.now())
    if q and q.strip():
        query = query.where(Event.name.ilike(f"%{_escape_like(q.strip())}%", escape="\\"))

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    items = db.scalars(
        query.order_by(Event.created_at.desc(), Event.id).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return list(items), total


def update_event(db: Session, event: Event, data: EventUpdate) -> Event:
    values = data.model_dump(exclude_unset=True)
    nulls = {k: "This field cannot be empty." for k in NOT_NULL_FIELDS if k in values and values[k] is None}
    if nulls:
        raise ValidationFailed("Some fields are invalid.", fields=nulls)
    for key, value in values.items():
        setattr(event, key, value)
    _check_times(event)
    db.commit()
    return event


def delete_event(db: Session, event: Event) -> None:
    # Postgres cascades to ticket categories and registrations (ON DELETE CASCADE).
    db.delete(event)
    db.commit()


def set_image(db: Session, event: Event, kind: Literal["banner", "logo"], data: bytes) -> Event:
    # shortcut: the old image stays in storage; clean up orphans if storage cost ever matters.
    setattr(event, f"{kind}_url", save_image(data, kind, f"event-{kind}s"))
    db.commit()
    return event
