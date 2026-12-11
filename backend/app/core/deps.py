import uuid
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, NotFound, Unauthorized
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models import Admin, Event, Organization

DbSession = Annotated[Session, Depends(get_db)]

_bearer = HTTPBearer(auto_error=False)


Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]


def _subject(credentials: HTTPAuthorizationCredentials | None, role: str) -> uuid.UUID:
    """The token's subject id, only if the token is valid and for this role: an org token never opens admin routes."""
    claims = decode_access_token(credentials.credentials) if credentials else None
    if not claims or claims["role"] != role:
        raise Unauthorized("Please log in again.")
    try:
        return uuid.UUID(claims["sub"])
    except ValueError:
        raise Unauthorized("Please log in again.") from None


def get_current_org(db: DbSession, credentials: Credentials) -> Organization:
    org = db.get(Organization, _subject(credentials, "org"))
    if org is None:
        raise Unauthorized("Please log in again.")
    if not org.is_active:
        raise Forbidden("This organization has been deactivated.", code="ORG_INACTIVE")
    return org


CurrentOrg = Annotated[Organization, Depends(get_current_org)]


def get_owned_event(event_id: uuid.UUID, org: CurrentOrg, db: DbSession) -> Event:
    """The only way org routes load an event. Another org's event is a 404, not a 403,
    so event ids can't be probed."""
    event = db.scalar(select(Event).where(Event.id == event_id, Event.org_id == org.id))
    if event is None:
        raise NotFound("Event not found.")
    return event


OwnedEvent = Annotated[Event, Depends(get_owned_event)]


def get_current_admin(db: DbSession, credentials: Credentials) -> Admin:
    admin = db.get(Admin, _subject(credentials, "admin"))
    if admin is None:
        raise Unauthorized("Please log in again.")
    return admin


CurrentAdmin = Annotated[Admin, Depends(get_current_admin)]
