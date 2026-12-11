import uuid
from datetime import datetime

from pydantic import BaseModel


class AdminAuthResponse(BaseModel):
    access_token: str
    email: str


class PlatformStats(BaseModel):
    organizations: int
    active_organizations: int
    events: int
    registrations: int


class AdminOrg(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    phone: str
    is_active: bool
    created_at: datetime
    events: int
    registrations: int


class AdminEvent(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    status: str
    is_taken_down: bool
    starts_at: datetime | None
    org_id: uuid.UUID
    org_name: str
    registrations: int


class OrgActiveUpdate(BaseModel):
    is_active: bool


class EventTakedownUpdate(BaseModel):
    is_taken_down: bool
