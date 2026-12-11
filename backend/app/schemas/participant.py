import uuid
from datetime import date, datetime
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


class DailyCount(BaseModel):
    date: date
    count: int


class EventStats(BaseModel):
    registered: int
    capacity: int
    remaining: int
    categories: list[CategoryStats]
    daily: list[DailyCount]  # first to last registration day, in the event's timezone, gaps filled with 0


class RecentRegistration(BaseModel):
    reg_code: str
    full_name: str
    event_id: uuid.UUID
    event_name: str
    category_name: str
    created_at: datetime


class EventBrief(BaseModel):
    id: uuid.UUID
    name: str
    status: str
    starts_at: datetime | None
    ends_at: datetime | None
    timezone: str


class DashboardSummary(BaseModel):
    # live + not_live + ended == total, so the cards never overlap (D58)
    total_events: int
    live_events: int  # published and not over
    not_live_events: int  # not over, but draft, unpublished or cancelled
    ended_events: int
    upcoming: list[EventBrief]  # next 5 not over, soonest first
    past: list[EventBrief]  # last 5 ended, latest first
    unpublished_soon: list[EventBrief]  # draft or unpublished, starting within 7 days
    total_registrations: int
    recent_registrations: list[RecentRegistration]
