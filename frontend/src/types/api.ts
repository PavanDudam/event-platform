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
