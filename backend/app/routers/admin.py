import uuid

from fastapi import APIRouter, Request, Response, status

from app.core.deps import CurrentAdmin, DbSession
from app.core.rate_limit import limiter
from app.core.security import create_access_token
from app.schemas.admin import (
    AdminAuthResponse,
    AdminEvent,
    AdminOrg,
    EventTakedownUpdate,
    OrgActiveUpdate,
    PlatformStats,
)
from app.schemas.auth import LoginRequest
from app.services import admin_service

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post("/login")
@limiter.limit("10/minute")
def login(request: Request, db: DbSession, body: LoginRequest) -> AdminAuthResponse:
    admin = admin_service.authenticate(db, body.email, body.password)
    return AdminAuthResponse(access_token=create_access_token(admin.id, "admin"), email=admin.email)


@router.get("/stats")
def stats(db: DbSession, _: CurrentAdmin) -> PlatformStats:
    return admin_service.stats(db)


@router.get("/orgs")
def list_orgs(db: DbSession, _: CurrentAdmin) -> list[AdminOrg]:
    return admin_service.list_orgs(db)


@router.patch("/orgs/{org_id}", status_code=status.HTTP_204_NO_CONTENT)
def set_org_active(db: DbSession, _: CurrentAdmin, org_id: uuid.UUID, body: OrgActiveUpdate) -> Response:
    admin_service.set_org_active(db, org_id, body.is_active)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/events")
def list_events(db: DbSession, _: CurrentAdmin) -> list[AdminEvent]:
    return admin_service.list_events(db)


@router.patch("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def set_event_taken_down(db: DbSession, _: CurrentAdmin, event_id: uuid.UUID, body: EventTakedownUpdate) -> Response:
    admin_service.set_event_taken_down(db, event_id, body.is_taken_down)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
