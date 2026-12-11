"""Event stats and the org dashboard (ARCHITECTURE.md section 17). Everything is scoped by the
caller: an owned event, or the current org."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import Event, Organization, Registration, TicketCategory
from app.schemas.participant import CategoryStats, DailyCount, DashboardSummary, EventBrief, EventStats, RecentRegistration
from app.services.registration_state import registration_state
from app.services.ticket_service import registered_counts

UNPUBLISHED_SOON_DAYS = 7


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
    # Group by the calendar day where the event happens, not UTC (D65).
    day = func.date(func.timezone(event.timezone, Registration.created_at))
    per_day = dict(db.execute(select(day, func.count()).where(Registration.event_id == event.id).group_by(day)).all())
    daily = []
    if per_day:
        first, last = min(per_day), max(per_day)
        daily = [
            DailyCount(date=first + timedelta(days=i), count=per_day.get(first + timedelta(days=i), 0))
            for i in range((last - first).days + 1)
        ]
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
        daily=daily,
    )


def dashboard_summary(db: Session, org: Organization) -> DashboardSummary:
    now = func.now()
    not_over = or_(Event.ends_at.is_(None), Event.ends_at >= now)  # in progress counts as upcoming
    total, live, ended = db.execute(
        select(
            func.count(),
            func.count().filter(Event.status == "published", not_over),
            func.count().filter(Event.ends_at < now),
        ).where(Event.org_id == org.id)
    ).one()
    mine = select(Event).where(Event.org_id == org.id)
    upcoming = db.scalars(mine.where(not_over).order_by(Event.starts_at.asc().nulls_last(), Event.id).limit(5))
    past = db.scalars(mine.where(Event.ends_at < now).order_by(Event.ends_at.desc(), Event.id).limit(5))
    # Not public yet but starting within a week: the organizer may have forgotten to publish (D64).
    # A start already in the past can't be published, so those are left out.
    unpublished_soon = db.scalars(
        mine.where(
            Event.status.in_(("draft", "unpublished")),
            Event.starts_at > now,
            Event.starts_at <= now + timedelta(days=UNPUBLISHED_SOON_DAYS),
        ).order_by(Event.starts_at, Event.id)
    )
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
        live_events=live,
        not_live_events=total - live - ended,
        ended_events=ended,
        upcoming=[EventBrief.model_validate(e, from_attributes=True) for e in upcoming],
        past=[EventBrief.model_validate(e, from_attributes=True) for e in past],
        unpublished_soon=[EventBrief.model_validate(e, from_attributes=True) for e in unpublished_soon],
        total_registrations=registrations or 0,
        recent_registrations=[RecentRegistration.model_validate(r._asdict()) for r in recent],
    )
