"""The landing page definition stored in events.page_config (ARCHITECTURE.md sections 6 and 13).
All text is plain text (rendered as text, never HTML). Links must be https."""

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, EmailStr, Field, field_validator

from app.core.config import get_settings
from app.schemas.auth import normalize_phone
from app.schemas.common import strip_or_none

FONTS = ("Inter", "Poppins", "Roboto", "Lora", "Merriweather")
MAX_SECTIONS = 20
MAX_ITEMS = 50
_HTTPS_RE = re.compile(r"https://[^\s/$.?#][^\s]*", re.IGNORECASE)


def _https_url(v: str | None) -> str | None:
    if v is None:
        return v
    # Locally stored uploads are served over http in development, so accept our own upload URLs too.
    local_uploads = f"{get_settings().public_api_url}/uploads/"
    if not (_HTTPS_RE.fullmatch(v) or v.startswith(local_uploads)):
        raise ValueError("Enter a full https:// link.")
    return v


def _text(max_length: int, *, required: bool = False):
    """Trimmed plain text; empty becomes "" (or an error when required)."""
    def check(v: object) -> object:
        v = strip_or_none(v)
        if v is None and required:
            raise ValueError("This field is required.")
        return "" if v is None else v
    return Annotated[str, BeforeValidator(check), Field(max_length=max_length)]


# The length limit sits on the str branch only, so an explicit null passes through cleanly.
Url = Annotated[Annotated[str, Field(max_length=500)] | None, BeforeValidator(strip_or_none), AfterValidator(_https_url)]
HexColor = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class Theme(BaseModel):
    primary_color: HexColor = "#4f46e5"
    font: Literal[FONTS] = "Inter"  # type: ignore[valid-type]
    background: HexColor = "#ffffff"


class Hero(BaseModel):
    heading: _text(120) = ""
    subheading: _text(300) = ""


class SectionBase(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,40}$")
    visible: bool = True
    heading: _text(120) = ""


class AboutSection(SectionBase):
    type: Literal["about"]
    body: _text(5000) = ""


class ScheduleItem(BaseModel):
    time: _text(40) = ""
    title: _text(120, required=True)
    description: _text(500) = ""


class ScheduleSection(SectionBase):
    type: Literal["schedule"]
    items: list[ScheduleItem] = Field(default_factory=list, max_length=MAX_ITEMS)


class Speaker(BaseModel):
    name: _text(120, required=True)
    role: _text(120) = ""
    bio: _text(1000) = ""
    image_url: Url = None


class SpeakersSection(SectionBase):
    type: Literal["speakers"]
    items: list[Speaker] = Field(default_factory=list, max_length=MAX_ITEMS)


class Sponsor(BaseModel):
    name: _text(120, required=True)
    logo_url: Url = None
    link: Url = None


class SponsorsSection(SectionBase):
    type: Literal["sponsors"]
    items: list[Sponsor] = Field(default_factory=list, max_length=MAX_ITEMS)


class VenueSection(SectionBase):
    type: Literal["venue"]
    body: _text(2000) = ""
    map_link: Url = None


class FaqItem(BaseModel):
    q: _text(300, required=True)
    a: _text(2000, required=True)


class FaqSection(SectionBase):
    type: Literal["faq"]
    items: list[FaqItem] = Field(default_factory=list, max_length=MAX_ITEMS)


class ContactSection(SectionBase):
    type: Literal["contact"]
    email: Annotated[EmailStr | None, BeforeValidator(strip_or_none)] = None
    phone: Annotated[str | None, BeforeValidator(strip_or_none)] = None

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v else v


Section = Annotated[
    AboutSection | ScheduleSection | SpeakersSection | SponsorsSection | VenueSection | FaqSection | ContactSection,
    Field(discriminator="type"),
]


class PageConfig(BaseModel):
    version: Literal[1] = 1
    template: Literal["classic"] = "classic"
    theme: Theme = Field(default_factory=Theme)
    hero: Hero = Field(default_factory=Hero)
    highlights: list[_text(80, required=True)] = Field(default_factory=list, max_length=10)
    sections: list[Section] = Field(default_factory=list, max_length=MAX_SECTIONS)

    @field_validator("sections")
    @classmethod
    def _unique_ids(cls, v: list) -> list:
        ids = [s.id for s in v]
        if len(set(ids)) != len(ids):
            raise ValueError("Section ids must be unique.")
        return v
