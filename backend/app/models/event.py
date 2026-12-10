import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UUIDPk

EVENT_STATUSES = ("draft", "published", "unpublished", "cancelled")
EVENT_MODES = ("online", "offline")


class Event(UUIDPk, CreatedAt, Base):
    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint(f"status IN {EVENT_STATUSES}", name="status_valid"),
        CheckConstraint(f"mode IN {EVENT_MODES}", name="mode_valid"),
        CheckConstraint("ends_at > starts_at", name="ends_after_starts"),
        CheckConstraint("reg_end_at > reg_start_at", name="reg_window_valid"),
        CheckConstraint(
            "max_registrations IS NULL OR max_registrations > 0", name="max_registrations_positive"
        ),
        Index("ix_events_org_id_status", "org_id", "status"),
        Index("ix_events_org_id_starts_at", "org_id", "starts_at"),
    )

    # Orgs are deactivated, never deleted, so the default NO ACTION is right.
    org_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id"))

    name: Mapped[str] = mapped_column(Text)
    slug: Mapped[str] = mapped_column(Text, unique=True)
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[str | None] = mapped_column(Text)

    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    timezone: Mapped[str] = mapped_column(Text, server_default="Asia/Kolkata")

    mode: Mapped[str] = mapped_column(Text, server_default="offline")
    venue: Mapped[str | None] = mapped_column(Text)
    online_link: Mapped[str | None] = mapped_column(Text)

    organizer_name: Mapped[str | None] = mapped_column(Text)
    contact_email: Mapped[str | None] = mapped_column(Text)
    contact_phone: Mapped[str | None] = mapped_column(Text)

    banner_url: Mapped[str | None] = mapped_column(Text)
    logo_url: Mapped[str | None] = mapped_column(Text)

    status: Mapped[str] = mapped_column(Text, server_default="draft")
    registrations_closed: Mapped[bool] = mapped_column(Boolean, server_default=false())
    is_taken_down: Mapped[bool] = mapped_column(Boolean, server_default=false())
    max_registrations: Mapped[int | None] = mapped_column(Integer)
    reg_start_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reg_end_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    form_schema: Mapped[dict[str, Any]] = mapped_column(JSONB)
    page_config: Mapped[dict[str, Any]] = mapped_column(JSONB)

    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
