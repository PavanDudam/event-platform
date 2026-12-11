"""Demo data for reviewers and the demo video (ARCHITECTURE.md section 20).

    cd backend && .venv/bin/python -m scripts.seed

Uses DATABASE_URL like the app, so the same command seeds production (Neon). Everything goes
through the real services, so seed data passes the same validation as data typed in the UI.
Also creates the demo platform admin (admin@example.com) if missing, since there is no admin sign-up.
Safe to re-run: if the demo org or admin already exists, it is left unchanged, except that missing
demo banners and logos (scripts/demo_images) are added. Images go to the configured storage, so for
production set STORAGE_BACKEND=cloudinary and CLOUDINARY_URL in the shell, or the URLs point at local disk.
"""

import os
import random
import sys
from pathlib import Path
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.db.session import SessionLocal
from app.models import Event, Organization, Registration
from app.schemas.auth import SignupForm
from app.schemas.event import EventCreate
from app.schemas.form_schema import FormSchema
from app.schemas.page_config import PageConfig
from app.schemas.registration import RegistrationCreate
from app.schemas.ticket import TicketCreate
from app.services import admin_service, auth_service, event_service, form_service, page_service, registration_service, ticket_service
from app.services.storage_service import save_image
from scripts.progress import Progress

DEMO_EMAIL = "demo@example.com"
# Documented in the README as the reviewer login. Override with SEED_PASSWORD for a private copy.
DEMO_PASSWORD = os.environ.get("SEED_PASSWORD", "demo12345")
ADMIN_EMAIL = "admin@example.com"
ADMIN_PASSWORD = os.environ.get("SEED_ADMIN_PASSWORD", "admin12345")

FIRST = ["Aarav", "Priya", "Rohan", "Ananya", "Vikram", "Sneha", "Karthik", "Divya", "Arjun", "Meera",
         "Rahul", "Kavya", "Aditya", "Isha", "Nikhil", "Pooja", "Siddharth", "Lakshmi", "Varun", "Neha"]
LAST = ["Sharma", "Reddy", "Iyer", "Patel", "Nair", "Gupta", "Rao", "Menon", "Joshi", "Kumar"]
COLLEGES = ["KGRCET", "JNTU Hyderabad", "IIIT Hyderabad", "CBIT", "VNR VJIET", "Osmania University"]

FORM = {
    "fields": [
        {"key": "full_name", "type": "text", "label": "Full Name", "required": True, "locked": True},
        {"key": "email", "type": "email", "label": "Email", "required": True, "locked": True},
        {"key": "phone", "type": "phone", "label": "Phone", "required": True},
        {"key": "college", "type": "text", "label": "College", "required": True, "placeholder": "e.g. KGRCET"},
        {"key": "year", "type": "dropdown", "label": "Year of study", "required": True,
         "options": ["1st year", "2nd year", "3rd year", "4th year"]},
        {"key": "interests", "type": "checkbox", "label": "What are you interested in?",
         "options": ["AI / ML", "Web", "Mobile", "IoT", "Cloud"]},
        {"key": "team_size", "type": "number", "label": "Team size", "validation": {"min": 1, "max": 4}},
    ]
}

