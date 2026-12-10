"""THE "is registration open?" function (ARCHITECTURE.md section 7). Pure: the caller passes counts
and the time. The public page, the preview and the registration transaction all use it."""

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from app.models import Event, TicketCategory

Reason = Literal["cancelled", "not_published", "closed_by_organizer", "not_started", "ended", "sold_out"]


@dataclass
class RegistrationState:
    open: bool
    reason: Reason | None
    event_remaining: int
    # Seats left per category, already capped by the event-wide remaining.
    remaining: dict[uuid.UUID, int] = field(default_factory=dict)


def registration_state(
    event: Event, categories: list[TicketCategory], counts: dict[uuid.UUID, int], now: datetime
) -> RegistrationState:
    total = sum(counts.values())
    cap = event.max_registrations if event.max_registrations is not None else sum(c.quantity for c in categories)
    event_remaining = max(0, cap - total)
    remaining = {c.id: max(0, min(c.quantity - counts.get(c.id, 0), event_remaining)) for c in categories}

    # Empty window (D32): opens on publish, closes when the event ends.
    closes_at = event.reg_end_at or event.ends_at
    reason: Reason | None = None
    if event.status == "cancelled":
        reason = "cancelled"
    elif event.status != "published" or event.is_taken_down:
        reason = "not_published"
    elif event.registrations_closed:
        reason = "closed_by_organizer"
    elif event.reg_start_at and now < event.reg_start_at:
        reason = "not_started"
    elif closes_at and now >= closes_at:
        reason = "ended"
    elif not any(remaining.values()):
        reason = "sold_out"
    return RegistrationState(open=reason is None, reason=reason, event_remaining=event_remaining, remaining=remaining)
