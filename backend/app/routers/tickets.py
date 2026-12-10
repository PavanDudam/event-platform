import uuid

from fastapi import APIRouter, Response, status

from app.core.deps import DbSession, OwnedEvent
from app.schemas.ticket import TicketCreate, TicketOut, TicketUpdate
from app.services import ticket_service

router = APIRouter(prefix="/events/{event_id}/tickets", tags=["tickets"])


@router.get("")
def list_tickets(db: DbSession, event: OwnedEvent) -> list[TicketOut]:
    return ticket_service.list_tickets(db, event)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_ticket(db: DbSession, event: OwnedEvent, body: TicketCreate) -> TicketOut:
    return ticket_service.create_ticket(db, event, body)


@router.patch("/{ticket_id}")
def update_ticket(db: DbSession, event: OwnedEvent, ticket_id: uuid.UUID, body: TicketUpdate) -> TicketOut:
    return ticket_service.update_ticket(db, event, ticket_id, body)


@router.delete("/{ticket_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ticket(db: DbSession, event: OwnedEvent, ticket_id: uuid.UUID) -> Response:
    ticket_service.delete_ticket(db, event, ticket_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
