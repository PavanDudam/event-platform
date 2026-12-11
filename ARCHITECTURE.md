# Event Management & Registration Platform: Architecture

Status: **LOCKED**. Change only with a written reason in the Decision Log (section 22).
Deadline: Fri 11 Dec 2026, 11:59 PM IST. Individual take-home for Addon Shareware Pvt Ltd.

---

## 1. Goals and non-goals

### Goals
1. Organizations sign up, create events, build a public landing page without code, define a dynamic registration form, set ticket categories and capacity, publish, and manage participants.
2. Visitors register for free, with **no account**, from a public URL.
3. **Never oversell seats**, even under concurrent submits.
4. Strict tenant isolation: an org can only see and change its own data, enforced on the server.
5. A small, working, well-structured system that I can explain and modify live in the interview.

### Non-goals (explicitly out of scope)
- Payments, refunds, waitlists, seat holds during form filling.
- Participant accounts or login.
- Redis, queues, microservices, GraphQL, websockets.
- Multi-language UI, custom domains, email marketing.

### Priority tiers
| Tier | Scope |
|---|---|
| **P0 (Core)** | Modules 1 to 9, plus UI/UX (module 11) across all screens |
| **P1 (cheap bonus)** | QR on confirmation page, two tests: concurrency (`test_capacity`) and isolation (`test_isolation`) |
| **P2 (only if time is left)** | Registrations-over-time chart, rest of the pytest suite, admin panel, second template, drag-and-drop, file-upload field |

**Explicitly cut for this deadline:** structured logging with request ids, security-headers middleware, Dockerized API (Compose runs Postgres only).

---

## 2. Actors and roles

| Actor | Auth | Capabilities |
|---|---|---|
| **Visitor / Participant** | None (guest) | View published event page, submit registration, view confirmation |
| **Organization (organizer)** | Email + password, JWT | CRUD own events, page, form, tickets; view/search/export own participants |
| **Platform Admin** (P2) | Separate `admins` table and login | View all orgs/events, deactivate orgs, take down events |

Assumption (goes in README): participants register as guests. Uniqueness is enforced by one registration per email per event.

---

## 3. Tech stack and rationale

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19 + TypeScript + Vite | Known stack. Public page needs no SSR/SEO, so a SPA is faster to ship than Next.js |
| UI | Tailwind CSS + shadcn/ui | Professional, responsive with minimal effort |
| Server state | TanStack Query | Caching, loading and error states for free |
| Forms | React Hook Form + Zod | Client validation. Zod schema is generated from the dynamic form config |
| Backend | FastAPI (Python 3.11+) | Pydantic validation, DI for auth, auto API docs at `/docs` |
| ORM / migrations | SQLAlchemy 2.0 (**sync**, psycopg3) + Alembic | Typed models, versioned schema. Sync `def` routes run in FastAPI's threadpool: concurrent enough, simpler to debug and test than async |
| Database | PostgreSQL 16 | Relational data, transactions, row locks, JSONB, indexes |
| Auth | JWT (HS256, PyJWT) + bcrypt (used directly) | Standard, stateless. `passlib` is unmaintained and breaks with current `bcrypt`, so the `bcrypt` package is called directly |
| Email | Brevo transactional **HTTP API** (via `httpx`) behind an interface | Render's free tier blocks outbound SMTP ports (25/465/587), so SMTP (Gmail or Brevo) can't send from the deployed API; an HTTPS API can. Brevo's free plan (~300/day) delivers to any recipient with only a verified sender address. Resend's sandbox only sends to the account owner without a verified domain |
| File storage | Cloudinary behind an interface (local-disk impl for dev) | Deployed hosts have ephemeral disks |
| Tests | pytest + FastAPI TestClient + a real Postgres | Concurrency test needs real locking |
| Local dev | Docker Compose (Postgres only, host port **5433**) | One-command DB setup; API and web run natively. 5433 avoids clashing with a locally installed Postgres on 5432 |
| Deploy | Cloudflare Pages (web), Render/Railway (API), Neon/Supabase (Postgres) | Free tiers. Pages chosen over Vercel because I already know it; for a static SPA they are equivalent |

**Why Postgres and not Mongo:** the domain is relational (org → event → tickets → registrations), capacity needs transactions and row locks, and JSONB covers the flexible parts (page sections, form schema, answers).

**Why no Redis:** the only concurrency hazard (last seat) is solved correctly by a Postgres transaction with a row lock. Redis would add a service and a second source of truth.

---

## 4. System architecture

```mermaid
flowchart LR
  subgraph Clients
    V[Visitor browser]
    O[Organizer browser]
  end
  subgraph Cloudflare Pages
    FE[React SPA]
  end
  subgraph Render
    API[FastAPI app]
    BG[Background tasks: email]
  end
  DB[(PostgreSQL)]
  CL[(Cloudinary: images)]
  EM[Brevo HTTP API: email]

  V --> FE
  O --> FE
  FE -->|REST JSON /api/v1| API
  API --> DB
  API --> CL
  API --> BG --> EM
```

### Layered backend

```
HTTP request
   │
   ▼
Router (thin: parse, auth dependency, call service, shape response)
   │
   ▼
Service (business rules: capacity, slug, publish checks, validation)
   │
   ▼
SQLAlchemy session (no separate repository layer; every org query filters by org_id)
   │
   ▼
PostgreSQL
```

Rules:
- Routers never contain business logic.
- Services never import FastAPI types (`HTTPException` is raised via domain exceptions mapped by one exception handler).
- All org-scoped data access goes through helpers that **require** `org_id`, so forgetting the filter is hard.

### Request trust boundaries
- **Public routes** (`/public/*`): no auth, rate limited, return only published or cancelled (never draft, unpublished or taken-down) events, and only non-sensitive data.
- **Org routes**: require valid JWT, active org, and ownership of the target resource.
- **Admin routes** (P2): require a JWT with `role=admin`.

---

## 5. Repository layout (monorepo)

