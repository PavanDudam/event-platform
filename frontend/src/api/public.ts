import { api } from '@/api/client'
import type { RegistrationInput } from '@/components/event-page/RegistrationForm'
import type { Confirmation, PublicEvent } from '@/types/api'

export const publicEventKey = (slug: string) => ['public-event', slug]
export const confirmationKey = (code: string) => ['registration', code]

export async function getPublicEvent(slug: string): Promise<PublicEvent> {
  const { data } = await api.get<PublicEvent>(`/public/events/${encodeURIComponent(slug)}`)
  return data
}

export async function registerForEvent(slug: string, input: RegistrationInput): Promise<Confirmation> {
  const { data } = await api.post<Confirmation>(`/public/events/${encodeURIComponent(slug)}/register`, input)
  return data
}

export async function getConfirmation(code: string): Promise<Confirmation> {
  const { data } = await api.get<Confirmation>(`/public/registrations/${encodeURIComponent(code)}`)
  return data
}
