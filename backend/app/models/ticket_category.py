import uuid

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDPk


class TicketCategory(UUIDPk, Base):
    __tablename__ = "ticket_categories"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        UniqueConstraint("event_id", "name"),
        # Target of the composite FK from registrations (category must belong to the same event).
        UniqueConstraint("id", "event_id"),
        Index("ix_ticket_categories_event_id_sort_order", "event_id", "sort_order"),
    )

    event_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[int] = mapped_column(Integer)
    sort_order: Mapped[int] = mapped_column(Integer, server_default="0")
