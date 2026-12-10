from typing import Annotated

from fastapi import APIRouter, File, Form, Request, UploadFile, status

from app.core.deps import CurrentOrg, DbSession
from app.core.rate_limit import limiter
from app.core.security import create_access_token
from app.schemas.auth import AuthResponse, LoginRequest, OrgOut, SignupForm
from app.services import auth_service
from app.services.storage_service import MAX_IMAGE_BYTES

router = APIRouter(prefix="/auth", tags=["auth"])


def _auth_response(org) -> AuthResponse:
    return AuthResponse(access_token=create_access_token(org.id, "org"), org=OrgOut.model_validate(org))


@router.post("/register", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def register(
    request: Request,  # required by the rate limiter
    db: DbSession,
    form: Annotated[SignupForm, Form()],
    logo: Annotated[UploadFile | None, File()] = None,
) -> AuthResponse:
    # Read one byte past the limit: enough to reject oversize files without loading them whole.
    logo_bytes = logo.file.read(MAX_IMAGE_BYTES + 1) if logo and logo.filename else None
    org = auth_service.signup(db, form, logo_bytes)
    return _auth_response(org)


@router.post("/login")
@limiter.limit("10/minute")
def login(request: Request, db: DbSession, body: LoginRequest) -> AuthResponse:
    org = auth_service.authenticate(db, body.email, body.password)
    return _auth_response(org)


@router.get("/me")
def me(org: CurrentOrg) -> OrgOut:
    return OrgOut.model_validate(org)
