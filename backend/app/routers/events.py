from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, File, Query, Response, UploadFile, status

from app.core.deps import CurrentOrg, DbSession, OwnedEvent
from app.schemas.common import Page
from app.schemas.event import EventCreate, EventOut, EventStatus, EventUpdate
from app.services import event_service
from app.services.email_service import cancellation_notice, send_notice, update_notice
from app.services.storage_service import MAX_IMAGE_BYTES

router = APIRouter(prefix="/events", tags=["events"])


@router.post("", status_code=status.HTTP_201_CREATED)
def create_event(db: DbSession, org: CurrentOrg, body: EventCreate) -> EventOut:
    return EventOut.model_validate(event_service.create_event(db, org, body))


@router.get("")
def list_events(
    db: DbSession,
    org: CurrentOrg,
    status: EventStatus | None = None,
    when: Literal["upcoming", "past"] | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> Page[EventOut]:
    items, total = event_service.list_events(
        db, org, status=status, when=when, q=q, page=page, page_size=page_size
    )
    return Page[EventOut](
        items=[EventOut.model_validate(e) for e in items], total=total, page=page, page_size=page_size
    )


@router.get("/{event_id}")
def get_event(event: OwnedEvent) -> EventOut:
    return EventOut.model_validate(event)


@router.patch("/{event_id}")
def update_event(db: DbSession, event: OwnedEvent, body: EventUpdate, background: BackgroundTasks) -> EventOut:
    before = event_service.key_details(event)
    event = event_service.update_event(db, event, body)
    if event.status != "cancelled" and event_service.key_details(event) != before:
        notice = update_notice(event.name, event.slug, event.starts_at, event.timezone, event.mode, event.venue, event.online_link)
        background.add_task(send_notice, notice, event_service.registrants(db, event))
    return EventOut.model_validate(event)


# Explicit paths: a "/{event_id}/{action}" param would also catch /tickets, /banner and /logo.
@router.post("/{event_id}/publish")
def publish(db: DbSession, event: OwnedEvent) -> EventOut:
    return EventOut.model_validate(event_service.change_status(db, event, "publish"))


@router.post("/{event_id}/unpublish")
def unpublish(db: DbSession, event: OwnedEvent) -> EventOut:
    return EventOut.model_validate(event_service.change_status(db, event, "unpublish"))


@router.post("/{event_id}/close-registrations")
def close_registrations(db: DbSession, event: OwnedEvent) -> EventOut:
    return EventOut.model_validate(event_service.change_status(db, event, "close-registrations"))


@router.post("/{event_id}/reopen-registrations")
def reopen_registrations(db: DbSession, event: OwnedEvent) -> EventOut:
    return EventOut.model_validate(event_service.change_status(db, event, "reopen-registrations"))


@router.post("/{event_id}/cancel")
def cancel(db: DbSession, event: OwnedEvent, background: BackgroundTasks) -> EventOut:
    event = event_service.change_status(db, event, "cancel")
    background.add_task(send_notice, cancellation_notice(event.name, event.slug), event_service.registrants(db, event))
    return EventOut.model_validate(event)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(db: DbSession, event: OwnedEvent) -> Response:
    event_service.delete_event(db, event)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _read_upload(file: UploadFile) -> bytes:
    # Read one byte past the limit: enough to reject oversize files without loading them whole.
    return file.file.read(MAX_IMAGE_BYTES + 1)


@router.post("/{event_id}/banner")
def upload_banner(db: DbSession, event: OwnedEvent, file: Annotated[UploadFile, File()]) -> EventOut:
    return EventOut.model_validate(event_service.set_image(db, event, "banner", _read_upload(file)))


@router.post("/{event_id}/logo")
def upload_logo(db: DbSession, event: OwnedEvent, file: Annotated[UploadFile, File()]) -> EventOut:
    return EventOut.model_validate(event_service.set_image(db, event, "logo", _read_upload(file)))
