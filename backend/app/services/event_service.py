"""Event create/list/update/delete rules and the lifecycle state machine (ARCHITECTURE.md section 7)."""

from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, ValidationFailed
from app.models import Event, Organization, Registration, TicketCategory
from app.schemas.event import EventCreate, EventUpdate
from app.services import slug_service
from app.services.email_service import Recipient
from app.services.storage_service import save_image
from app.services.ticket_service import lock_event, registered_counts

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


def escape_like(text: str) -> str:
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
        query = query.where(Event.name.ilike(f"%{escape_like(q.strip())}%", escape="\\"))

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
    if values.get("max_registrations") is not None:
        # Same lock as registrations, so the count can't grow between this check and the commit.
        lock_event(db, event)
        registered = sum(registered_counts(db, event.id).values())
        if values["max_registrations"] < registered:
            msg = f"{registered} people already registered for this event."
            raise ValidationFailed(msg, fields={"max_registrations": f"Must be at least {registered}."})
    changed = {k for k, v in values.items() if getattr(event, k) != v}
    now = datetime.now(UTC)
    before = publish_problems(db, event, now) if event.status == "published" else {}
    for key, value in values.items():
        setattr(event, key, value)
    _check_times(event)
    if event.status == "published":
        # A live event must keep passing the publish checks. Only problems this edit causes
        # count: an event already in progress can still have its description edited (D56).
        after = publish_problems(db, event, now)
        bad = {k: v for k, v in after.items() if k not in before or k in changed}
        if bad:
            db.rollback()
            raise ValidationFailed("A published event must still pass the publish checks.", code="PUBLISH_CHECKS_FAILED", fields=bad)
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


# ---- Lifecycle (section 7) ----

Action = Literal["publish", "unpublish", "close-registrations", "reopen-registrations", "cancel"]

# action -> statuses it is allowed from
ALLOWED_FROM: dict[str, tuple[str, ...]] = {
    "publish": ("draft", "unpublished"),
    "unpublish": ("published",),
    "close-registrations": ("published",),
    "reopen-registrations": ("published",),
    "cancel": ("published", "unpublished"),
}


def publish_problems(db: Session, event: Event, now: datetime) -> dict[str, str]:
    """Everything that blocks publishing, keyed by field, so the UI can show a checklist."""
    problems: dict[str, str] = {}
    if not event.starts_at:
        problems["starts_at"] = "Set when the event starts."
    elif event.starts_at <= now:
        problems["starts_at"] = "The event start is in the past."
    if not event.ends_at:
        problems["ends_at"] = "Set when the event ends."
    if event.mode == "offline" and not event.venue:
        problems["venue"] = "Add a venue for an in-person event."
    if event.mode == "online" and not event.online_link:
        problems["online_link"] = "Add the join link for an online event."
    if event.reg_end_at and event.ends_at and event.reg_end_at > event.ends_at:
        problems["reg_end_at"] = "Registration must close before the event ends."
    if not db.scalar(select(TicketCategory.id).where(TicketCategory.event_id == event.id).limit(1)):
        problems["tickets"] = "Add at least one ticket category."
    return problems


# Changing any of these after people registered emails them the new details (D62).
KEY_DETAILS = ("starts_at", "ends_at", "timezone", "mode", "venue", "online_link")


def key_details(event: Event) -> tuple[Any, ...]:
    return tuple(getattr(event, k) for k in KEY_DETAILS)


def registrants(db: Session, event: Event) -> list[Recipient]:
    """Plain values for a background email task (D57)."""
    rows = db.execute(select(Registration.email, Registration.full_name).where(Registration.event_id == event.id)).all()
    return [Recipient(email=e, name=n) for e, n in rows]


def change_status(db: Session, event: Event, action: Action) -> Event:
    # Same lock as tickets and registrations: no ticket can be deleted mid-check, and a
    # registration in flight finishes before the status changes.
    lock_event(db, event)
    if event.status not in ALLOWED_FROM[action]:
        raise Conflict(f"Can't {action.replace('-', ' ')} an event that is {event.status}.", code="INVALID_TRANSITION")
    now = datetime.now(UTC)
    if action not in ("publish", "unpublish") and event.ends_at and event.ends_at < now:
        # Publish has its own checklist; cancelling a finished event would email everyone (D59).
        raise Conflict("This event has already ended.", code="EVENT_ENDED")

    if action == "publish":
        problems = publish_problems(db, event, now)
        if problems:
            raise ValidationFailed("Fix these before publishing.", code="PUBLISH_CHECKS_FAILED", fields=problems)
        event.status = "published"
        event.published_at = event.published_at or now
    elif action == "unpublish":
        event.status = "unpublished"
    elif action == "cancel":
        event.status = "cancelled"
    else:
        event.registrations_closed = action == "close-registrations"
    db.commit()
    return event
