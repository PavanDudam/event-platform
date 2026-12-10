import { api } from '@/api/client'
import type {
  DashboardSummary,
  EventInput,
  EventStats,
  LifecycleAction,
  Participant,
  ParticipantDetail,
  ParticipantFilters,
  EventStatus,
  FormSchema,
  OrgEvent,
  Page,
  PageConfig,
  PublicEvent,
  TicketCategory,
  TicketInput,
} from '@/types/api'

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

export const formKey = (eventId: string) => ['events', eventId, 'form']
export const pageKey = (eventId: string) => ['events', eventId, 'page']
export const previewKey = (eventId: string) => ['events', eventId, 'preview']

export async function getForm(eventId: string): Promise<FormSchema> {
  const { data } = await api.get<FormSchema>(`/events/${eventId}/form`)
  return data
}

export async function saveForm(eventId: string, form: FormSchema): Promise<FormSchema> {
  const { data } = await api.put<FormSchema>(`/events/${eventId}/form`, form)
  return data
}

export async function getPage(eventId: string): Promise<PageConfig> {
  const { data } = await api.get<PageConfig>(`/events/${eventId}/page`)
  return data
}

export async function savePage(eventId: string, page: PageConfig): Promise<PageConfig> {
  const { data } = await api.put<PageConfig>(`/events/${eventId}/page`, page)
  return data
}

export async function uploadPageImage(eventId: string, file: File): Promise<string> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post<{ url: string }>(`/events/${eventId}/page/images`, form)
  return data.url
}

export async function getPreview(eventId: string): Promise<PublicEvent> {
  const { data } = await api.get<PublicEvent>(`/events/${eventId}/preview`)
  return data
}

export async function changeEventStatus(id: string, action: LifecycleAction): Promise<OrgEvent> {
  const { data } = await api.post<OrgEvent>(`/events/${id}/${action}`)
  return data
}

export const statsKey = (eventId: string) => ['events', eventId, 'stats']
export const participantsKey = (eventId: string) => ['events', eventId, 'participants']

export async function getEventStats(eventId: string): Promise<EventStats> {
  const { data } = await api.get<EventStats>(`/events/${eventId}/stats`)
  return data
}

export async function listParticipants(
  eventId: string,
  params: ParticipantFilters & { page: number; page_size: number },
): Promise<Page<Participant>> {
  const { data } = await api.get<Page<Participant>>(`/events/${eventId}/registrations`, { params })
  return data
}

export async function getParticipant(eventId: string, registrationId: string): Promise<ParticipantDetail> {
  const { data } = await api.get<ParticipantDetail>(`/events/${eventId}/registrations/${registrationId}`)
  return data
}

/** Downloads through axios (a plain link can't send the auth header), then saves the blob. */
export async function exportParticipants(eventId: string, slug: string, params: ParticipantFilters): Promise<void> {
  const { data } = await api.get<Blob>(`/events/${eventId}/registrations/export`, { params, responseType: 'blob' })
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = `${slug}-participants.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const { data } = await api.get<DashboardSummary>('/dashboard/summary')
  return data
}
