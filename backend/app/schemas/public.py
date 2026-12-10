"""What visitors may see about an event: no org ids, no internal flags, no online link
(registrants get that in the confirmation email)."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel

from app.schemas.event import EventMode, EventStatus


class PublicCategory(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    remaining: int


class PublicRegistrationState(BaseModel):
    open: bool
    reason: str | None


class PublicEvent(BaseModel):
    slug: str
    name: str
    description: str | None
    category: str | None
    starts_at: datetime | None
    ends_at: datetime | None
    timezone: str
    mode: EventMode
    venue: str | None
    organizer_name: str | None
    contact_email: str | None
    contact_phone: str | None
    banner_url: str | None
    logo_url: str | None
    status: EventStatus
    reg_start_at: datetime | None
    reg_end_at: datetime | None
    page_config: dict[str, Any]
    form_schema: dict[str, Any]
    categories: list[PublicCategory]
    registration_state: PublicRegistrationState
