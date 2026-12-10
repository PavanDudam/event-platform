import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from app.schemas.event import EventMode


class RegistrationCreate(BaseModel):
    category_id: uuid.UUID
    # Validated against the event's form_schema by form_validation.validate().
    answers: dict[str, Any] = Field(max_length=50)


class Confirmation(BaseModel):
    """What the confirmation page shows. Reached by reg_code alone, so no email and no answers (section 9)."""

    reg_code: str
    full_name: str
    category_name: str
    created_at: datetime
    event_name: str
    event_slug: str
    starts_at: datetime | None
    ends_at: datetime | None
    timezone: str
    mode: EventMode
    venue: str | None
