"""THE registration transaction (ARCHITECTURE.md section 11) and the confirmation lookup."""

import secrets
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, ValidationFailed
from app.models import Event, Registration, TicketCategory
from app.schemas.registration import Confirmation, RegistrationCreate
from app.services.form_validation import validate
from app.services.registration_state import registration_state
from app.services.ticket_service import registered_counts

# Base32 without look-alikes (0/O, 1/I): 10 chars = 50 bits, not guessable.
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 10

CLOSED_MESSAGES = {
    "cancelled": "This event has been cancelled.",
    "not_published": "Registration is not open for this event.",
    "closed_by_organizer": "Registration has been closed by the organizer.",
    "not_started": "Registration has not opened yet.",
    "ended": "Registration has ended.",
}


def _new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


def get_public_event(db: Session, slug: str) -> Event:
    """Visitors see published and cancelled events (D17); drafts, unpublished and taken-down ones are a 404."""
    event = db.scalar(
        select(Event).where(
            Event.slug == slug, Event.status.in_(("published", "cancelled")), Event.is_taken_down.is_(False)
        )
    )
    if event is None:
        raise NotFound("Event not found.")
    return event


def register(db: Session, slug: str, data: RegistrationCreate) -> tuple[Registration, Event, TicketCategory]:
    event = get_public_event(db, slug)
    if event.status == "cancelled":
        raise Conflict(CLOSED_MESSAGES["cancelled"], code="REGISTRATION_CLOSED")

    # Validation is pure, so it runs before the lock to keep the transaction short.
    answers, errors = validate(event.form_schema, data.answers)
    if errors:
        raise ValidationFailed("Please fix the highlighted fields.", fields=errors)

    # Serialization point: every registration and ticket write for this event queues here.
    # populate_existing re-reads the row, so status/flags changed meanwhile are seen.
    event = db.scalar(
        select(Event).where(Event.id == event.id).with_for_update().execution_options(populate_existing=True)
    )
    categories = list(db.scalars(select(TicketCategory).where(TicketCategory.event_id == event.id)))
    state = registration_state(event, categories, registered_counts(db, event.id), datetime.now(UTC))

    category = next((c for c in categories if c.id == data.category_id), None)
    if category is None:
        raise ValidationFailed("Pick a ticket.", fields={"category_id": "Pick a ticket."})
    if state.reason not in (None, "sold_out"):
        raise Conflict(CLOSED_MESSAGES[state.reason], code="REGISTRATION_CLOSED")
    if state.remaining[category.id] == 0:  # already capped by the event-wide remaining
        msg = "This ticket just sold out. Pick another category if available."
        raise Conflict(msg, code="SOLD_OUT", fields={"category_id": msg})

    for _ in range(5):
        registration = Registration(
            event_id=event.id,
            category_id=category.id,
            reg_code=_new_code(),
            full_name=answers["full_name"],
            email=answers["email"],
            phone=answers.get("phone"),
            answers=answers,
        )
        try:
            # Savepoint: a failed insert rolls back only itself, so the event lock is kept for the retry.
            with db.begin_nested():
                db.add(registration)
        except IntegrityError as exc:
            if getattr(exc.orig.diag, "constraint_name", None) == "uq_registrations_event_id_email":
                db.rollback()
                msg = "This email is already registered for this event."
                raise Conflict(msg, code="DUPLICATE", fields={"email": msg}) from None
            continue  # reg_code collision: try a new code
        db.commit()
        return registration, event, category
    raise RuntimeError("Could not generate a unique registration code")


def confirmation(registration: Registration, event: Event, category: TicketCategory) -> Confirmation:
    return Confirmation(
        reg_code=registration.reg_code,
        full_name=registration.full_name,
        category_name=category.name,
        created_at=registration.created_at,
        event_name=event.name,
        event_slug=event.slug,
        starts_at=event.starts_at,
        ends_at=event.ends_at,
        timezone=event.timezone,
        mode=event.mode,
        venue=event.venue,
    )


def get_confirmation(db: Session, reg_code: str) -> Confirmation:
    row = db.execute(
        select(Registration, Event, TicketCategory)
        .join(Event, Event.id == Registration.event_id)
        .join(TicketCategory, TicketCategory.id == Registration.category_id)
        .where(Registration.reg_code == reg_code.upper(), Event.is_taken_down.is_(False))
    ).first()
    if row is None:
        raise NotFound("Registration not found.")
    return confirmation(*row)

