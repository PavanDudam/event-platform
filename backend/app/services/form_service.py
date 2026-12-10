from typing import Any

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.core.errors import ValidationFailed
from app.models import Event, Registration
from app.schemas.form_schema import FormSchema


def replace_form(db: Session, event: Event, form: FormSchema) -> dict[str, Any]:
    new = form.model_dump(mode="json", exclude_none=True)
    has_registrations = db.scalar(select(exists().where(Registration.event_id == event.id)))
    if has_registrations:
        # Answers are stored under the field key, so an existing key must keep its type.
        old_types = {f["key"]: f["type"] for f in event.form_schema["fields"]}
        changed = [f["label"] for f in new["fields"] if f["key"] in old_types and old_types[f["key"]] != f["type"]]
        if changed:
            raise ValidationFailed(
                "People have already registered, so field types can't change: " + ", ".join(changed) + "."
            )
    event.form_schema = new
    db.commit()
    return new
