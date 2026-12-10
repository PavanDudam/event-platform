"""Event stats and the org dashboard (ARCHITECTURE.md section 17). Everything is scoped by the
caller: an owned event, or the current org."""

from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import Event, Organization, Registration, TicketCategory
from app.schemas.participant import CategoryStats, DashboardSummary, EventStats, RecentRegistration
from app.services.registration_state import registration_state
from app.services.ticket_service import registered_counts


def event_stats(db: Session, event: Event) -> EventStats:
    categories = list(
        db.scalars(
            select(TicketCategory)
            .where(TicketCategory.event_id == event.id)
            .order_by(TicketCategory.sort_order, TicketCategory.name)
        )
    )
    counts = registered_counts(db, event.id)
    # Same function as the public page, so "remaining" matches what visitors see.
    state = registration_state(event, categories, counts, datetime.now(UTC))
    capacity = event.max_registrations if event.max_registrations is not None else sum(c.quantity for c in categories)
    return EventStats(
        registered=sum(counts.values()),
        capacity=capacity,
        remaining=state.event_remaining,
        categories=[
            CategoryStats(
                id=c.id, name=c.name, quantity=c.quantity, registered=counts.get(c.id, 0), remaining=state.remaining[c.id]
            )
            for c in categories
        ],
    )


def dashboard_summary(db: Session, org: Organization) -> DashboardSummary:
    now = func.now()
    not_over = or_(Event.ends_at.is_(None), Event.ends_at >= now)  # in progress counts as upcoming
    total, active, upcoming, past = db.execute(
        select(
            func.count(),
            func.count().filter(Event.status == "published", not_over),
            func.count().filter(not_over),
            func.count().filter(Event.ends_at < now),
        ).where(Event.org_id == org.id)
    ).one()
    registrations = db.scalar(
        select(func.count()).select_from(Registration).join(Event).where(Event.org_id == org.id)
    )
    recent = db.execute(
        select(
            Registration.reg_code,
            Registration.full_name,
            Event.id.label("event_id"),
            Event.name.label("event_name"),
            TicketCategory.name.label("category_name"),
            Registration.created_at,
        )
        .join(Event, Event.id == Registration.event_id)
        .join(TicketCategory, TicketCategory.id == Registration.category_id)
        .where(Event.org_id == org.id)
        .order_by(Registration.created_at.desc())
        .limit(10)
    ).all()
    return DashboardSummary(
        total_events=total,
        active_events=active,
        upcoming_events=upcoming,
        past_events=past,
        total_registrations=registrations or 0,
        recent_registrations=[RecentRegistration.model_validate(r._asdict()) for r in recent],
    )
