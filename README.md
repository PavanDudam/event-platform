         # Eventful: Event Management & Registration Platform

Organizations sign up, create events, build a public landing page and a registration form without code, set ticket categories and capacity, publish, and manage participants. Visitors register for free from a public link, without an account.

| | |
|---|---|
| **Live app** | https://event-platform-cdn.pages.dev |
| **API docs** | https://event-platform-api-1kdz.onrender.com/docs |
| **Demo video** | https://www.loom.com/share/a8c7652f5dbd4775a09d570a5904b93d |
| **Test organization** | `demo@example.com` / `demo12345` |
| **Admin account** | `admin@example.com` / `admin12345` at [/admin/login](https://event-platform-cdn.pages.dev/admin/login) |

> **First load can take ~50 seconds.** The API runs on Render's free tier, which sleeps after 15 minutes idle. If a page shows "Cannot reach the server", wait a moment and retry.

The full design (schema, API, rules, and 66 recorded decisions with reasons) is in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Tech stack and why

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | The public page needs no SEO/SSR, so a SPA ships faster than Next.js |
| UI | Tailwind CSS v4, shadcn/ui | Clean, responsive and accessible with little custom CSS |
| Data fetching | TanStack Query | Caching plus loading and error states on every view |
| Forms | React Hook Form + Zod | Client validation; the public form's Zod schema is generated from the organizer's form config |
| Backend | FastAPI (Python 3.11) | Pydantic validation at every boundary, dependency injection for auth, auto API docs |
| ORM / migrations | SQLAlchemy 2.0 (sync, psycopg 3) + Alembic | Typed models and versioned schema; sync code is simpler to test |
| Database | PostgreSQL 16 | See below |
| Auth | JWT (PyJWT) + bcrypt | Stateless tokens, hashed passwords |
| Email | Brevo HTTP API | Render's free tier blocks SMTP ports, an HTTPS API works anywhere |
| Images | Cloudinary (prod), local disk (dev) | Hosted disks are ephemeral |
| Hosting | Cloudflare Pages (web), Render (API), Neon (DB) | Free tiers |

**Why PostgreSQL (not MongoDB):** the data is relational (organization → events → ticket categories → registrations), and the one hard requirement, never overselling seats, needs transactions and row locks. JSONB covers the flexible parts (page sections, form schema, answers), so there's no need for a document store.

---

## Run it locally

Needs Docker, Python 3.11+ and Node 20+.

```bash
# 1. Database (Postgres 16 on host port 5433)
docker compose up -d

# 2. API
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/alembic upgrade head
.venv/bin/python -m scripts.seed          # demo org with events and 40 registrations, plus the demo admin and demo images
.venv/bin/uvicorn app.main:app --reload --port 8000   # docs at http://localhost:8000/docs

# 3. Web (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev                                # http://localhost:5173
```

Locally, emails are printed to the API console and images are saved to `backend/uploads`. `.env.example` files are in `backend/` and `frontend/`; real secrets live only in the hosts' environment settings.

**Tests:** `cd backend && .venv/bin/pytest -q` (67 tests, against a real Postgres database `events_test` on port 5433). **Frontend checks:** `cd frontend && npm run build && npm run lint`.

---

## Database schema

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ EVENTS : owns
  EVENTS ||--o{ TICKET_CATEGORIES : has
  EVENTS ||--o{ REGISTRATIONS : receives
  TICKET_CATEGORIES ||--o{ REGISTRATIONS : "chosen in"

  ORGANIZATIONS {
    uuid id PK
    text name
    text email UK
    text phone
    text password_hash
    text logo_url
    text description
    bool is_active
  }
  EVENTS {
    uuid id PK
    uuid org_id FK
    text name
    text slug UK
    text category
    timestamptz starts_at
    timestamptz ends_at
    text timezone
    text mode "online|offline"
    text venue
    text online_link
    text status "draft|published|unpublished|cancelled"
    bool registrations_closed
    int max_registrations
    timestamptz reg_start_at
    timestamptz reg_end_at
    jsonb form_schema
    jsonb page_config
  }
  TICKET_CATEGORIES {
    uuid id PK
    uuid event_id FK
    text name
    int quantity
    int sort_order
  }
  REGISTRATIONS {
    uuid id PK
    uuid event_id FK
    uuid category_id FK
    text reg_code UK
    text full_name
    text email
    text phone
    jsonb answers
    timestamptz created_at
  }
```

(Abridged; organizer/contact fields, images and timestamps are in [ARCHITECTURE.md section 6](ARCHITECTURE.md#6-data-model).)

Key points:
- **The form and the page are JSONB on the event.** `form_schema` is a list of fields (type, label, required, options, min/max rules); `page_config` holds the theme and an ordered list of sections. Both are validated by Pydantic on every write.
- **Answers are JSONB; name, email and phone are also real columns,** so search, the one-registration-per-email rule and emails don't need to dig into JSON.
- **The database guards the important rules too:** `UNIQUE(event_id, email)`, unique slug and registration code, CHECKs on status, mode, dates and quantities, and a composite foreign key that makes a registration's ticket category belong to the same event.
- UUID keys, UTC timestamps, plus an event timezone (default `Asia/Kolkata`) for display.

---

## How overselling is prevented

Registration is one transaction ([`registration_service.register`](backend/app/services/registration_service.py)):

1. Validate the answers against the event's form (outside the transaction).
2. `SELECT … FROM events WHERE id = … FOR UPDATE`: lock the event row. Concurrent registrations for the same event wait here.
3. Under the lock, re-check that registration is open and count seats per category and for the whole event.
4. Insert the registration and commit, which releases the lock. The next request counts again and sees the seat is gone (409 "sold out").

The lock is on the event, not the category, because the event-wide limit spans categories. Ticket edits, capacity changes and publishing take the same lock. `UNIQUE(event_id, email)` is the backstop against double submits. Tests fire parallel registrations at the last seat and check exactly one succeeds ([`tests/test_registration.py`](backend/tests/test_registration.py)).

---

## Features

### Completed (all 9 core modules)

1. **Organization auth:** sign-up with name, email, phone, password, logo and description; login and logout. Every org route loads events only through an ownership check, so another org's event is a 404 (tested on every route in `test_isolation.py`).
2. **Organization dashboard:** Total, Live, Not live yet and Ended counts (they add up to the total), total registrations, Upcoming and Past lists, recent registrations, a "Create event" action, and a warning for drafts that start within a week.
3. **Event creation:** a 4-step wizard (details, media, tickets, review) with all basic details, organizer and contact info, banner and logo.
4. **Landing page builder:** all 7 sections (About, Schedule, Speakers, Sponsors, Venue, FAQs, Contact), hero heading and highlights, image uploads, add/remove/reorder (up/down), colours, font and background, live preview and a full-page preview.
5. **Registration form builder:** all 9 field types, required/optional, options for dropdown/radio/checkbox, email and phone format checks, plus min/max length and number range. The form renders and validates on the public page, and the server validates again.
6. **Tickets and capacity:** multiple categories with quantities, an event-wide limit, a registration window, remaining seats shown publicly, and registration closes automatically when seats run out or the window ends.
7. **Publishing:** readable unique URLs (`/event/techfest-2027`), publish with a pre-check checklist, unpublish, close/reopen registrations, cancel, delete.
8. **Participant registration:** all answers saved, unique registration ID, confirmation page, confirmation email.
9. **Event management:** per-event stats, participant list with full details, search by name/email/phone, filter by category and date, CSV export, and every event action.
11. **UI/UX:** responsive down to 375 px, loading, empty and error states on every view, validation on client and server, field-level server errors shown inline.

### Bonus
- **Admin panel (module 10):** separate login at `/admin/login`; platform totals, every organization (activate/deactivate) and every event (take down/restore). A deactivated org can't log in or use the API; a taken-down event's public page and registration return 404.
- Downloadable ticket with a QR code (save as PDF from the confirmation page).
- Registrations-over-time chart on each event's Overview.
- Custom validation rules (min/max length, number range).
- Automated tests: 67 backend tests, including the concurrency races, tenant isolation and admin access.
- Cancellation and "details changed" emails to registrants.

### Skipped
- Drag-and-drop reordering (up/down buttons instead), a second page template, file-upload fields, multiple event images and a promo video link.
- Scheduled publishing (the dashboard warns about drafts starting soon instead).

### Known issues and limits
- **No seat holds:** a visitor can fill in the form and still find the ticket sold out on submit. The answers are kept, and the page shows the updated seat counts.
- **Emails are fire-and-forget:** no retries; Brevo's free plan allows about 300 a day, and without a verified domain mail may land in spam. Cancellation and update emails go out one at a time.
- **The rate limiter is in memory,** so it only works with a single API instance.
- **The login token is stored in the browser** (no refresh tokens or server-side logout).
- **"Ended" is display-only:** an event's stored status stays `published` after it ends.
- **Deactivating an organization blocks its logins, but its published events stay public** until the admin takes them down.
- **Admin lists aren't paginated** (fine at demo size).
- **Free-tier cold start** of about 50 seconds on the first request.

---

## Assumptions

- Visitors register as guests; there are no participant accounts.
- One registration per email per event.
- All registrations count toward capacity (no per-registration cancellation, no waitlist).
- Event times are stored in UTC with an event timezone, defaulting to India (IST).
- Registration window left empty means open from publish until the event ends.
- An event can span several days (start and end are full date-times).
- The online join link is only sent to registrants by email, never shown on the public page.
- Page and form text is plain text (no HTML or rich text), rendered safely.
- Drafts can't be cancelled (delete them instead), and cancelling is final.
- Authentication uses a Bearer JWT in the `Authorization` header.

---

## Project structure

```
backend/   FastAPI app: routers (thin) → services (business rules) → SQLAlchemy models
           alembic/ migrations, tests/ pytest suite, scripts/seed.py demo data
frontend/  React app: features/ by screen, components/event-page/ shared public page renderer
ARCHITECTURE.md   design and decision log
```
