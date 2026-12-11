import { useQuery } from '@tanstack/react-query'
import { ArrowLeftIcon, CopyIcon, EyeIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { getEvent, getEventStats, statsKey } from '@/api/events'
import { ErrorBanner } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { TicketsManager } from '@/features/tickets/TicketsManager'
import { cn } from '@/lib/utils'
import type { EventStats } from '@/types/api'

import { EventStatusBadge } from './EventStatusBadge'
import { useEvent } from './useEvent'
import { DetailsStep } from './wizard/DetailsStep'
import { MediaStep } from './wizard/MediaStep'
import { ReviewStep } from './wizard/ReviewStep'

const TABS = [
  { to: '', label: 'Overview', end: true },
  { to: 'details', label: 'Details' },
  { to: 'page', label: 'Page' },
  { to: 'form', label: 'Form' },
  { to: 'tickets', label: 'Tickets' },
  { to: 'participants', label: 'Participants' },
  { to: 'settings', label: 'Settings' },
]

/** /app/events/:id — loads the event once; tabs read it with useEvent(). */
export function EventShell() {
  const { id } = useParams()
  const query = useQuery({ queryKey: ['events', id], queryFn: () => getEvent(id!) })
  const event = query.data

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Link to="/app/events" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          Events
        </Link>
        {query.isPending ? (
          <Skeleton className="h-8 w-1/2" />
        ) : event ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{event.name}</h1>
              <EventStatusBadge status={event.status} endsAt={event.ends_at} />
            </div>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link to={`/app/events/${event.id}/preview`} target="_blank" rel="noopener" />}
            >
              <EyeIcon />
              Preview
            </Button>
          </div>
        ) : null}
      </div>

      {query.isError ? (
        <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          <nav aria-label="Event sections" className="-mx-4 overflow-x-auto px-4">
            <ul className="flex min-w-max gap-1 border-b">
              {TABS.map((tab) => (
                <li key={tab.label}>
                  <NavLink
                    to={tab.to}
                    end={tab.end}
                    className={({ isActive }) =>
                      cn(
                        '-mb-px block border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground',
                        isActive && 'border-primary font-medium text-foreground',
                      )
                    }
                  >
                    {tab.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          {event ? (
            <Outlet context={event} />
          ) : (
            <Skeleton className="h-64" role="status" aria-label="Loading event" />
          )}
        </>
      )}
    </div>
  )
}

export function OverviewTab() {
  const event = useEvent()
  return (
    <div className="grid gap-6">
      {event.status === 'published' && <PublicLink slug={event.slug} />}
      <EventStatsPanel eventId={event.id} />
      <Card>
        <CardContent>
          <ReviewStep event={event} />
        </CardContent>
      </Card>
    </div>
  )
}

function PublicLink({ slug }: { slug: string }) {
  const url = `${window.location.origin}/event/${slug}`
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/50 px-4 py-3 text-sm">
      <span className="text-muted-foreground">Public page:</span>
      <a href={url} target="_blank" rel="noopener" className="min-w-0 truncate font-medium underline-offset-4 hover:underline">
        {url}
      </a>
      <Button
        size="sm"
        variant="outline"
        className="ml-auto"
        onClick={() => navigator.clipboard.writeText(url).then(() => toast.success('Link copied.'), () => toast.error('Could not copy.'))}
      >
        <CopyIcon />
        Copy link
      </Button>
    </div>
  )
}

function EventStatsPanel({ eventId }: { eventId: string }) {
  const query = useQuery({ queryKey: statsKey(eventId), queryFn: () => getEventStats(eventId) })
  if (query.isPending) return <Skeleton className="h-32" role="status" aria-label="Loading stats" />
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
  const s = query.data
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-3 gap-3">
        {[
          ['Registered', s.registered],
          ['Capacity', s.capacity],
          ['Remaining', s.remaining],
        ].map(([label, value]) => (
          <Card key={label} size="sm">
            <CardContent>
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {s.categories.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>By ticket</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {s.categories.map((c) => (
              <div key={c.id} className="grid gap-1 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {c.registered} / {c.quantity} · {c.remaining} left
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${c.name} filled`} aria-valuenow={c.registered} aria-valuemin={0} aria-valuemax={c.quantity}>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (c.registered / c.quantity) * 100)}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {s.daily.length > 0 && <DailyChart daily={s.daily} />}
    </div>
  )
}

const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const dayLabel = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`))

/** Registrations per day as plain bars: no chart library for one small chart (D65). */
function DailyChart({ daily }: { daily: EventStats['daily'] }) {
  const max = Math.max(...daily.map((d) => d.count))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Registrations over time</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        {/* mt-8 leaves room for the label above the tallest bar: the card clips overflow. */}
        <div className="mt-8 flex h-40 items-end gap-1" role="list" aria-label="Registrations per day">
          {daily.map((d, i) => {
            const label = `${dayLabel(d.date)}: ${d.count} ${d.count === 1 ? 'registration' : 'registrations'}`
            // Edge labels anchor inward so they don't spill out of the card.
            const align = i < daily.length / 3 ? 'left-0' : i >= (daily.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'
            return (
              <div
                key={d.date}
                role="listitem"
                tabIndex={0}
                aria-label={label}
                className="group flex h-full min-w-0 flex-1 flex-col justify-end rounded-sm outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div
                  className="relative rounded-t-md bg-indigo-500/85 transition-colors group-hover:bg-indigo-600 group-focus-visible:bg-indigo-600 dark:bg-indigo-400/85 dark:group-hover:bg-indigo-300"
                  style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 3 : 0 }}
                >
                  <span
                    className={cn(
                      'pointer-events-none absolute bottom-full z-10 mb-1.5 hidden whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background shadow-sm group-hover:block group-focus-visible:block',
                      align,
                    )}
                  >
                    {label}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>{dayLabel(daily[0].date)}</span>
          <span>Peak {max} a day</span>
          <span>{dayLabel(daily[daily.length - 1].date)}</span>
        </div>
      </CardContent>
    </Card>
  )
}

export function DetailsTab() {
  const event = useEvent()
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Event details</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailsStep event={event} submitLabel="Save changes" onSaved={() => toast.success('Details saved.')} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Images</CardTitle>
        </CardHeader>
        <CardContent>
          <MediaStep event={event} />
        </CardContent>
      </Card>
    </div>
  )
}

export function TicketsTab() {
  const event = useEvent()
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ticket categories</CardTitle>
      </CardHeader>
      <CardContent>
        <TicketsManager eventId={event.id} />
      </CardContent>
    </Card>
  )
}
