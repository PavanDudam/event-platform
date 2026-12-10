# Import every model here: Alembic autogenerate only sees tables registered on Base.metadata.
from app.models.admin import Admin
from app.models.event import Event
from app.models.organization import Organization
from app.models.registration import Registration
from app.models.ticket_category import TicketCategory

__all__ = ["Admin", "Event", "Organization", "Registration", "TicketCategory"]