```
event-platform/
├── README.md
├── ARCHITECTURE.md
├── docker-compose.yml            # postgres only
├── .gitignore                    # .env, node_modules, __pycache__, uploads/
├── backend/
│   ├── .env.example
│   ├── requirements.txt          # pinned; simplest for Render
│   ├── alembic.ini
│   ├── alembic/versions/
│   ├── scripts/
│   │   └── seed.py               # demo org, event, tickets, page, form (section 20)
│   ├── app/
│   │   ├── main.py               # app factory, CORS, routers, exception handlers
│   │   ├── core/
│   │   │   ├── config.py         # pydantic-settings, env vars
│   │   │   ├── security.py       # hash/verify, JWT create/decode
│   │   │   ├── deps.py           # get_db, get_current_org, get_owned_event, get_current_admin
│   │   │   ├── errors.py         # domain exceptions + handlers
│   │   │   └── rate_limit.py
│   │   ├── db/
│   │   │   ├── base.py           # declarative Base, constraint naming convention, id/created_at mixins
│   │   │   └── session.py
│   │   ├── models/               # organization, event, ticket_category, registration, admin.
│   │   │                         # __init__.py imports EVERY model (Alembic autogenerate needs it)
│   │   ├── schemas/              # pydantic: request/response, page_config, form_schema, public (visitor payload); common.py (Page[T], strip_or_none)
│   │   ├── routers/
│   │   │   ├── auth.py, dashboard.py, events.py (incl. banner/logo upload), tickets.py,
│   │   │   ├── form.py, page.py (incl. page images), participants.py,
│   │   │   ├── public.py, admin.py
│   │   ├── services/
│   │   │   ├── event_service.py       # create/update/publish rules, state machine
│   │   │   ├── ticket_service.py      # ticket category CRUD (locks the event row for count-based rules)
│   │   │   ├── auth_service.py        # signup (incl. logo), login
│   │   │   ├── slug_service.py
│   │   │   ├── registration_state.py  # THE "is registration open?" function (section 7)
│   │   │   ├── registration_service.py# THE transaction (sections 10, 11)
│   │   │   ├── form_validation.py     # dynamic validator from form schema
│   │   │   ├── form_service.py        # form replace (type frozen once registrations exist)
│   │   │   ├── page_service.py        # page replace, page images, public_view() payload
│   │   │   ├── stats_service.py       # event stats, org dashboard
│   │   │   ├── participant_service.py # list, search, detail, CSV export
│   │   │   ├── email_service.py       # interface + Brevo API/console impls
│   │   │   └── storage_service.py     # interface + Cloudinary/local impl
│   │   └── templates/email/confirmation.html
│   └── tests/
│       ├── conftest.py
│       ├── test_isolation.py, test_capacity.py, test_registration_rules.py,
│       ├── test_form_validation.py, test_duplicates.py, test_publish_checks.py
└── frontend/
    ├── .env.example
    └── src/
        ├── main.tsx, App.tsx, routes.tsx
        ├── api/                  # axios client, typed endpoint functions (auth.ts, events.ts incl. tickets)
        ├── auth/                 # AuthContext, routeGuards (ProtectedRoute, GuestRoute)
        ├── components/ui/        # shadcn primitives
        ├── components/common/    # Spinner, EmptyState, ErrorBanner, ConfirmDialog
        ├── components/event-page/# EventPageRenderer, section renderers, registration panel.
        │                         # Shared by page-builder (preview) and public-event, so it lives in neither
        ├── features/
        │   ├── auth/             # LoginPage, SignupPage
        │   ├── dashboard/
        │   ├── events/           # list, wizard, event shell with tabs
        │   ├── page-builder/     # section editors, theme panel (renderers come from components/event-page)
        │   ├── form-builder/
        │   ├── tickets/
        │   ├── participants/
        │   └── public-event/     # PublicEventPage, RegistrationForm, Confirmation
        ├── lib/                  # zod schema builder (formSchema.ts), datetime, validation
        └── types/
```

---

## 6. Data model

