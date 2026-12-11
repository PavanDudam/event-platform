"""Ticket category CRUD. Quantity and delete rules depend on registration counts, so they
lock the event row first: the same lock the registration transaction takes (section 11)."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, ValidationFailed
from app.models import Event, Registration, TicketCategory
from app.schemas.ticket import TicketCreate, TicketOut, TicketUpdate


def registered_counts(db: Session, event_id: uuid.UUID) -> dict[uuid.UUID, int]:
    rows = db.execute(
        select(Registration.category_id, func.count())
        .where(Registration.event_id == event_id)
        .group_by(Registration.category_id)
    ).all()
    return {category_id: count for category_id, count in rows}


def _out(ticket: TicketCategory, registered: int) -> TicketOut:
    return TicketOut.model_validate(ticket).model_copy(update={"registered": registered})


def lock_event(db: Session, event: Event) -> None:
    db.execute(select(Event.id).where(Event.id == event.id).with_for_update())


def _name_taken() -> Conflict:
    msg = "A ticket category with this name already exists."
    return Conflict(msg, code="TICKET_NAME_TAKEN", fields={"name": msg})


def _check_name_free(db: Session, event: Event, name: str, exclude_id: uuid.UUID | None = None) -> None:
    """"VIP" and "vip" count as the same category. Safe from races because every ticket
    write holds the event row lock; UNIQUE(event_id, name) stays as the exact-match backstop."""
    query = select(TicketCategory.id).where(
        TicketCategory.event_id == event.id, func.lower(TicketCategory.name) == name.lower()
    )
    if exclude_id:
        query = query.where(TicketCategory.id != exclude_id)
    if db.scalar(query) is not None:
        raise _name_taken()


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig.diag, "constraint_name", None) == "uq_ticket_categories_event_id_name":
            raise _name_taken() from None
        raise


def list_tickets(db: Session, event: Event) -> list[TicketOut]:
    tickets = db.scalars(
        select(TicketCategory)
        .where(TicketCategory.event_id == event.id)
        .order_by(TicketCategory.sort_order, TicketCategory.name)
    ).all()
    counts = registered_counts(db, event.id)
    return [_out(t, counts.get(t.id, 0)) for t in tickets]


def _get_ticket(db: Session, event: Event, ticket_id: uuid.UUID) -> TicketCategory:
    ticket = db.scalar(
        select(TicketCategory).where(TicketCategory.id == ticket_id, TicketCategory.event_id == event.id)
    )
    if ticket is None:
        raise NotFound("Ticket category not found.")
    return ticket


def create_ticket(db: Session, event: Event, data: TicketCreate) -> TicketOut:
    lock_event(db, event)
    _check_name_free(db, event, data.name)
    sort_order = data.sort_order
    if sort_order is None:
        last = db.scalar(select(func.max(TicketCategory.sort_order)).where(TicketCategory.event_id == event.id))
        sort_order = 0 if last is None else last + 1
    ticket = TicketCategory(
        event_id=event.id, name=data.name, description=data.description, quantity=data.quantity, sort_order=sort_order
    )
    db.add(ticket)
    _commit(db)
    return _out(ticket, 0)


def update_ticket(db: Session, event: Event, ticket_id: uuid.UUID, data: TicketUpdate) -> TicketOut:
    values = data.model_dump(exclude_unset=True)
    nulls = {k: "This field cannot be empty." for k in ("name", "quantity", "sort_order") if k in values and values[k] is None}
    if nulls:
        raise ValidationFailed("Some fields are invalid.", fields=nulls)

    lock_event(db, event)
    ticket = _get_ticket(db, event, ticket_id)
    if "name" in values:
        _check_name_free(db, event, values["name"], exclude_id=ticket.id)
    registered = registered_counts(db, event.id).get(ticket.id, 0)
    if "quantity" in values and values["quantity"] < registered:
        msg = f"{registered} people already registered for this category."
        raise ValidationFailed(msg, fields={"quantity": f"Must be at least {registered}."})
    for key, value in values.items():
        setattr(ticket, key, value)
    _commit(db)
    return _out(ticket, registered)


def delete_ticket(db: Session, event: Event, ticket_id: uuid.UUID) -> None:
    lock_event(db, event)
    ticket = _get_ticket(db, event, ticket_id)
    if registered_counts(db, event.id).get(ticket.id, 0):
        raise Conflict("This category has registrations and can't be deleted.", code="TICKET_HAS_REGISTRATIONS")
    if event.status == "published" and db.scalar(select(func.count()).where(TicketCategory.event_id == event.id)) == 1:
        raise Conflict("A published event needs at least one ticket category.", code="LAST_TICKET")
    db.delete(ticket)
    db.commit()
