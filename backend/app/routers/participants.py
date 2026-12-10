import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse

from app.core.deps import DbSession, OwnedEvent
from app.schemas.common import Page
from app.schemas.participant import EventStats, ParticipantDetail, ParticipantOut
from app.services import participant_service, stats_service

router = APIRouter(prefix="/events/{event_id}", tags=["participants"])


def _filters(
    search: Annotated[str | None, Query(max_length=100)] = None,
    category_id: uuid.UUID | None = None,
    date_from: Annotated[date | None, Query(alias="from")] = None,
    date_to: Annotated[date | None, Query(alias="to")] = None,
) -> dict:
    """Shared by the list and the export, so a download matches what's on screen."""
    return {"search": search, "category_id": category_id, "date_from": date_from, "date_to": date_to}


Filters = Annotated[dict, Depends(_filters)]


@router.get("/stats")
def stats(db: DbSession, event: OwnedEvent) -> EventStats:
    return stats_service.event_stats(db, event)


@router.get("/registrations")
def list_registrations(
    db: DbSession,
    event: OwnedEvent,
    filters: Filters,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> Page[ParticipantOut]:
    items, total = participant_service.list_participants(
        db, event, page=page, page_size=page_size, **filters
    )
    return Page[ParticipantOut](items=items, total=total, page=page, page_size=page_size)


# Declared before /registrations/{registration_id}, which would otherwise try to parse "export" as a UUID.
@router.get("/registrations/export")
def export_registrations(
    db: DbSession,
    event: OwnedEvent,
    filters: Filters,
) -> StreamingResponse:
    lines = participant_service.export_csv(db, event, **filters)
    return StreamingResponse(
        lines,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{event.slug}-participants.csv"'},
    )


@router.get("/registrations/{registration_id}")
def get_registration(db: DbSession, event: OwnedEvent, registration_id: uuid.UUID) -> ParticipantDetail:
    return participant_service.get_participant(db, event, registration_id)
