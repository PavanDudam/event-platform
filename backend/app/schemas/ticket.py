import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import strip_or_none


class TicketCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    quantity: int = Field(gt=0, le=1_000_000)
    sort_order: int | None = Field(default=None, ge=0)  # None = append at the end

    @field_validator("name", "description", mode="before")
    @classmethod
    def _strip(cls, v: object) -> object:
        return strip_or_none(v)


class TicketUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    quantity: int | None = Field(default=None, gt=0, le=1_000_000)
    sort_order: int | None = Field(default=None, ge=0)

    @field_validator("name", "description", mode="before")
    @classmethod
    def _strip(cls, v: object) -> object:
        return strip_or_none(v)


class TicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    quantity: int
    sort_order: int
    registered: int = 0
