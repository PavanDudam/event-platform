from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Event, TicketCategory
from app.schemas.page_config import PageConfig
from app.schemas.public import PublicCategory, PublicEvent, PublicRegistrationState
from app.services.registration_state import registration_state
from app.services.storage_service import save_image
from app.services.ticket_service import registered_counts


def replace_page(db: Session, event: Event, page: PageConfig) -> dict[str, Any]:
    event.page_config = page.model_dump(mode="json")
    db.commit()
    return event.page_config


def upload_page_image(data: bytes) -> str:
    return save_image(data, "file", "page-images")


def public_view(db: Session, event: Event) -> PublicEvent:
    """The public page payload. Used by the organizer preview now and GET /public/events/{slug} in block 4."""
    categories = list(
        db.scalars(
            select(TicketCategory)
            .where(TicketCategory.event_id == event.id)
            .order_by(TicketCategory.sort_order, TicketCategory.name)
        )
    )
    state = registration_state(event, categories, registered_counts(db, event.id), datetime.now(UTC))
    return PublicEvent.model_validate(
        {
            **{k: getattr(event, k) for k in PublicEvent.model_fields if hasattr(event, k)},
            "categories": [
                PublicCategory(id=c.id, name=c.name, description=c.description, remaining=state.remaining[c.id])
                for c in categories
            ],
            "registration_state": PublicRegistrationState(open=state.open, reason=state.reason),
        }
    )