PAGE = {
    "theme": {"primary_color": "#4f46e5", "font": "Poppins", "background": "#f8fafc"},
    "hero": {"heading": "TechFest 2027", "subheading": "48 hours of building, learning and shipping with 500+ students."},
    "highlights": ["48-hour hackathon", "₹1,00,000 in prizes", "20+ mentors", "Free meals"],
    "sections": [
        {"id": "about", "type": "about", "heading": "About the event",
         "body": "TechFest is a student-run hackathon where teams of up to four build something real in 48 hours.\n\n"
                 "Beginners are welcome: mentors are around all weekend, and the first evening is workshops only."},
        {"id": "schedule", "type": "schedule", "heading": "Schedule", "items": [
            {"time": "Sat 09:00", "title": "Check-in and breakfast"},
            {"time": "Sat 10:00", "title": "Opening keynote", "description": "Kick-off and problem statements."},
            {"time": "Sat 11:00", "title": "Hacking begins"},
            {"time": "Sat 18:00", "title": "Workshops: APIs, design, pitching"},
            {"time": "Sun 16:00", "title": "Submissions close"},
            {"time": "Sun 17:00", "title": "Demos and prizes"},
        ]},
        {"id": "speakers", "type": "speakers", "heading": "Speakers", "items": [
            {"name": "Dr. Anjali Rao", "role": "Head of AI Research", "bio": "Works on applied machine learning for healthcare."},
            {"name": "Karan Mehta", "role": "Founder, a developer tools startup", "bio": "Built and sold two SaaS products."},
            {"name": "Sara Thomas", "role": "Staff Engineer", "bio": "Scales payment systems to millions of users."},
        ]},
        {"id": "faq", "type": "faq", "heading": "FAQs", "items": [
            {"q": "Who can participate?", "a": "Any college student. Bring your college ID to check-in."},
            {"q": "Do I need a team?", "a": "No. You can register alone and find a team on day one."},
            {"q": "Is it free?", "a": "Yes. Registration, food and swag are all free."},
        ]},
        {"id": "venue", "type": "venue", "heading": "Venue",
         "body": "Main Auditorium, KGRCET Campus, Moinabad, Hyderabad.",
         "map_link": "https://maps.google.com/?q=KGRCET"},
        {"id": "contact", "type": "contact", "heading": "Contact", "email": "techfest@example.com", "phone": "+919876543210"},
    ],
}


IMAGES = Path(__file__).parent / "demo_images"
# event name -> image file prefix in scripts/demo_images
EVENT_IMAGES = {
    "TechFest 2027": "techfest",
    "Monsoon Web Meetup": "meetup",
    "Winter Hack Night": "hacknight",
    "AI Workshop Series": "ai-workshop",
}


def add_images(db, org: Organization) -> int:
    """Upload the demo org logo and event banners/logos where missing. Returns how many were added."""
    added = 0
    if not org.logo_url:
        org.logo_url = save_image((IMAGES / "org-logo.png").read_bytes(), "logo", "org-logos")
        db.commit()
        added += 1
    for event in db.scalars(select(Event).where(Event.org_id == org.id, Event.name.in_(EVENT_IMAGES))):
        prefix = EVENT_IMAGES[event.name]
        for kind, file in (("banner", f"{prefix}-banner.jpg"), ("logo", f"{prefix}-logo.png")):
            if not getattr(event, f"{kind}_url"):
                event_service.set_image(db, event, kind, (IMAGES / file).read_bytes())
                added += 1
    return added


def _create(db, org, tickets: list[tuple[str, str, int]], **fields) -> Event:
    event = event_service.create_event(db, org, EventCreate(**fields))
    for name, description, quantity in tickets:
        ticket_service.create_ticket(db, event, TicketCreate(name=name, description=description, quantity=quantity))
    return event


def _register(db, event: Event, count: int, days_back: int, rng: random.Random, progress: Progress | None = None) -> None:
    """Register through the real transaction, then spread created_at over the past days."""
    people = rng.sample([(f, l) for f in FIRST for l in LAST], count)
    for i, (first, last) in enumerate(people):
        open_ids = [c.id for c in ticket_service.list_tickets(db, event) if c.quantity > c.registered]
        answers = {
            "full_name": f"{first} {last}",
            "email": f"{first}.{last}{i}@example.com".lower(),
            "phone": f"+9198{rng.randrange(10_000_000, 99_999_999)}",
            "college": rng.choice(COLLEGES),
            "year": rng.choice(FORM["fields"][4]["options"]),
            "interests": rng.sample(FORM["fields"][5]["options"], rng.randint(1, 3)),
            "team_size": rng.randint(1, 4),
        }
        registration, *_ = registration_service.register(
            db, event.slug, RegistrationCreate(category_id=rng.choice(open_ids), answers=answers)
        )
        when = datetime.now(UTC) - timedelta(days=rng.uniform(0, days_back))
        db.execute(update(Registration).where(Registration.id == registration.id).values(created_at=when))
        db.commit()
        if progress:
            progress.step(f"{event.name}: registration {i + 1}/{count}")


