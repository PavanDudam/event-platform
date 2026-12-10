import { z } from 'zod'

// Same rules as the backend (backend/app/schemas/auth.py); the server stays the authority.
export const PHONE_RE = /^\+?[0-9]{7,15}$/

export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-()]/g, ''))
  .refine((v) => PHONE_RE.test(v), 'Enter a valid phone number (7 to 15 digits, optional leading +).')

export const emailSchema = z.string().trim().min(1, 'Email is required.').pipe(z.email('Enter a valid email.'))

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Client-side image check; returns an error message or null. The server re-checks the file bytes. */
export function checkImage(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'Only JPEG, PNG or WebP images are allowed.'
  if (file.size > MAX_IMAGE_BYTES) return 'Image must be 2 MB or smaller.'
  return null
}
