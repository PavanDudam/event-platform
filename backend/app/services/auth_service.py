from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, Unauthorized
from app.core.security import DUMMY_PASSWORD_HASH, hash_password, verify_password
from app.models import Organization
from app.schemas.auth import SignupForm
from app.services.storage_service import save_image, validate_image


def _email_taken() -> Conflict:
    msg = "An account with this email already exists."
    return Conflict(msg, code="EMAIL_TAKEN", fields={"email": msg})


def signup(db: Session, form: SignupForm, logo: bytes | None) -> Organization:
    # Validate everything before uploading, so a bad request never leaves an orphaned file.
    if logo:
        validate_image(logo, "logo")
    if db.scalar(select(Organization.id).where(Organization.email == form.email)):
        raise _email_taken()

    org = Organization(
        name=form.name,
        email=form.email,
        phone=form.phone,
        password_hash=hash_password(form.password),
        description=form.description,
        logo_url=save_image(logo, "logo", "org-logos") if logo else None,
    )
    db.add(org)
    try:
        db.commit()
    except IntegrityError:
        # Two signups with the same email at once: the unique index catches the loser.
        db.rollback()
        raise _email_taken() from None
    return org


def authenticate(db: Session, email: str, password: str) -> Organization:
    org = db.scalar(select(Organization).where(Organization.email == email))
    # Always run one bcrypt check so unknown emails aren't faster to reject.
    valid = verify_password(password, org.password_hash if org else DUMMY_PASSWORD_HASH)
    if org is None or not valid:
        raise Unauthorized("Invalid email or password.", code="INVALID_CREDENTIALS")
    if not org.is_active:
        raise Forbidden("This organization has been deactivated.", code="ORG_INACTIVE")
    return org
