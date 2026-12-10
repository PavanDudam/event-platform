from typing import Annotated, Any

from fastapi import APIRouter, File, UploadFile

from app.core.deps import DbSession, OwnedEvent
from app.schemas.page_config import PageConfig
from app.schemas.public import PublicEvent
from app.services import page_service
from app.services.storage_service import MAX_IMAGE_BYTES

router = APIRouter(prefix="/events/{event_id}", tags=["page"])


@router.get("/page")
def get_page(event: OwnedEvent) -> dict[str, Any]:
    return event.page_config


@router.put("/page")
def replace_page(db: DbSession, event: OwnedEvent, body: PageConfig) -> dict[str, Any]:
    return page_service.replace_page(db, event, body)


@router.post("/page/images")
def upload_page_image(event: OwnedEvent, file: Annotated[UploadFile, File()]) -> dict[str, str]:
    # Read one byte past the limit: enough to reject oversize files without loading them whole.
    return {"url": page_service.upload_page_image(file.file.read(MAX_IMAGE_BYTES + 1))}


@router.get("/preview")
def preview(db: DbSession, event: OwnedEvent) -> PublicEvent:
    """Exactly what the public page will receive, but works for drafts."""
    return page_service.public_view(db, event)
