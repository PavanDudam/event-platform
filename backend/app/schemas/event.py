import re
import uuid
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AwareDatetime, BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.auth import normalize_phone
from app.schemas.common import strip_or_none

HTTPS_URL_RE = re.compile(r"https://[^\s/$.?#][^\s]*", re.IGNORECASE)

EventStatus = Literal["draft", "published", "unpublished", "cancelled"]
EventMode = Literal["online", "offline"]


class EventFields(BaseModel):
    """Editable event details. Everything is optional so drafts can be saved half-filled;
    publish (event_service.publish_problems) checks the required ones."""

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=5000)
    category: str | None = Field(default=None, max_length=60)

    # Timezone-aware: the client combines date + time pickers with the event timezone.
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    timezone: str | None = Field(default=None, max_length=64)

    mode: EventMode | None = None
    venue: str | None = Field(default=None, max_length=300)
    online_link: str | None = Field(default=None, max_length=500)

    organizer_name: str | None = Field(default=None, max_length=120)
    contact_email: EmailStr | None = Field(default=None, max_length=254)
    contact_phone: str | None = None

    max_registrations: int | None = Field(default=None, gt=0, le=1_000_000)
    reg_start_at: AwareDatetime | None = None
    reg_end_at: AwareDatetime | None = None

    @field_validator(
        "name", "description", "category", "timezone", "venue", "online_link",
        "organizer_name", "contact_email", "contact_phone", mode="before",
    )
    @classmethod
    def _strip(cls, v: object) -> object:
        return strip_or_none(v)

    @field_validator("timezone")
    @classmethod
    def _valid_timezone(cls, v: str | None) -> str | None:
        if v is None:
            return v
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Unknown timezone.") from None
        return v

    @field_validator("online_link")
    @classmethod
    def _https_only(cls, v: str | None) -> str | None:
        if v is not None and not HTTPS_URL_RE.fullmatch(v):
            raise ValueError("Enter a full https:// link.")
        return v

    @field_validator("contact_email")
    @classmethod
    def _lower_email(cls, v: str | None) -> str | None:
        return v.lower() if v else v

    @field_validator("contact_phone")
    @classmethod
    def _valid_phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v else v


class EventCreate(EventFields):
    name: str = Field(min_length=2, max_length=120)
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    mode: EventMode = "offline"


class EventUpdate(EventFields):
    """Partial update: only fields present in the body change (the service rejects nulls
    for NOT NULL columns, so the error names the field)."""


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    description: str | None
    category: str | None
    starts_at: datetime | None
    ends_at: datetime | None
    timezone: str
    mode: EventMode
    venue: str | None
    online_link: str | None
    organizer_name: str | None
    contact_email: str | None
    contact_phone: str | None
    banner_url: str | None
    logo_url: str | None
    status: EventStatus
    registrations_closed: bool
    max_registrations: int | None
    reg_start_at: datetime | None
    reg_end_at: datetime | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
