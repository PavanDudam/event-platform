"""Confirmation emails and notices to registrants (ARCHITECTURE.md section 15). Runs as a background task after the
registration commits, so it gets plain values, not ORM objects, and never raises."""

import html
import logging
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

BREVO_URL = "https://api.brevo.com/v3/smtp/email"


@dataclass
class ConfirmationEmail:
    to_email: str
    to_name: str
    reg_code: str
    event_name: str
    category_name: str
    starts_at: datetime | None
    timezone: str
    mode: str
    venue: str | None
    online_link: str | None  # only registrants get the meeting link (D38)


def _when(starts_at: datetime | None, tz: str) -> str:
    if starts_at is None:
        return "To be announced"
    return starts_at.astimezone(ZoneInfo(tz)).strftime("%a %d %b %Y, %I:%M %p") + f" ({tz})"


def _render(mail: ConfirmationEmail, link: str) -> tuple[str, str, str]:
    where = (mail.online_link or "The link will be shared by the organizer") if mail.mode == "online" else (mail.venue or "To be announced")
    rows = [
        ("Event", mail.event_name),
        ("When", _when(mail.starts_at, mail.timezone)),
        ("Join link" if mail.mode == "online" else "Venue", where),
        ("Ticket", mail.category_name),
        ("Registration ID", mail.reg_code),
    ]
    subject = f"You're registered: {mail.event_name}"
    text = f"Hi {mail.to_name},\n\nYou're registered.\n\n" + "\n".join(f"{k}: {v}" for k, v in rows) + f"\n\nConfirmation: {link}\n"
    # Every value is user-provided, so escape it.
    cells = "".join(
        f'<tr><td style="padding:4px 12px 4px 0;color:#666">{k}</td><td style="padding:4px 0"><b>{html.escape(v)}</b></td></tr>'
        for k, v in rows
    )
    body = (
        f'<div style="font-family:sans-serif;font-size:15px;color:#111">'
        f"<p>Hi {html.escape(mail.to_name)},</p><p>You're registered.</p>"
        f"<table>{cells}</table>"
        f'<p><a href="{html.escape(link)}">View your confirmation and QR code</a></p></div>'
    )
    return subject, text, body


def _send(to_email: str, to_name: str, subject: str, text: str, body: str) -> None:
    """Raises on failure; callers log without PII."""
    settings = get_settings()
    if settings.email_backend != "brevo":
        logger.info("Email (console backend) to %s:\n%s\n%s", to_email, subject, text)
        return
    res = httpx.post(
        BREVO_URL,
        headers={"api-key": settings.brevo_api_key},
        json={
            "sender": {"email": settings.email_from, "name": settings.email_from_name},
            "to": [{"email": to_email, "name": to_name}],
            "subject": subject,
            "textContent": text,
            "htmlContent": body,
        },
        timeout=10,
    )
    res.raise_for_status()


def send_confirmation(mail: ConfirmationEmail) -> None:
    link = f"{get_settings().public_app_url}/registration/{mail.reg_code}"
    try:
        _send(mail.to_email, mail.to_name, *_render(mail, link))
    except Exception:
        # A failed email never affects the registration (D13). No PII in the log, only the code.
        logger.exception("Confirmation email failed for registration %s", mail.reg_code)


@dataclass
class Recipient:
    email: str
    name: str


@dataclass
class EventNotice:
    """One message to every registrant: a cancellation or changed details."""
    subject: str
    message: str
    rows: list[tuple[str, str]]
    link: str


def _event_link(slug: str) -> str:
    return f"{get_settings().public_app_url}/event/{slug}"


def cancellation_notice(event_name: str, slug: str) -> EventNotice:
    return EventNotice(
        subject=f"Cancelled: {event_name}",
        message=f"The organizer has cancelled {event_name}. Sorry for the inconvenience.",
        rows=[],
        link=_event_link(slug),
    )


def update_notice(
    event_name: str, slug: str, starts_at: datetime | None, tz: str, mode: str, venue: str | None, online_link: str | None
) -> EventNotice:
    where = (online_link or "The link will be shared by the organizer") if mode == "online" else (venue or "To be announced")
    return EventNotice(
        subject=f"Updated: {event_name}",
        message=f"The organizer changed the details of {event_name}. Your registration still stands.",
        rows=[("When", _when(starts_at, tz)), ("Join link" if mode == "online" else "Venue", where)],
        link=_event_link(slug),
    )


def send_notice(notice: EventNotice, recipients: list[Recipient]) -> None:
    """One email per registrant, sent one after another (D57). A failure skips that person only."""
    failed = 0
    cells = "".join(
        f'<tr><td style="padding:4px 12px 4px 0;color:#666">{k}</td><td style="padding:4px 0"><b>{html.escape(v)}</b></td></tr>'
        for k, v in notice.rows
    )
    for r in recipients:
        text = f"Hi {r.name},\n\n{notice.message}\n\n" + "".join(f"{k}: {v}\n" for k, v in notice.rows) + f"\nEvent page: {notice.link}\n"
        body = (
            f'<div style="font-family:sans-serif;font-size:15px;color:#111">'
            f"<p>Hi {html.escape(r.name)},</p><p>{html.escape(notice.message)}</p>"
            f"{f'<table>{cells}</table>' if cells else ''}"
            f'<p><a href="{html.escape(notice.link)}">View the event page</a></p></div>'
        )
        try:
            _send(r.email, r.name, notice.subject, text, body)
        except Exception:
            failed += 1
    if failed:
        # No addresses in the log, only the count and subject.
        logger.error("%d of %d emails failed: %s", failed, len(recipients), notice.subject)
