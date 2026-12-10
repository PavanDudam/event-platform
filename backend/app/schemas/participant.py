import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel


class ParticipantOut(BaseModel):
    id: uuid.UUID
    reg_code: str
    full_name: str
    email: str
    phone: str | None
    category_id: uuid.UUID
    category_name: str
    created_at: datetime


class ParticipantDetail(ParticipantOut):
    answers: dict[str, Any]


class CategoryStats(BaseModel):
    id: uuid.UUID
    name: str
    quantity: int
    registered: int
    remaining: int


class EventStats(BaseModel):
    registered: int
    capacity: int
    remaining: int
    categories: list[CategoryStats]


class RecentRegistration(BaseModel):
    reg_code: str
    full_name: str
    event_id: uuid.UUID
    event_name: str
    category_name: str
    created_at: datetime


class DashboardSummary(BaseModel):
    total_events: int
    active_events: int  # published and not over
    upcoming_events: int
    past_events: int
    total_registrations: int
    recent_registrations: list[RecentRegistration]
