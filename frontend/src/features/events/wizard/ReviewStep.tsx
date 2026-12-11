import { useQuery } from '@tanstack/react-query'
import { CheckCircle2Icon, CircleIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { listTickets, ticketsKey } from '@/api/events'
import { formatEventTime } from '@/lib/datetime'
import type { OrgEvent } from '@/types/api'

import { EventStatusBadge } from '../EventStatusBadge'

export function ReviewStep({ event }: { event: OrgEvent }) {
  const tickets = useQuery({ queryKey: ticketsKey(event.id), queryFn: () => listTickets(event.id) })
  const ticketList = tickets.data ?? []
  const seats = ticketList.reduce((sum, t) => sum + t.quantity, 0)
  const tz = event.timezone
  const [now] = useState(Date.now)

  // Mirrors event_service.publish_problems (the server decides); shown early so the organizer can fix gaps.
  const checks = [
    { ok: !!(event.starts_at && event.ends_at), label: 'Start and end time set' },
    { ok: !event.starts_at || new Date(event.starts_at).getTime() > now, label: 'Starts in the future' },
    { ok: event.mode === 'offline' ? !!event.venue : !!event.online_link, label: event.mode === 'offline' ? 'Venue set' : 'Online link set' },
    // Unknown when the ticket list failed to load, so don't claim it's missing.
    ...(tickets.isError ? [] : [{ ok: ticketList.length > 0, label: 'At least one ticket category' }]),
  ]

  return (
    <div className="grid gap-6">
      {event.banner_url && <img src={event.banner_url} alt="" className="aspect-[8/3] w-full rounded-lg object-cover" />}
      <div className="flex flex-wrap items-center gap-3">
        {event.logo_url && <img src={event.logo_url} alt="" className="size-12 rounded-lg object-cover" />}
        <h2 className="text-lg font-semibold">{event.name}</h2>
        <EventStatusBadge status={event.status} endsAt={event.ends_at} />
      </div>

      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[max-content_1fr]">
        <Row label="When">
          {event.starts_at && event.ends_at
            ? `${formatEventTime(event.starts_at, tz)} to ${formatEventTime(event.ends_at, tz)} (${tz})`
            : 'Not set'}
        </Row>
        <Row label="Where">{event.mode === 'online' ? event.online_link || 'Online, link not set' : event.venue || 'Not set'}</Row>
        {event.category && <Row label="Category">{event.category}</Row>}
        {event.organizer_name && <Row label="Organizer">{event.organizer_name}</Row>}
        {(event.contact_email || event.contact_phone) && (
          <Row label="Contact">{[event.contact_email, event.contact_phone].filter(Boolean).join(' · ')}</Row>
        )}
        <Row label="Registration">
          {event.reg_start_at ? `Opens ${formatEventTime(event.reg_start_at, tz)}` : 'Opens when published'}
          {', '}
          {event.reg_end_at ? `closes ${formatEventTime(event.reg_end_at, tz)}` : 'closes when the event ends'}
        </Row>
        <Row label="Tickets">
          {tickets.isPending ? (
            'Loading…'
          ) : tickets.isError ? (
            <span className="text-destructive">
              Couldn't load tickets.{' '}
              <button type="button" className="underline underline-offset-4" onClick={() => tickets.refetch()}>
                Try again
              </button>
            </span>
          ) : ticketList.length ? (
            ticketList.map((t) => `${t.name} (${t.quantity})`).join(', ')
          ) : (
            'None yet'
          )}
        </Row>
        <Row label="Capacity">{event.max_registrations ?? (seats ? `${seats} (sum of tickets)` : 'Not set')}</Row>
        {event.description && <Row label="Description"><span className="whitespace-pre-line">{event.description}</span></Row>}
      </dl>

      {(event.status === 'draft' || event.status === 'unpublished') && (
        <section className="grid gap-2 rounded-lg border bg-background p-4">
          <h3 className="font-medium">Ready to publish?</h3>
          <ul className="grid gap-1.5 text-sm">
            {checks.map((c) => (
              <li key={c.label} className="flex items-center gap-2">
                {c.ok ? (
                  <CheckCircle2Icon aria-hidden className="size-4 text-emerald-600" />
                ) : (
                  <CircleIcon aria-hidden className="size-4 text-muted-foreground" />
                )}
                <span className={c.ok ? '' : 'text-muted-foreground'}>{c.label}</span>
                <span className="sr-only">{c.ok ? '(done)' : '(missing)'}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Nobody can see this event until it's published.{' '}
            <Link to={`/app/events/${event.id}/settings`} className="font-medium text-foreground underline underline-offset-4">
              Publish it from Settings
            </Link>
            .
          </p>
        </section>
      )}
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  )
}
