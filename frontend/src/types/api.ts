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
