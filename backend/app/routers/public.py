"""Visitor routes: no auth. Only published/cancelled events, only non-sensitive data."""

from fastapi import APIRouter, BackgroundTasks, Request, status

from app.core.deps import DbSession
from app.core.rate_limit import limiter
from app.schemas.public import PublicEvent
from app.schemas.registration import Confirmation, RegistrationCreate
from app.services import page_service, registration_service
from app.services.email_service import ConfirmationEmail, send_confirmation

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/events/{slug}")
def get_event(db: DbSession, slug: str) -> PublicEvent:
    return page_service.public_view(db, registration_service.get_public_event(db, slug))


@router.post("/events/{slug}/register", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def register(
    request: Request,  # required by the rate limiter
    db: DbSession,
    slug: str,
    body: RegistrationCreate,
    background: BackgroundTasks,
) -> Confirmation:
    registration, event, category = registration_service.register(db, slug, body)
    # Queued after commit: runs once the response is sent, and a failure can't undo the registration.
    background.add_task(
        send_confirmation,
        ConfirmationEmail(
            to_email=registration.email,
            to_name=registration.full_name,
            reg_code=registration.reg_code,
            event_name=event.name,
            category_name=category.name,
            starts_at=event.starts_at,
            timezone=event.timezone,
            mode=event.mode,
            venue=event.venue,
            online_link=event.online_link,
        ),
    )
    return registration_service.confirmation(registration, event, category)


@router.get("/registrations/{reg_code}")
def get_registration(db: DbSession, reg_code: str) -> Confirmation:
    return registration_service.get_confirmation(db, reg_code)