### ER diagram

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ EVENTS : owns
  EVENTS ||--o{ TICKET_CATEGORIES : has
  EVENTS ||--o{ REGISTRATIONS : receives
  TICKET_CATEGORIES ||--o{ REGISTRATIONS : "chosen in"
  ADMINS

  ORGANIZATIONS {
    uuid id PK
    text name
    text email UK
    text phone
    text password_hash
    text logo_url
    text description
    bool is_active
    timestamptz created_at
  }
  EVENTS {
    uuid id PK
    uuid org_id FK
    text name
    text slug UK
    text description
    text category
    timestamptz starts_at
    timestamptz ends_at
    text timezone
    text mode "online|offline"
    text venue
    text online_link
    text organizer_name
    text contact_email
    text contact_phone
    text banner_url
    text logo_url
    text status "draft|published|unpublished|cancelled"
    bool registrations_closed
    bool is_taken_down "admin takedown, default false"
    int max_registrations "nullable"
    timestamptz reg_start_at
    timestamptz reg_end_at
    jsonb form_schema
    jsonb page_config
    timestamptz published_at
    timestamptz created_at
    timestamptz updated_at
  }
  TICKET_CATEGORIES {
    uuid id PK
    uuid event_id FK
    text name
    text description
    int quantity
    int sort_order
  }
  REGISTRATIONS {
    uuid id PK
    uuid event_id FK
    uuid category_id FK "composite FK (category_id, event_id)"
    text reg_code UK
    text full_name
    text email
    text phone
    jsonb answers
    timestamptz created_at
  }
  ADMINS {
    uuid id PK
    text email UK
    text password_hash
  }
```

### Constraints and indexes (the important ones)

| Table | Constraint / index | Purpose |
|---|---|---|
| organizations | `UNIQUE(email)` (store lower-cased) | One account per email |
| events | `UNIQUE(slug)` | Public URL identity |
| events | index `(org_id, status)`, `(org_id, starts_at)` | Dashboard and list queries |
| events | `CHECK (status IN ('draft','published','unpublished','cancelled'))` | Text + CHECK, not a Postgres `ENUM`: adding a value later is a one-line migration |
| events | `CHECK (mode IN ('online','offline'))` | Same approach |
| events | `CHECK (ends_at > starts_at)` | Event cannot end before it starts (NULLs pass while drafting) |
| events | `CHECK (reg_end_at > reg_start_at)` | Sane window |
| events | `CHECK (max_registrations IS NULL OR max_registrations > 0)` | Sane cap |
| events | FK `org_id` (default `NO ACTION`) | Orgs are deactivated, never deleted |
| ticket_categories | `CHECK (quantity > 0)`, index `(event_id, sort_order)` | |
| ticket_categories | `UNIQUE(event_id, name)` | No two "VIP" categories in one event |
| ticket_categories | `UNIQUE(id, event_id)` | Target for the composite FK below |
| ticket_categories | FK `event_id ON DELETE CASCADE` | Deleting an event removes its categories |
| registrations | `UNIQUE(event_id, email)` (email is lower-cased before insert) | One registration per email per event, even on double click. A plain index is enough because the service normalizes email; no functional index needed |
| registrations | `UNIQUE(reg_code)` | Registration ID |
| registrations | index `(event_id, created_at)`, `(event_id, category_id)` | Lists, filters, counts |
| registrations | FK `event_id ON DELETE CASCADE` | Deleting an event removes its registrations |
| registrations | composite FK `(category_id, event_id) → ticket_categories(id, event_id)`, default `NO ACTION` | **The database guarantees a registration's category belongs to the same event.** `NO ACTION` (checked at end of statement) still blocks deleting a category that has registrations, but lets the event-delete cascade remove both. `RESTRICT` is checked immediately and could fail the cascade depending on delete order |

Mode-specific fields (`venue` for offline, `online_link` for online) are required by the service at publish time, not by a CHECK, so drafts can be saved half-filled.

ORM note: relationships use `passive_deletes=True` so SQLAlchemy lets Postgres run the cascades instead of loading and deleting children itself.

Notes:
- UUID primary keys, so internal IDs are not guessable or enumerable.
- `full_name`, `email`, `phone` are **promoted columns** extracted from answers. They power search, the unique rule, and emails. Everything else lives in `answers` JSONB.
- Optional later: `pg_trgm` GIN index on `full_name`/`email` if search needs speed. Not needed at this scale.
- Timestamps are stored in UTC (`timestamptz`). The event's `timezone` (default `Asia/Kolkata`) is used for display and for interpreting the registration window.
- **Event time is `starts_at` / `ends_at`, not date + start time + end time.** The UI still shows a date picker plus start/end time pickers (as the brief asks) and combines them with the event's `timezone` before sending. This supports multi-day events (e.g. a 48-hour hackathon), allows the `ends_at > starts_at` CHECK, and makes upcoming/past a single comparison.
- **Registrations have no `status` column.** Nothing in the brief cancels an individual registration, and a status column would force the unique email index to become partial (`WHERE status = 'confirmed'`). Every row counts toward capacity.

### JSON column shapes

**`events.form_schema`** (ordered list; validated by Pydantic on write)
```json
{
  "version": 1,
  "fields": [
    {"key": "full_name", "type": "text",   "label": "Full Name", "required": true,  "locked": true, "placeholder": "", "validation": {"min_length": 2, "max_length": 100}},
    {"key": "email",     "type": "email",  "label": "Email",     "required": true,  "locked": true},
    {"key": "phone",     "type": "phone",  "label": "Phone",     "required": false},
    {"key": "year",      "type": "dropdown","label": "Year",     "required": true,  "options": ["1st","2nd","3rd","4th"]},
    {"key": "interests", "type": "checkbox","label": "Interests","required": false, "options": ["AI","Web","IoT"]}
  ]
}
```
Rules:
- Field types: `text, textarea, email, phone, number, dropdown, radio, checkbox, date` (P2: `file`).
- `key`: slug-like, unique within the form, **immutable once created** (answers are stored under it).
- `full_name` and `email` are **locked**: always present, always required, cannot be removed. They back the promoted columns.
- `options` required (min 1, unique, non-empty strings) for dropdown/radio/checkbox.
- Optional `validation`: `min_length`, `max_length`, `min`, `max` (bonus-level custom rules).
- Max 30 fields per form.
- New events start with a default form (full name, email, phone).

**`events.page_config`**
```json
{
  "version": 1,
  "template": "classic",
  "theme": {"primary_color": "#4f46e5", "font": "Inter", "background": "#ffffff"},
  "hero": {"heading": "TechFest 2027", "subheading": "48 hours of building"},
  "highlights": ["500+ students", "20 mentors"],
  "sections": [
    {"id": "s1", "type": "about",    "visible": true, "heading": "About the Event", "body": "text"},
    {"id": "s2", "type": "schedule", "visible": true, "heading": "Schedule", "items": [{"time": "09:00", "title": "Inauguration", "description": ""}]},
    {"id": "s3", "type": "speakers", "visible": true, "heading": "Speakers", "items": [{"name": "", "role": "", "bio": "", "image_url": ""}]},
    {"id": "s4", "type": "sponsors", "visible": true, "heading": "Sponsors", "items": [{"name": "", "logo_url": "", "link": ""}]},
    {"id": "s5", "type": "venue",    "visible": true, "heading": "Venue", "body": "", "map_link": ""},
    {"id": "s6", "type": "faq",      "visible": true, "heading": "FAQs", "items": [{"q": "", "a": ""}]},
    {"id": "s7", "type": "contact",  "visible": true, "heading": "Contact", "email": "", "phone": ""}
  ]
}
```
Rules:
- Section order = array order. Reordering sends the whole array.
- Section `type` is a **discriminated union** in Pydantic; each type has its own schema.
- Limits: max 20 sections, max 50 items per section, text length caps.
- `font` from an allowlist (e.g. Inter, Poppins, Roboto, Lora). `primary_color` and `background` must be valid hex.
- All text is **plain text**. The frontend renders it as text (never `dangerouslySetInnerHTML`), which eliminates stored XSS. URLs must be `https://`.
- Registration form and ticket picker are **not** sections. They are rendered by the page template automatically.

**`registrations.answers`**
```json
{"year": "3rd", "interests": ["AI", "Web"], "college": "KGRCET"}
```
Keyed by field `key`. Includes promoted fields too (simple, and CSV export reads from one place).

---

## 7. Event lifecycle

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> published: publish (checks pass)
  published --> unpublished: unpublish
  unpublished --> published: publish
  published --> cancelled: cancel
  unpublished --> cancelled: cancel
  draft --> [*]: delete
  published --> [*]: delete
  unpublished --> [*]: delete
  cancelled --> [*]: delete
```

- `registrations_closed` is a separate manual flag (close/reopen) that works while the event is published.
- **Publish pre-checks:** name, `starts_at` and `ends_at` set, `starts_at` not in the past, `venue` set if offline or `online_link` set if online, at least one ticket category, valid registration window (`reg_end_at <= ends_at`), form present, page config present.
- **Cancel:** sets status `cancelled`. The public GET still returns the event (with `registration_state = cancelled`), so the page shows "This event has been cancelled" instead of a 404. Registration is rejected. Data is retained. Every registrant gets a cancellation email (background task, D57).
- **Editing a published event** must keep passing the publish pre-checks: a PATCH that causes a new problem (clears the venue or join link, moves the start into the past, closes registration after the end) is a 422 `PUBLISH_CHECKS_FAILED` and nothing is saved (D56). A published event can't delete its last ticket category (409 `LAST_TICKET`). On any event, total capacity (`max_registrations`) can't drop below the current registration count; the check holds the event-row lock (D61). Changing the time, timezone, mode, venue or join link emails every registrant the new details (D62).
- **After `ends_at`:** the status stays `published` (the UI shows an "Ended" badge); close, reopen and cancel are 409 `EVENT_ENDED` (publish already fails its checks) (D59).
- **Takedown (admin, P2):** sets `is_taken_down = true`, orthogonal to `status`. A taken-down event is a 404 on public routes regardless of status. The column ships in the first migration so building the admin panel later needs no schema change.
- **Delete:** hard delete, cascades to categories and registrations. UI requires a typed-name confirmation.

### "Is registration open?" (single function, used by both public GET and POST)

```
open = event.status == 'published'
   AND NOT event.is_taken_down
   AND NOT event.registrations_closed
   AND reg_start_at <= now() < reg_end_at
   AND event_remaining > 0
   AND category_remaining > 0   (per category)
```
Where:
```
event_cap        = max_registrations ?? SUM(category.quantity)
event_remaining  = event_cap - registration_count(event)
category_remaining = category.quantity - registration_count(category)
effective_remaining(category) = min(category_remaining, event_remaining)
```
The public page shows `effective_remaining` per category and a reason code when closed (`not_started`, `ended`, `closed_by_organizer`, `sold_out`, `cancelled`).

---

## 8. Slug generation

1. Normalize the name: lowercase, strip accents, replace non-alphanumerics with `-`, collapse repeats, trim, max 60 chars. Fallback to `event` if empty.
2. If the slug exists, append `-2`, `-3`, ... (or a short random suffix after 5 tries).
3. The `UNIQUE(slug)` constraint is the real guard: on `IntegrityError`, regenerate and retry (handles races).
4. **The slug is generated once at creation and does not change when the name is edited**, so published links never break. (Optional: allow manual slug edit while in draft.)
5. Reserved slugs are rejected (`admin`, `api`, `new`, `login`).

---

## 9. Security design

| Concern | Decision |
|---|---|
| Passwords | bcrypt, min length 8, max 72 bytes (bcrypt's limit), never logged or returned. Login always runs one bcrypt check, even for unknown emails, so timing doesn't reveal which emails exist |
| Tokens | JWT HS256, 24h expiry, claims `sub`, `role`, `exp`. Sent as `Authorization: Bearer`. Stored in memory + localStorage (trade-off documented: simpler cross-domain deploy, mitigated by no HTML rendering of user text) |
| AuthZ | `get_current_org` dependency loads the org, rejects if inactive. Every org query includes `org_id`. Foreign resources return **404** (not 403), so IDs can't be probed |
| Tenant isolation | FastAPI dependency `get_owned_event` in `core/deps.py` (takes `event_id` from the path, the current org and the DB session; loads `WHERE id = :event_id AND org_id = :org_id`; raises NotFound otherwise) is the only way routers load an event. Routers declare `event: Event = Depends(get_owned_event)`, so isolation is visible in every route signature. Tickets/registrations are reached through the event |
| Input validation | Pydantic on every request body. Dynamic form answers validated server-side against the stored schema. Client never decides validity |
| XSS | User text rendered as text. URLs restricted to https. No raw HTML anywhere |
| SQL injection | SQLAlchemy parameterized queries only. Search uses bound `ILIKE` params with `%` and `_` escaped |
| CSV injection | On export, prefix cells starting with `= + - @` with `'` |
| File uploads | Allow jpeg/png/webp, max 2 MB, content-type and magic-byte check, random filenames, uploaded to Cloudinary |
| Rate limiting | Login: 10/min/IP. Public register: 10/min/IP. In-memory limiter (slowapi) is enough for one instance. **Behind Render's proxy**, run uvicorn with `--proxy-headers --forwarded-allow-ips='*'` so the client IP comes from `X-Forwarded-For`; otherwise every request shares the proxy's IP and one limit locks out all users |
| CORS | Allow only the configured frontend origin(s): `http://localhost:5173` locally, `https://<project>.pages.dev` in production. Pages preview deployments (`<hash>.<project>.pages.dev`) are intentionally not allowed; demo from the production URL |
| Secrets | Only in `.env` (git-ignored). `.env.example` has placeholders. A startup check fails if `JWT_SECRET` is default/short in production |
| Enumeration | Login returns a generic "Invalid credentials". Signup does reveal duplicate email (accepted for UX) |
| Confirmation page | Reached by `reg_code` (random 10 chars from base32, ~50 bits). Returns only name, event (name, time, venue), category, code. No email, answers or online link (D47) |
| Headers | Cut for this deadline. Cloudflare Pages serves the SPA; add `X-Content-Type-Options`/`Referrer-Policy` middleware later if time allows |

---

## 10. API design

Base path `/api/v1`. JSON everywhere except multipart uploads and CSV.

### Conventions
- Errors always use one shape:
  ```json
  {"error": {"code": "SOLD_OUT", "message": "This ticket category just sold out.", "fields": {"email": "Already registered"}}}
  ```
- Status codes: `200/201` ok, `204` no content, `401` unauthenticated, `403` inactive org, `404` not found or not yours, `409` business conflict (sold out, duplicate, closed), `422` validation, `429` rate limit.
- Lists are paginated: `?page=1&page_size=20`, response `{items, total, page, page_size}`.
- Update payloads use `PATCH` with partial bodies. `PUT` is used only where the whole document is replaced (`form`, `page`).

### Auth
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | multipart: name, email, phone, password, description, logo |
| POST | `/auth/login` | returns `{access_token, org}` |
| GET | `/auth/me` | current org |
| (client) | logout | token discarded client-side |

### Dashboard
| GET | `/dashboard/summary` | live / not-live / ended counts, next 5 upcoming and last 5 past events, drafts starting within 7 days, recent registrations |
|---|---|---|

### Events (all org-scoped)
| Method | Path | Notes |
|---|---|---|
| POST | `/events` | creates draft with default form and page config, generates slug |
| GET | `/events` | filters: `status`, `when=upcoming|past`, `q` |
| GET | `/events/{id}` | |
| PATCH | `/events/{id}` | edit details |
| DELETE | `/events/{id}` | |
| POST | `/events/{id}/publish` | runs publish pre-checks |
| POST | `/events/{id}/unpublish` | |
| POST | `/events/{id}/close-registrations` | and `/reopen-registrations` |
| POST | `/events/{id}/cancel` | |
| POST | `/events/{id}/banner`, `/logo` | multipart image |

### Tickets
| GET / POST | `/events/{id}/tickets` | |
|---|---|---|
| PATCH / DELETE | `/events/{id}/tickets/{tid}` | quantity can't go below the registration count. Delete blocked if registrations exist |

### Form and page
| Method | Path | Notes |
|---|---|---|
| GET / PUT | `/events/{id}/form` | full schema replace, validated |
| GET / PUT | `/events/{id}/page` | full config replace, validated |
| POST | `/events/{id}/page/images` | upload image, returns URL |
| GET | `/events/{id}/preview` | same payload as public, works for drafts (auth) |

### Participants and stats
| Method | Path | Notes |
|---|---|---|
| GET | `/events/{id}/stats` | total, per category, remaining, per-day series (`daily`) |
| GET | `/events/{id}/registrations` | `search` (name/email/phone), `category_id`, `from`, `to`, pagination |
| GET | `/events/{id}/registrations/{rid}` | full details incl. answers |
| GET | `/events/{id}/registrations/export` | streams CSV with the same filters |

### Public (no auth)
| Method | Path | Notes |
|---|---|---|
| GET | `/public/events/{slug}` | `published` or `cancelled`, and not taken down; anything else is 404. Returns event, page config, form schema, categories with `remaining`, `registration_state` and reason |
| POST | `/public/events/{slug}/register` | the transactional endpoint (section 11) |
| GET | `/public/registrations/{reg_code}` | confirmation data |

### Admin (built, D66)
`POST /admin/login`, `GET /admin/stats`, `GET /admin/orgs`, `PATCH /admin/orgs/{id}` (`{"is_active"}`: activate/deactivate), `GET /admin/events`, `PATCH /admin/events/{id}` (`{"is_taken_down"}`: take down or restore). Every route except login needs a token with `role=admin`; an org token gets 401, and an admin token gets 401 on org routes.

---

## 11. The registration transaction (core of the system)

### Request
```json
POST /public/events/techfest-2027/register
{"category_id": "…", "answers": {"full_name": "Ravi K", "email": "ravi@x.com", "year": "3rd"}}
```

### Algorithm

```
1. Load event by slug (no lock). 404 if not visible publicly (see section 10); 409 CLOSED if cancelled.
2. Validate answers against event.form_schema (pure, no DB).    -> 422 with per-field errors
3. Normalize email (trim, lower-case), phone.
4. BEGIN transaction
   a. SELECT ... FROM events WHERE id = :id FOR UPDATE            -- serialization point per event
   b. Re-check registration state under the lock:
        status == published, not closed, now within window        -> 409 CLOSED
   c. Load category (must belong to this event)                   -> 422 if not
      (the composite FK enforces this in the DB too)
   d. category_count = COUNT(registrations for category)
      event_count    = COUNT(registrations for event)
      if category_count >= category.quantity                      -> 409 SOLD_OUT (category)
      if event_cap is not None and event_count >= event_cap       -> 409 SOLD_OUT (event)
   e. Generate reg_code (retry on collision)
   f. INSERT registration
      on UNIQUE(event_id, email) violation                        -> 409 DUPLICATE
   COMMIT                                                          -- releases the lock
5. Queue confirmation email (background task, AFTER commit)
6. Return 201 {reg_code, event, category, created_at}
```

### Why this is correct
- **Check and insert happen in one transaction.** Step 4a locks the event row, so a second concurrent request waits at 4a, then counts again after the first commits, then sees the seat is gone.
- **The lock is on the event row, not the category row,** because the event-wide cap spans categories. Two people racing for the last event seat in different categories would otherwise both pass their own category lock.
- **Lock scope is tiny** (one row, a few milliseconds), and only registrations for the same event contend.
- **The unique index on `(event_id, email)` is the final backstop** against double submits.
- Email is sent after commit. A failed email never rolls back a valid registration.
- The transaction is as short as possible: validation and email happen outside it.

### Sequence

```mermaid
sequenceDiagram
  participant A as Visitor A
  participant B as Visitor B
  participant API as FastAPI
  participant DB as PostgreSQL
  A->>API: POST register (last seat)
  B->>API: POST register (last seat)
  API->>DB: BEGIN; SELECT event FOR UPDATE (A)
  API->>DB: (B) SELECT event FOR UPDATE ... waits
  API->>DB: A counts, inserts, COMMIT
  DB-->>API: lock released
  API->>DB: B counts -> full
  API-->>A: 201 Created
  API-->>B: 409 SOLD_OUT
```

### UX for the "form filled, then sold out" case
- Public page shows remaining seats and disables full categories at load. It refetches on category change and every 30 seconds.
- On `409 SOLD_OUT`, show "This ticket just sold out. Pick another category if available." Keep all entered answers. Refresh the seat counts.
- Design decision (README): **no seat holds**. Capacity is enforced at submit.

---

## 12. Dynamic form validation

`form_validation.validate(form_schema, answers) -> (clean_answers, errors)`

| Type | Rule |
|---|---|
| text | string, trimmed, default max 200 (or `validation.max_length`), min if set |
| textarea | string, max 2000 |
| email | valid format (`email-validator`), max 254, lower-cased |
| phone | normalize spaces/dashes, regex `^\+?[0-9]{7,15}$` |
| number | numeric, within `min`/`max` if set |
| dropdown, radio | value must be in `options` |
| checkbox | list, each value in `options`, no duplicates |
| date | ISO `YYYY-MM-DD`, real date |

- Required fields must be present and non-empty. Optional empty values are dropped.
- **Unknown keys are dropped** (the client can't inject fields).
- Errors come back as `{field_key: message}` so the UI can show them inline.
- The frontend builds a Zod schema from the same `form_schema` for instant client feedback. The **server remains the authority**.
- **Editing the form after registrations exist:** adding fields is safe. Removing a field hides it from the form, but old answers stay in JSONB. CSV export uses the **union** of current fields and any orphan keys found in answers. Field `key` and `type` are immutable once registrations exist.

---

## 13. Page builder design

### Section registry pattern (frontend)
```ts
const sectionRegistry = {
  about:    { label: "About the Event", Editor: AboutEditor,    Renderer: AboutSection,    defaults: () => ({...}) },
  schedule: { label: "Event Schedule",  Editor: ScheduleEditor, Renderer: ScheduleSection, defaults: () => ({...}) },
  // speakers, sponsors, venue, faq, contact
};
```
- Adding a section type means adding one registry entry, one editor, one renderer. Nothing else changes.
- `EventPageRenderer` (template + theme + sections + registration panel) is a **single shared component** in `src/components/event-page/`, used by both the public page and the builder's preview. The section renderers live there too; the registry in `page-builder/` pairs each renderer with its editor. This guarantees "what you preview is what you publish".

### Builder UX
- Left panel: section list with up/down, show/hide toggle, edit, delete, and an "Add section" menu. Theme panel (color, font, background). Hero heading and highlights editor.
- Right panel: live preview.
- Save is explicit (button) with an unsaved-changes indicator. The whole `page_config` is validated and replaced via `PUT`.
- Preview button opens `/app/events/:id/preview` (works for drafts).
- Templates: `classic` (P0). A second template is only a different layout component reading the same config (P2).
- Drag-and-drop (P2) would only change the reorder interaction (e.g. dnd-kit). The data shape stays the same.

---

## 14. Frontend architecture

### Routes
| Path | Access | Page |
|---|---|---|
| `/login`, `/signup` | guest | Auth |
| `/app/dashboard` | org | Summary, quick action |
| `/app/events` | org | List with filters |
| `/app/events/new` | org | Step-by-step wizard: Details, Media, Tickets, Review. **Step 1 creates the draft** (`POST /events`) and the wizard moves to `/app/events/:id/setup`; later steps `PATCH` it and upload media against that id. Abandoning the wizard leaves a normal draft |
| `/app/events/:id` | org | Shell with tabs: **Overview, Details, Page, Form, Tickets, Participants, Settings** |
| `/app/events/:id/preview` | org | Draft preview |
| `/event/:slug` | public | Landing page + registration |
| `/registration/:code` | public | Confirmation (+ QR in P1) |
| `/admin/*` | admin (P2) | Admin panel |

### State and data flow
- **Server state:** TanStack Query (keys like `['events', id]`). Mutations invalidate related keys.
- **Auth state:** `AuthContext` (token, org). `ProtectedRoute` redirects to `/login`. An axios interceptor attaches the token and logs out on `401`.
- **Form state:** React Hook Form + Zod. The public registration form is generated from `form_schema`.
- **Shared UI states (required by the brief):** every data view has loading (skeleton/spinner), empty (message + call to action), and error (message + retry) states. Mutations show toasts and disable buttons while pending.
- **Responsive:** mobile-first Tailwind. Tables collapse to cards on small screens. The builder stacks panels on mobile.

---

## 15. Email and file storage

### Email
```
EmailService.send_confirmation(to, event, registration)   # interface
BrevoEmailService (POST https://api.brevo.com/v3/smtp/email) | ConsoleEmailService (dev)
```
- Triggered via FastAPI `BackgroundTasks` after the transaction commits.
- Content: event name, date, venue, ticket category, registration ID, link to the confirmation page.
- Failures are logged and never affect the registration response.
- Known limitation (README): background tasks are not retried or persisted. A production system would use a queue with an outbox table.

### Storage
```
StorageService.upload(file, folder) -> url        # interface
CloudinaryStorage | LocalStorage (dev)
```
- Validated before upload: type, size, magic bytes. Stored URL goes into `*_url` columns.

---

## 16. Error handling and observability

- Domain exceptions (`NotFound`, `Conflict`, `ClosedError`, `SoldOut`, `ValidationFailed`) are raised in services, and one handler maps them to the error shape in section 10.
- Unhandled exceptions return a generic 500. The stack trace is only logged server-side.
- Plain stdlib logging. No passwords, tokens, or PII beyond ids in logs. (Structured logging with request ids is cut for this deadline.)
- `GET /health` checks the DB connection (used by the host).

---

## 17. Dashboard and stats queries

- **Org summary:** counts that add up to the total (D58): live = `status='published' AND ends_at >= now()`, ended = `ends_at < now()`, not live = the rest (drafts, unpublished, cancelled, not over); plus `COUNT(registrations)` joined through the org's events. Lists: next 5 not-over events by `starts_at` (undated last) and last 5 ended by `ends_at`, plus every draft or unpublished event starting in the next 7 days (`unpublished_soon`, D64). Recent registrations = latest 10 joined with the event name.
- **Event stats:** one grouped query `SELECT category_id, COUNT(*) ... GROUP BY category_id`, merged with category quantities to produce `registered`, `remaining`.
- **Registrations-over-time chart:** counts grouped by `date(timezone(event.timezone, created_at))`, so days follow the event's timezone; the series runs from the first to the last registration day with empty days as 0 (`daily` in event stats, D65).
- All filtered by `org_id` through the event ownership check.

---

## 18. Participants: search, filter, export

- Search: `full_name ILIKE %q% OR email ILIKE %q% OR phone ILIKE %q%` (escaped).
- Filters: `category_id`, `created_at BETWEEN from AND to`.
- Sorted by `created_at DESC`, paginated server-side.
- CSV export reuses the same filter function and **streams** rows. Columns: Registration ID, Registered At, Ticket Category, Full Name, Email, Phone, then each dynamic field (current fields first, then orphan keys). Checkbox values are joined with `; `. Cells are CSV-injection guarded. Filename `techfest-2027-participants.csv`.

---

## 19. Testing strategy

Manual-first on the demo flow, plus a small automated suite for the risky logic (pytest, real Postgres via Docker).

| Test | Proves |
|---|---|
| `test_isolation` | Org B gets 404 when reading, editing, deleting, exporting, or registering-listing Org A's event |
| `test_capacity` | After the last seat, the next registration returns 409. **Concurrency test:** N threads race for 1 seat, exactly 1 succeeds |
| `test_capacity_event_cap` | The event-wide cap is enforced across categories under a race |
| `test_registration_rules` | Rejected when unpublished, unpublished after publish, closed, before start, after end, cancelled |
| `test_form_validation` | Required missing, bad email, bad phone, option not in list, number range, unknown keys dropped |
| `test_duplicates` | Same email twice (and different case) returns 409 |
| `test_publish_checks` | Cannot publish without a ticket category |

**Manual pre-submit checklist**
1. Fresh DB, new account, full demo flow end to end.
2. Phone-width check of public page, builder, and participants table.
3. Bad inputs: empty fields, huge text, duplicate slug, past dates.
4. Second org tries the first org's URLs directly.
5. `git grep` for secrets. Verify `.env` is not tracked.
6. Follow the README on a clean clone.

---

## 20. Configuration and deployment

### Environment variables

**backend/.env.example**
```
APP_ENV=development
DATABASE_URL=postgresql+psycopg://events:events@localhost:5433/events
JWT_SECRET=change-me-to-a-long-random-string
JWT_EXPIRE_MINUTES=1440
FRONTEND_ORIGINS=http://localhost:5173
PUBLIC_APP_URL=http://localhost:5173
PUBLIC_API_URL=http://localhost:8000     # builds URLs for locally stored uploads
STORAGE_BACKEND=local            # local | cloudinary
CLOUDINARY_URL=
EMAIL_BACKEND=console            # console | brevo
BREVO_API_KEY=                   # set in Render env vars only, never committed
EMAIL_FROM=events@example.com    # must be a sender verified in Brevo
EMAIL_FROM_NAME=Eventful
```

**frontend/.env.example**
```
VITE_API_BASE_URL=http://localhost:8000/api/v1
```

### Environments
| | Local | Production |
|---|---|---|
| DB | Docker Postgres | Neon / Supabase |
| API | `uvicorn --reload` | Render / Railway, `alembic upgrade head` on release, start with `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips='*'` |
| Web | `vite dev` | Cloudflare Pages: build `npm run build`, output `dist`. No SPA config file: with no `404.html` in the build, Pages serves `index.html` for unknown routes, so `/event/:slug` works on refresh. Do **not** add a `/* /index.html 200` `_redirects` rule (Pages can flag it as a loop) |
| Files | local disk | Cloudinary |
| Email | console log | Brevo HTTP API |

- Migrations run via Alembic only. No `create_all` in production.
- Frontend env vars (`VITE_API_BASE_URL`, plus `NODE_VERSION` if the Pages default is old) are set in the Pages project settings. Vite inlines them at **build time**, so changing one requires a redeploy.
- Backend `FRONTEND_ORIGINS` in production = `https://<project>.pages.dev`.
- `scripts/seed.py` (`cd backend && .venv/bin/python -m scripts.seed`) creates the demo org `demo@example.com` (password `demo12345`, or `SEED_PASSWORD`) with a published showcase event, a past event, a cancelled one and a draft, plus 40 registrations. It uses `DATABASE_URL`, so the same command seeds Neon. Test credentials go in the README.
- Deployment host spin-down note: free tiers sleep, so the first request may be slow (mention in README).

---

## 21. Build plan (aligned to the deadline)

Re-planned Thu 10 Dec: the original Wed-night block slipped, so about 1.5 days remain.

| Block | Deliverable |
|---|---|
| **Thu block 1** | Repo, Compose Postgres, all models + one migration (incl. `is_taken_down`), auth (signup with logo, login, `get_current_org`), `get_owned_event`, protected frontend shell. **Deploy the skeleton** (Render + Neon + Cloudflare Pages) and confirm CORS, env vars and proxy headers work |
| **Thu block 2** | Events CRUD, slug service, uploads, 4-step wizard (draft created at step 1), ticket CRUD |
| **Thu night** | Form schema API + validator + builder UI; page config API + builder UI + shared renderer + preview |
| **Fri AM** | Public page, **registration transaction**, confirmation page + QR, confirmation email (Brevo API) |
| **Fri midday** | Event stats, participants (search, filter, detail), CSV export, org dashboard, publish/unpublish/close/cancel/delete |
| **Fri PM** | Loading/empty/error states, mobile pass, `test_capacity` + `test_isolation`, seed data, redeploy |
| **Fri 7 to 9 PM** | README, demo video, submit (**target 9 PM, not 11:50**) |

Commit after every working slice with a meaningful message (Git history is graded).

Cut order if time runs short (cut from the bottom): chart, admin panel, extra tests, second template, QR, rate limiting. Never cut: tenant isolation, the transaction, validation, README.

---

## 22. Decision log

| # | Decision | Reason |
|---|---|---|
| D1 | React SPA (Vite), not Next.js | No SEO need, faster to build, separate API shows clean architecture |
| D2 | FastAPI + SQLAlchemy + Alembic | Known stack, typed validation, auto docs |
| D3 | PostgreSQL with JSONB for page, form, answers | Relational core with flexible parts, one datastore |
| D4 | **Check and insert in one transaction, locking the event row** | Prevents overselling for both category and event-wide caps |
| D5 | No Redis, no seat holds | Unneeded complexity, DB is the source of truth |
| D6 | Guest registration, unique per email per event | Matches the brief, simple duplicate prevention |
| D7 | Locked `full_name` and `email` form fields, promoted to columns | Needed for uniqueness, search, and email |
| D8 | Page and form saved as full-document `PUT` | Simple, atomic, easy to validate |
| D9 | Plain-text only content, https-only URLs | Eliminates stored XSS |
| D10 | Bearer JWT, 24h, no refresh tokens | Simplest cross-domain deploy. Limitation documented |
| D11 | 404 for foreign resources | Prevents ID probing |
| D12 | Slug fixed at creation | Published links never break |
| D13 | Email via background task after commit, no retry queue | Registration never fails because of email. Limitation documented |
| D14 | Up/down reorder, one template for P0 | Meets the brief. Drag-and-drop and templates are bonus |
| D15 | ~~SMTP (Gmail app password / Brevo) instead of Resend~~ (superseded by D45) | Resend's sandbox only delivers to the account owner without a verified domain; visitors must receive confirmations |
| D16 | uvicorn `--proxy-headers` on Render | Without it all clients share the proxy IP and the rate limiter locks everyone out |
| D17 | Public GET returns `published` and `cancelled` events | Fixes a contradiction: the cancelled page must render a message, not a 404 |
| D18 | Wizard creates the draft at step 1 | Media upload needs an event id; abandoned wizards become ordinary drafts |
| D19 | `UNIQUE(event_id, email)` instead of a functional `lower(email)` index | Service already lower-cases email; simpler migration, same guarantee |
| D20 | Sync SQLAlchemy (psycopg3), not async | Less to debug, threadpool gives enough concurrency, simpler concurrency test |
| D21 | `is_taken_down` column added now | Admin takedown (P2) needs no later migration; orthogonal to org-controlled `status` |
| D22 | Deploy skeleton on day one; cut request-id logging, security headers, Dockerized API | Time: about 1.5 days left. Deployment surprises are the main late-stage risk |
| D23 | Category FK uses default `NO ACTION`, not `RESTRICT` | `RESTRICT` is checked immediately and can fail the event-delete cascade depending on delete order; `NO ACTION` is checked at end of statement and still blocks deleting a category that has registrations |
| D24 | Composite FK `(category_id, event_id) → ticket_categories(id, event_id)` | The DB, not just the service, guarantees a registration's category belongs to its event |
| D25 | No `status` column on registrations | No feature cancels a registration; avoids a partial unique index. Every row counts toward capacity |
| D26 | `starts_at` / `ends_at` timestamptz instead of date + start/end time | Supports multi-day events, enables `ends_at > starts_at` CHECK, makes upcoming/past one comparison. UI still shows separate date and time pickers |
| D27 | Text + CHECK for `status`/`mode`, not Postgres `ENUM`; `UNIQUE(event_id, name)` on categories | Simpler migrations; no duplicate category names |
| D28 | `get_owned_event` is a FastAPI dependency in `core/deps.py` | Tenant isolation is visible in every route signature |
| D29 | Shared renderer in `components/event-page/`; `services/registration_state.py`; no `routers/uploads.py`; add `scripts/seed.py`; `requirements.txt` only | Each shared piece has exactly one home; upload routes live with the resource they belong to |
| D30 | Cloudflare Pages instead of Vercel for the frontend | Familiar platform, equivalent for a static SPA, SPA fallback needs no config file. Trade-off: Pages preview URLs are not in the CORS allowlist |
| D31 | Block 1 as built: React 19, Python 3.11+, PyJWT + direct `bcrypt` (no passlib), Compose Postgres on 5433, `auth_service.py`, model registry in `models/__init__.py` (importing models from `db/base.py` would be circular) | Matches the code; each is a version or wiring detail, not a design change |
| D32 | Empty registration window means "opens on publish, closes when the event ends" | Organizers can skip the window in the wizard. Block 4's `registration_state` treats `reg_start_at IS NULL` as open from publish and `reg_end_at IS NULL` as `ends_at` |
| D33 | Wizard has start date, start time, end date, end time (end date defaults to start date) | Supports multi-day events (D26) while still showing separate date and time pickers |
| D34 | `tzdata` pinned in `requirements.txt`; event timezone validated with `zoneinfo` | Hosts without a system tz database would otherwise reject every timezone name |
| D35 | Ticket PATCH/DELETE lock the event row (`FOR UPDATE`) before counting registrations | Same lock as the registration transaction, so quantity can't drop below a count that is being raised concurrently |
| D36 | Native `<select>` (shadcn `native-select`) for status, timezone and similar pickers | ~400 timezones; native select is accessible, mobile-friendly and needs no extra component |
| D37 | Ticket category names are unique per event ignoring case ("VIP" = "vip"), checked in the service under the event row lock | Visitors can't tell near-duplicates apart. Lock makes the check race-free, so no functional index migration is needed; `UNIQUE(event_id, name)` stays as the exact-match backstop |
| D38 | Public payload (`schemas/public.py`) leaves out `online_link`, org id and internal flags | The meeting link goes to registrants (confirmation email, block 4), not to anyone with the URL |
| D39 | Event shell `/app/events/:id` (Overview, Details, Page, Form, Tickets) built in block 3; event cards open it, the wizard stays for first-time setup | The builders need a home; Participants and Settings tabs join in block 5 |
| D40 | Page builder editors are generated from a declarative `sectionRegistry` (field lists) by one `SectionEditor`, instead of one editor component per section | Seven section types with ~one generic editor; adding a type is still one registry entry + one renderer |
| D41 | `EventPageRenderer` uses container queries (`@container`, `@4xl:`) instead of viewport breakpoints | The same component lays out correctly both full-page and inside the builder's preview pane |
| D42 | New form fields get their `key` from the label on first save, then it never changes | Readable keys (`year_of_study`) without asking organizers to type identifiers |
| D43 | Page fonts load from the Google Fonts CDN (allowlist only) | One line; self-hosting with `@fontsource` is the upgrade if third-party requests matter |
| D44 | Page image URLs must be https, except our own local-dev upload URLs (`PUBLIC_API_URL/uploads/…`) | Local disk storage serves over http in development; production (Cloudinary) is https anyway |
| D45 | Email via Brevo's HTTP API instead of SMTP; replaces D15 | Render's free tier blocks outbound SMTP ports 25/465/587 (since Sept 2025), so Gmail/Brevo SMTP would time out in production. An HTTPS API works on any plan and needs no new package (`httpx` is already installed). Trade-off: a free-mail sender address without domain authentication may land in spam |
| D46 | Block 4 as built: the registration re-check under the lock reuses `registration_state()`; the insert runs in a savepoint so a `reg_code` collision retries without losing the event lock; closed and sold-out return 409 `REGISTRATION_CLOSED` / `SOLD_OUT`, duplicates 409 `DUPLICATE` | One "is it open?" rule for GET and POST; the lock is held from re-check to commit |
| D47 | Confirmation payload also carries event time, timezone, mode and venue (still no email, answers or `online_link`) | The page is useful on its own; nothing sensitive is added |
| D48 | Confirmation email HTML is built inline in `email_service.py` (values escaped) instead of `templates/email/confirmation.html` | One short email doesn't need a template engine. Move to a Jinja template if more emails are added |
| D49 | QR code encodes the confirmation URL, rendered client-side with `qrcode.react` | Scanning opens the confirmation; no server image generation. There is no check-in feature to encode anything else for |
| D50 | Lifecycle is one `event_service.change_status()` with an allowed-from table, exposed as five explicit POST routes (no `/{event_id}/{action}` param) | A path param would shadow `/tickets`, `/banner` and `/logo` and return 422 for them. Publish takes the event-row lock, so a ticket can't be deleted mid-check |
| D51 | Publish pre-check failures are a 422 `PUBLISH_CHECKS_FAILED` with one message per problem in `fields`; a disallowed move is 409 `INVALID_TRANSITION` | The Settings tab shows the list as a checklist; drafts can't be cancelled (delete them instead) |
| D52 | Participants list, detail and CSV live in `participant_service.py` (no separate `export_service.py`); one filter function feeds both list and export | The export always matches what's on screen. Date filters are whole days in the event's timezone |
| D53 | CSV export runs the query before the response starts, then streams the encoded rows (UTF-8 with BOM for Excel) | The DB session closes before a lazy generator would run. Rows sit in memory: fine at this scale, page with `yield_per` if needed |
| D54 | `scripts/seed.py` builds the demo data through the real services (signup, create, form, page, publish, register), with a fixed random seed; it does nothing if `demo@example.com` exists. The past event is published, then its dates are moved back in SQL | Seed data passes the same validation as UI input and the same command seeds production safely. Publish rejects past dates, so a "past" event can only be made by shifting dates afterwards |
| D55 | One router `errorElement` (`CrashPage`) for every route, and React 19 `<title>` on the public pages | A render crash shows a reload button instead of a blank page; shared links show the event name in the tab |
| D56 | PATCH on a published event re-runs `publish_problems()` and rejects only problems the edit causes (new ones, or on a field it changed) | Publish rules can't be bypassed by editing afterwards, while an event already in progress (start in the past) can still have its text fixed. The same idea blocks deleting the last ticket category of a published event |
| D57 | Cancelling queues one background task that emails every registrant (`email_service.send_notice` with `cancellation_notice`, same Brevo path as confirmations); a failed send skips that person and is logged as a count, without addresses | Participants learn about the cancellation; the cancel request returns at once. Shortcut: sequential sends, no retries; move to Brevo batch sending or a queue for large events |
| D58 | Dashboard cards are Total, Live, Not live yet, Ended (live + not live + ended = total), with short Upcoming / Past lists under them; replaces the overlapping Active / Upcoming / Past counts | The old cards overlapped (Active was a subset of Upcoming) and confused testers; the assignment asks for upcoming and past events, not just numbers |
| D59 | "Ended" is display-only (published and `ends_at` passed), not a stored status; after the end the API refuses close, reopen and cancel (409 `EVENT_ENDED`) | No migration or scheduled job. Without the guard, cancelling a finished event would email every participant |
| D60 | "Download ticket" on the confirmation page calls `window.print()` with print styles (Save as PDF) | Name, ID, details and QR on one page with no PDF library; the QR still opens the confirmation |
| D61 | PATCH with `max_registrations` takes the event-row lock and rejects a cap below the current registration count (422 on `max_registrations`) | Ticket quantity already had this rule; without it the cap could read "5" with 40 registered. The lock follows the rule that every capacity change takes the same lock as registrations |
| D62 | After a PATCH that changes `starts_at`, `ends_at`, `timezone`, `mode`, `venue` or `online_link` on a non-cancelled event, every registrant gets an "Updated" email with the new time and place (same background path as D57). Text edits send nothing | Registrants act on the details from their confirmation email; a changed join link or time must reach them. Shortcut: one email per save, so several quick edits send several emails |
| D63 | The dashboard's "Not live yet" card has no link | No events-list filter means "not ended and not published"; linking to `when=upcoming` showed live events too, so the list didn't match the number |
| D64 | Dashboard warning for draft or unpublished events that start within 7 days (start still in the future), linking to each event's Settings; no scheduled publishing or reminder emails | Catches a forgotten publish with no scheduler: Render's free tier sleeps, so a timed job would need an outside cron. Scheduled publishing is future work |
| D65 | Registrations-over-time chart on the event Overview: `daily` added to `GET /events/{id}/stats` (event-timezone days, gaps filled server-side), drawn as plain bars with no chart library | One small bar chart doesn't justify a ~100 KB dependency; filling gaps on the server keeps the client dumb and the series testable |
| D66 | Admin panel: `admins` table and `role=admin` JWT (no admin sign-up; `scripts/seed.py` creates `admin@example.com`, password from `SEED_ADMIN_PASSWORD`, default `admin12345`). `/admin/*` routes list every org and event with counts and flip `organizations.is_active` / `events.is_taken_down`; takedown is a `PATCH` with a boolean instead of `POST …/takedown`, so a mistaken takedown can be restored. The frontend keeps the admin token under its own storage key and API client. No pagination on the admin lists | The flags were already enforced (deactivated orgs can't log in or use the API; taken-down events 404 publicly), so the panel only reads and flips them. Separate token storage means an admin and an org session never mix. Shortcut: unpaginated lists, add paging when the platform grows. A deactivated org's events stay public until taken down |

---

## 23. README checklist (graded)

- [ ] Overview, stack, and reasons (reuse section 3)
- [ ] Local setup steps and `.env.example` for both apps
- [ ] ER diagram (section 6) and schema notes
- [ ] Test credentials (org, and admin if built)
- [ ] Features completed, skipped, known issues
- [ ] Assumptions: guest registration, no seat holds, email unique per event, IST default timezone, Bearer JWT, plain-text content
- [ ] Concurrency explanation (section 11)
- [ ] Demo video link and deployed link

---

## 24. Known limitations (to state honestly in the README)

- No seat holds: a visitor can fill the form and still hit "sold out" at submit.
- Emails are fire-and-forget (no retries, no outbox). Brevo's free plan caps sending (about 300/day), fine for a demo. Without a verified domain, mail from a free-mail sender may land in spam.
- In-memory rate limiter works for a single instance only.
- JWT in browser storage (no refresh tokens, no token revocation before expiry, other than deactivation checks).
- Cancellation and "details changed" emails go out one by one in a single background task (no retries); a large event takes a while and counts against the Brevo daily cap.
- "Download ticket" uses the browser's print dialog (Save as PDF), not a generated file.
- Free-tier hosting cold starts.
