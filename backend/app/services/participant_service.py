"""Participants of one owned event: search, filters, detail and CSV export (ARCHITECTURE.md section 18)."""

import csv
import io
import uuid
from collections.abc import Iterator
from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models import Event, Registration, TicketCategory
from app.schemas.participant import ParticipantDetail, ParticipantOut
from app.services.event_service import escape_like


def _query(
    event: Event, search: str | None, category_id: uuid.UUID | None, date_from: date | None, date_to: date | None
) -> Select:
    """The one filter used by the list and the export, so a download matches what's on screen."""
    query = (
        select(Registration, TicketCategory.name)
        .join(TicketCategory, TicketCategory.id == Registration.category_id)
        .where(Registration.event_id == event.id)
    )
    if search and search.strip():
        pattern = f"%{escape_like(search.strip())}%"
        query = query.where(
            or_(
                Registration.full_name.ilike(pattern, escape="\\"),
                Registration.email.ilike(pattern, escape="\\"),
                Registration.phone.ilike(pattern, escape="\\"),
            )
        )
    if category_id:
        query = query.where(Registration.category_id == category_id)
    # Dates are days in the event's timezone, inclusive on both ends.
    tz = ZoneInfo(event.timezone)
    if date_from:
        query = query.where(Registration.created_at >= datetime.combine(date_from, time(), tz))
    if date_to:
        query = query.where(Registration.created_at < datetime.combine(date_to + timedelta(days=1), time(), tz))
    return query


def _out(registration: Registration, category_name: str) -> ParticipantOut:
    return ParticipantOut(
        id=registration.id,
        reg_code=registration.reg_code,
        full_name=registration.full_name,
        email=registration.email,
        phone=registration.phone,
        category_id=registration.category_id,
        category_name=category_name,
        created_at=registration.created_at,
    )


def list_participants(
    db: Session, event: Event, *, page: int, page_size: int, **filters: Any
) -> tuple[list[ParticipantOut], int]:
    query = _query(event, **filters)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(Registration.created_at.desc(), Registration.id).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return [_out(r, name) for r, name in rows], total


def get_participant(db: Session, event: Event, registration_id: uuid.UUID) -> ParticipantDetail:
    row = db.execute(
        select(Registration, TicketCategory.name)
        .join(TicketCategory, TicketCategory.id == Registration.category_id)
        .where(Registration.id == registration_id, Registration.event_id == event.id)
    ).first()
    if row is None:
        raise NotFound("Participant not found.")
    registration, name = row
    return ParticipantDetail(**_out(registration, name).model_dump(), answers=registration.answers)


# ---- CSV export ----

PROMOTED = ("full_name", "email", "phone")


def _safe(value: Any) -> str:
    """Spreadsheet formula injection guard: a cell starting with = + - @ would run as a formula."""
    if isinstance(value, list):
        value = "; ".join(str(v) for v in value)
    text = "" if value is None else str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def export_csv(db: Session, event: Event, **filters: Any) -> Iterator[str]:
    """Not a generator itself: the query runs now, while the request's DB session is open."""
    # shortcut: rows are loaded in one query, then streamed out; page through with yield_per if events reach ~100k registrations.
    rows = db.execute(_query(event, **filters).order_by(Registration.created_at, Registration.id)).all()
    return _csv_lines(event, rows)


def _csv_lines(event: Event, rows: list[Any]) -> Iterator[str]:
    tz = ZoneInfo(event.timezone)

    # Current form fields first, then answers to fields that were removed later.
    labels = {f["key"]: f["label"] for f in event.form_schema["fields"] if f["key"] not in PROMOTED}
    for registration, _ in rows:
        for key in registration.answers:
            if key not in PROMOTED and key not in labels:
                labels[key] = key

    buffer = io.StringIO()
    writer = csv.writer(buffer)

    def flush() -> str:
        text = buffer.getvalue()
        buffer.seek(0)
        buffer.truncate()
        return text

    writer.writerow(["Registration ID", "Registered At", "Ticket Category", "Full Name", "Email", "Phone", *labels.values()])
    yield "﻿" + flush()  # BOM so Excel reads UTF-8 names correctly
    for registration, category_name in rows:
        writer.writerow(
            [
                registration.reg_code,
                registration.created_at.astimezone(tz).strftime("%Y-%m-%d %H:%M"),
                *(_safe(v) for v in (category_name, registration.full_name, registration.email, registration.phone)),
                *(_safe(registration.answers.get(key)) for key in labels),
            ]
        )
        yield flush()
