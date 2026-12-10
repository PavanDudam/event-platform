import uuid
from typing import Any

from sqlalchemy import ForeignKey, ForeignKeyConstraint, Index, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UUIDPk


class Registration(UUIDPk, CreatedAt, Base):
    __tablename__ = "registrations"
    __table_args__ = (
        # Default NO ACTION (checked at end of statement), not RESTRICT: blocks deleting a
        # category that has registrations, but lets the event-delete cascade remove both.
        ForeignKeyConstraint(
            ["category_id", "event_id"], ["ticket_categories.id", "ticket_categories.event_id"]
        ),
        UniqueConstraint("event_id", "email"),  # email is lower-cased before insert
        Index("ix_registrations_event_id_created_at", "event_id", "created_at"),
        Index("ix_registrations_event_id_category_id", "event_id", "category_id"),
    )

    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    category_id: Mapped[uuid.UUID]
    reg_code: Mapped[str] = mapped_column(Text, unique=True)
    full_name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    answers: Mapped[dict[str, Any]] = mapped_column(JSONB)
