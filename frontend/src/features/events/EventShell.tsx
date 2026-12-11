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
    </div>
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
