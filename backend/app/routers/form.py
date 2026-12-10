from typing import Any

from fastapi import APIRouter

from app.core.deps import DbSession, OwnedEvent
from app.schemas.form_schema import FormSchema
from app.services import form_service

router = APIRouter(prefix="/events/{event_id}/form", tags=["form"])


@router.get("")
def get_form(event: OwnedEvent) -> dict[str, Any]:
    return event.form_schema


@router.put("")
def replace_form(db: DbSession, event: OwnedEvent, body: FormSchema) -> dict[str, Any]:
    return form_service.replace_form(db, event, body)
