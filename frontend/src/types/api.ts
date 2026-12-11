// Mirrors the backend's response schemas (backend/app/schemas).

export interface Org {
  id: string
  name: string
  email: string
  phone: string
  logo_url: string | null
  description: string | null
  created_at: string
}

export interface AuthResponse {
  access_token: string
  token_type: 'bearer'
  org: Org
}

/** Every API error has this shape (ARCHITECTURE.md section 10). */
export interface ApiErrorBody {
  error: {
    code: string
    message: string
    fields?: Record<string, string>
  }
}

export type EventStatus = 'draft' | 'published' | 'unpublished' | 'cancelled'
export type EventMode = 'online' | 'offline'

/** Named OrgEvent to avoid clashing with the DOM `Event` type. */
export interface OrgEvent {
  id: string
  name: string
  slug: string
  description: string | null
  category: string | null
  starts_at: string | null
  ends_at: string | null
  timezone: string
  mode: EventMode
  venue: string | null
  online_link: string | null
  organizer_name: string | null
  contact_email: string | null
  contact_phone: string | null
  banner_url: string | null
  logo_url: string | null
  status: EventStatus
  registrations_closed: boolean
  max_registrations: number | null
  reg_start_at: string | null
  reg_end_at: string | null
  published_at: string | null
  created_at: string
  updated_at: string
}

/** Editable fields; PATCH sends only what changed. */
export type EventInput = Partial<
  Pick<
    OrgEvent,
    | 'name' | 'description' | 'category' | 'starts_at' | 'ends_at' | 'timezone' | 'mode' | 'venue'
    | 'online_link' | 'organizer_name' | 'contact_email' | 'contact_phone' | 'max_registrations'
    | 'reg_start_at' | 'reg_end_at'
  >
>

export interface TicketCategory {
  id: string
  name: string
  description: string | null
  quantity: number
  sort_order: number
  registered: number
}

export type TicketInput = Partial<Pick<TicketCategory, 'name' | 'description' | 'quantity' | 'sort_order'>>

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

// ---- Registration form (events.form_schema) ----
export type FieldType = 'text' | 'textarea' | 'email' | 'phone' | 'number' | 'dropdown' | 'radio' | 'checkbox' | 'date'

export interface FormFieldDef {
  key: string
  type: FieldType
  label: string
  required: boolean
  locked?: boolean
  placeholder?: string | null
  options?: string[] | null
  validation?: { min_length?: number | null; max_length?: number | null; min?: number | null; max?: number | null } | null
}

export interface FormSchema {
  version: 1
  fields: FormFieldDef[]
}

// ---- Landing page (events.page_config) ----
export interface ScheduleItem { time: string; title: string; description: string }
export interface Speaker { name: string; role: string; bio: string; image_url: string | null }
export interface Sponsor { name: string; logo_url: string | null; link: string | null }
export interface FaqItem { q: string; a: string }

interface SectionBase { id: string; visible: boolean; heading: string }
export type Section =
  | (SectionBase & { type: 'about'; body: string })
  | (SectionBase & { type: 'schedule'; items: ScheduleItem[] })
  | (SectionBase & { type: 'speakers'; items: Speaker[] })
  | (SectionBase & { type: 'sponsors'; items: Sponsor[] })
  | (SectionBase & { type: 'venue'; body: string; map_link: string | null })
  | (SectionBase & { type: 'faq'; items: FaqItem[] })
  | (SectionBase & { type: 'contact'; email: string | null; phone: string | null })
export type SectionType = Section['type']

export interface PageConfig {
  version: 1
  template: 'classic'
  theme: { primary_color: string; font: string; background: string }
  hero: { heading: string; subheading: string }
  highlights: string[]
  sections: Section[]
}

// ---- Public page payload (GET /public/events/:slug, and GET /events/:id/preview for organizers) ----
export type ClosedReason = 'cancelled' | 'not_published' | 'closed_by_organizer' | 'not_started' | 'ended' | 'sold_out'

export interface PublicEvent {
  slug: string
  name: string
  description: string | null
  category: string | null
  starts_at: string | null
  ends_at: string | null
  timezone: string
  mode: EventMode
  venue: string | null
  organizer_name: string | null
  contact_email: string | null
  contact_phone: string | null
  banner_url: string | null
  logo_url: string | null
  status: EventStatus
  reg_start_at: string | null
  reg_end_at: string | null
  page_config: PageConfig
  form_schema: FormSchema
  categories: { id: string; name: string; description: string | null; remaining: number }[]
  registration_state: { open: boolean; reason: ClosedReason | null }
}

// ---- Registration confirmation (POST /public/events/:slug/register, GET /public/registrations/:code) ----
export interface Confirmation {
  reg_code: string
  full_name: string
  category_name: string
  created_at: string
  event_name: string
  event_slug: string
  starts_at: string | null
  ends_at: string | null
  timezone: string
  mode: EventMode
  venue: string | null
}

// ---- Stats, participants, dashboard ----
export type LifecycleAction = 'publish' | 'unpublish' | 'close-registrations' | 'reopen-registrations' | 'cancel'

export interface EventStats {
  registered: number
  capacity: number
  remaining: number
  categories: { id: string; name: string; quantity: number; registered: number; remaining: number }[]
  daily: { date: string; count: number }[]
}

export interface Participant {
  id: string
  reg_code: string
  full_name: string
  email: string
  phone: string | null
  category_id: string
  category_name: string
  created_at: string
}

export interface ParticipantDetail extends Participant {
  answers: Record<string, string | number | string[]>
}

export interface ParticipantFilters {
  search?: string
  category_id?: string
  from?: string
  to?: string
}

export interface EventBrief {
  id: string
  name: string
  status: EventStatus
  starts_at: string | null
  ends_at: string | null
  timezone: string
}

export interface DashboardSummary {
  total_events: number
  live_events: number
  not_live_events: number
  ended_events: number
  upcoming: EventBrief[]
  past: EventBrief[]
  unpublished_soon: EventBrief[]
  total_registrations: number
  recent_registrations: {
    reg_code: string
    full_name: string
    event_id: string
    event_name: string
    category_name: string
    created_at: string
  }[]
}

export interface PlatformStats {
  organizations: number
  active_organizations: number
  events: number
  registrations: number
}

export interface AdminOrg {
  id: string
  name: string
  email: string
  phone: string
  is_active: boolean
  created_at: string
  events: number
  registrations: number
}

export interface AdminEvent {
  id: string
  name: string
  slug: string
  status: EventStatus
  is_taken_down: boolean
  starts_at: string | null
  org_id: string
  org_name: string
  registrations: number
}
