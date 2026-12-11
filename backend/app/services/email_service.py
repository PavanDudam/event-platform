"""Confirmation and cancellation emails (ARCHITECTURE.md section 15). Runs as a background task after the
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
class CancellationEmail:
    to_email: str
    to_name: str
    event_name: str
    event_slug: str


def send_cancellations(mails: list[CancellationEmail]) -> None:
    """One email per registrant, sent one after another (D57). A failure skips that person only."""
    failed = 0
    for mail in mails:
        link = f"{get_settings().public_app_url}/event/{mail.event_slug}"
        subject = f"Cancelled: {mail.event_name}"
        text = f"Hi {mail.to_name},\n\nThe organizer has cancelled {mail.event_name}. Sorry for the inconvenience.\n\nEvent page: {link}\n"
        body = (
            f'<div style="font-family:sans-serif;font-size:15px;color:#111">'
            f"<p>Hi {html.escape(mail.to_name)},</p>"
            f"<p>The organizer has cancelled <b>{html.escape(mail.event_name)}</b>. Sorry for the inconvenience.</p>"
            f'<p><a href="{html.escape(link)}">View the event page</a></p></div>'
        )
        try:
            _send(mail.to_email, mail.to_name, subject, text, body)
        except Exception:
            failed += 1
    if failed:
        logger.error("Cancellation email failed for %d of %d registrants of %s", failed, len(mails), mails[0].event_slug)
