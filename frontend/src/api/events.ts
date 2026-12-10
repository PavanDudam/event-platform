import { api } from '@/api/client'
import type { EventInput, EventStatus, OrgEvent, Page, TicketCategory, TicketInput } from '@/types/api'

export interface EventListParams {
  status?: EventStatus
  when?: 'upcoming' | 'past'
  q?: string
  page?: number
  page_size?: number
}

export async function listEvents(params: EventListParams): Promise<Page<OrgEvent>> {
  const { data } = await api.get<Page<OrgEvent>>('/events', { params })
  return data
}

export async function getEvent(id: string): Promise<OrgEvent> {
  const { data } = await api.get<OrgEvent>(`/events/${id}`)
  return data
}

export async function createEvent(input: EventInput & { name: string }): Promise<OrgEvent> {
  const { data } = await api.post<OrgEvent>('/events', input)
  return data
}

export async function updateEvent(id: string, input: EventInput): Promise<OrgEvent> {
  const { data } = await api.patch<OrgEvent>(`/events/${id}`, input)
  return data
}

export async function deleteEvent(id: string): Promise<void> {
  await api.delete(`/events/${id}`)
}

export async function uploadEventImage(id: string, kind: 'banner' | 'logo', file: File): Promise<OrgEvent> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post<OrgEvent>(`/events/${id}/${kind}`, form)
  return data
}

export const ticketsKey = (eventId: string) => ['events', eventId, 'tickets']

export async function listTickets(eventId: string): Promise<TicketCategory[]> {
  const { data } = await api.get<TicketCategory[]>(`/events/${eventId}/tickets`)
  return data
}

export async function createTicket(eventId: string, input: TicketInput): Promise<TicketCategory> {
  const { data } = await api.post<TicketCategory>(`/events/${eventId}/tickets`, input)
  return data
}

export async function updateTicket(eventId: string, ticketId: string, input: TicketInput): Promise<TicketCategory> {
  const { data } = await api.patch<TicketCategory>(`/events/${eventId}/tickets/${ticketId}`, input)
  return data
}

export async function deleteTicket(eventId: string, ticketId: string): Promise<void> {
  await api.delete(`/events/${eventId}/tickets/${ticketId}`)
}