def main() -> None:
    rng = random.Random(2027)  # same demo data on every database
    db = SessionLocal()
    try:
        # Separate from the demo org, so re-running the seed on an existing database still adds the admin.
        if admin_service.ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD):
            print(f"Created demo admin {ADMIN_EMAIL}.")
        existing = db.scalar(select(Organization).where(Organization.email == DEMO_EMAIL))
        if existing:
            added = add_images(db, existing)
            print(f"Demo org {DEMO_EMAIL} already exists; nothing changed" + (f" except {added} images added." if added else "."))
            return

        # 1 org + 4 events + 40 registrations
        progress = Progress(total=45)
        org = auth_service.signup(db, SignupForm(
            name="KGRCET Tech Club", email=DEMO_EMAIL, phone="+919876543210", password=DEMO_PASSWORD,
            description="Student tech club running hackathons, workshops and meetups.",
        ), None)
        progress.step("Created demo org")

        now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
        start = (now + timedelta(days=45)).replace(hour=3, minute=30)  # 09:00 IST

        # 1. The showcase: published, full page, custom form, one ticket nearly sold out.
        techfest = _create(
            db, org, [("General", "Full hackathon access, meals and swag.", 150),
                      ("Workshop only", "Saturday evening workshops, no hackathon.", 40),
                      ("Early bird", "First 15 registrations get a T-shirt.", 15)],
            name="TechFest 2027", category="Hackathon", mode="offline", venue="Main Auditorium, KGRCET Campus",
            starts_at=start, ends_at=start + timedelta(days=1, hours=9), organizer_name="KGRCET Tech Club",
            contact_email="techfest@example.com", contact_phone="+919876543210",
            description="A 48-hour student hackathon with mentors, workshops and prizes.",
        )
        form_service.replace_form(db, techfest, FormSchema.model_validate(FORM))
        page_service.replace_page(db, techfest, PageConfig.model_validate(PAGE))
        event_service.change_status(db, techfest, "publish")
        progress.step("Published TechFest 2027")
        _register(db, techfest, 28, days_back=14, rng=rng, progress=progress)

        # 2. A past event with registrations (dates moved back after publishing, as if it already ran).
        meetup = _create(
            db, org, [("Free entry", None, 80)],
            name="Monsoon Web Meetup", category="Meetup", mode="online", online_link="https://meet.example.com/monsoon",
            starts_at=start, ends_at=start + timedelta(hours=3), organizer_name="KGRCET Tech Club",
            description="Lightning talks on modern web development.",
        )
        form_service.replace_form(db, meetup, FormSchema.model_validate(FORM))
        event_service.change_status(db, meetup, "publish")
        progress.step("Published Monsoon Web Meetup")
        _register(db, meetup, 12, days_back=40, rng=rng, progress=progress)
        past = now - timedelta(days=20)
        db.execute(update(Event).where(Event.id == meetup.id).values(starts_at=past, ends_at=past + timedelta(hours=3)))
        db.commit()

        # 3. A cancelled event (page stays up with a cancellation notice).
        hack_night = _create(
            db, org, [("General", None, 50)],
            name="Winter Hack Night", category="Hackathon", mode="offline", venue="Lab Block 3",
            starts_at=start + timedelta(days=10), ends_at=start + timedelta(days=10, hours=6),
        )
        event_service.change_status(db, hack_night, "publish")
        event_service.change_status(db, hack_night, "cancel")
        progress.step("Cancelled Winter Hack Night")

        # 4. A draft still being set up.
        _create(db, org, [], name="AI Workshop Series", category="Workshop", mode="online")
        progress.finish("Created draft AI Workshop Series")
        print(f"Added {add_images(db, org)} demo images.")

        print(f"Seeded demo org {DEMO_EMAIL} with 4 events. Public page: /event/{techfest.slug}")
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())
