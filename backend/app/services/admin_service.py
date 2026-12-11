"""Platform admin (ARCHITECTURE.md section 10, D66): sees every org and event, can deactivate orgs
and take events down. Deactivation and takedown are enforced where orgs log in and where the public
reads events, so this service only flips the flags."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import NotFound, Unauthorized
from app.core.security import DUMMY_PASSWORD_HASH, hash_password, verify_password
from app.models import Admin, Event, Organization, Registration
from app.schemas.admin import AdminEvent, AdminOrg, PlatformStats


def authenticate(db: Session, email: str, password: str) -> Admin:
    admin = db.scalar(select(Admin).where(Admin.email == email))
    # Always run one bcrypt check so unknown emails aren't faster to reject.
    valid = verify_password(password, admin.password_hash if admin else DUMMY_PASSWORD_HASH)
    if admin is None or not valid:
        raise Unauthorized("Invalid email or password.", code="INVALID_CREDENTIALS")
    return admin


def ensure_admin(db: Session, email: str, password: str) -> bool:
    """Create the admin if missing (there is no admin sign-up). Returns True if it was created."""
    email = email.strip().lower()
    if db.scalar(select(Admin.id).where(Admin.email == email)):
        return False
    db.add(Admin(email=email, password_hash=hash_password(password)))
    db.commit()
    return True


def stats(db: Session) -> PlatformStats:
    orgs, active = db.execute(
        select(func.count(), func.count().filter(Organization.is_active)).select_from(Organization)
    ).one()
    return PlatformStats(
        organizations=orgs,
        active_organizations=active,
        events=db.scalar(select(func.count()).select_from(Event)) or 0,
        registrations=db.scalar(select(func.count()).select_from(Registration)) or 0,
    )


def list_orgs(db: Session) -> list[AdminOrg]:
    events = select(func.count(Event.id)).where(Event.org_id == Organization.id).scalar_subquery()
    registrations = (
        select(func.count(Registration.id)).join(Event).where(Event.org_id == Organization.id).scalar_subquery()
    )
    # shortcut: no pagination, fine for a demo-sized platform; add page/page_size like /events when it grows.
    rows = db.execute(
        select(Organization, events.label("events"), registrations.label("registrations")).order_by(
            Organization.created_at.desc()
        )
    ).all()
    return [
        AdminOrg(
            id=o.id, name=o.name, email=o.email, phone=o.phone, is_active=o.is_active, created_at=o.created_at,
            events=e, registrations=r,
        )
        for o, e, r in rows
    ]


def list_events(db: Session) -> list[AdminEvent]:
    registrations = select(func.count(Registration.id)).where(Registration.event_id == Event.id).scalar_subquery()
    rows = db.execute(
        select(Event, Organization.name, registrations)
        .join(Organization, Organization.id == Event.org_id)
        .order_by(Event.created_at.desc())
    ).all()
    return [
        AdminEvent(
            id=e.id, name=e.name, slug=e.slug, status=e.status, is_taken_down=e.is_taken_down, starts_at=e.starts_at,
            org_id=e.org_id, org_name=org_name, registrations=r,
        )
        for e, org_name, r in rows
    ]


def set_org_active(db: Session, org_id: uuid.UUID, is_active: bool) -> None:
    org = db.get(Organization, org_id)
    if org is None:
        raise NotFound("Organization not found.")
    org.is_active = is_active
    db.commit()


def set_event_taken_down(db: Session, event_id: uuid.UUID, is_taken_down: bool) -> None:
    event = db.get(Event, event_id)
    if event is None:
        raise NotFound("Event not found.")
    event.is_taken_down = is_taken_down
    db.commit()
