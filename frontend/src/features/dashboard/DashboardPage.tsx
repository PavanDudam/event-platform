import { useQuery } from '@tanstack/react-query'
import { AlertTriangleIcon, PlusIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

import { getDashboardSummary } from '@/api/events'
import { useAuth } from '@/auth/AuthContext'
import { EmptyState, ErrorBanner } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EventStatusBadge } from '@/features/events/EventStatusBadge'
import { formatEventTime } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import type { EventBrief } from '@/types/api'

export function DashboardPage() {
  const { org } = useAuth()
  const query = useQuery({ queryKey: ['dashboard'], queryFn: getDashboardSummary })
  const s = query.data

  const createButton = (
    <Button nativeButton={false} render={<Link to="/app/events/new" />}>
      <PlusIcon />
      Create event
    </Button>
  )

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome, {org?.name}</h1>
          <p className="text-muted-foreground">Here's what's happening with your events.</p>
        </div>
        {createButton}
      </div>

      {query.isPending ? (
        <div className="grid gap-4" role="status" aria-label="Loading dashboard">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
      ) : query.isError ? (
        <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
      ) : s!.total_events === 0 ? (
        <EmptyState title="No events yet" description="Create your first event to start collecting registrations." action={createButton} />
      ) : (
        <>
          {s!.unpublished_soon.length > 0 && <UnpublishedSoon events={s!.unpublished_soon} />}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['Total events', s!.total_events, '/app/events'],
              ['Live', s!.live_events, '/app/events?status=published&when=upcoming'],
              ['Not live yet', s!.not_live_events, null],
              ['Ended', s!.ended_events, '/app/events?when=past'],
              ['Registrations', s!.total_registrations, null],
            ].map(([label, value, to]) => {
              const body = (
                <CardContent>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{value}</p>
                </CardContent>
              )
              return (
                // Registrations is the 5th card: full width on phones so it doesn't sit alone.
                // "Not live yet" has no link: no list filter means "not ended and not published" (D63).
                <Card
                  key={label as string}
                  size="sm"
                  className={cn(to && 'transition hover:ring-foreground/25', label === 'Registrations' && 'col-span-2 md:col-span-1')}
                >
                  {to ? <Link to={to as string}>{body}</Link> : body}
                </Card>
              )
            })}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <EventList title="Upcoming" events={s!.upcoming} empty="Nothing coming up." more="/app/events?when=upcoming" />
            <EventList title="Past" events={s!.past} empty="No past events yet." more="/app/events?when=past" />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Recent registrations</CardTitle>
            </CardHeader>
            <CardContent>
              {s!.recent_registrations.length === 0 ? (
                <p className="text-sm text-muted-foreground">No registrations yet. Publish an event and share its link.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {s!.recent_registrations.map((r) => (
                    <li key={r.reg_code} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-2">
                      <span>
                        <span className="font-medium">{r.full_name}</span>
                        <span className="text-muted-foreground"> · {r.category_name}</span>
                      </span>
                      <span className="text-muted-foreground">
                        <Link to={`/app/events/${r.event_id}/participants`} className="font-medium text-primary underline-offset-4 hover:underline">
                          {r.event_name}
                        </Link>
                        {' · '}
                        {new Date(r.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

function EventList({ title, events, empty, more }: { title: string; events: EventBrief[]; empty: string; more: string }) {
  return (
    <Card>
      <CardHeader className="flex items-center justify-between">
        <CardTitle>{title}</CardTitle>
        <Link to={more} className="text-sm text-primary underline-offset-4 hover:underline">
          View all
        </Link>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="-mx-2 grid text-sm">
            {events.map((e) => (
              <li key={e.id}>
                <Link to={`/app/events/${e.id}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md px-2 py-2 hover:bg-muted">
                  <span className="min-w-0 truncate font-medium">{e.name}</span>
                  <span className="flex items-center gap-2 text-muted-foreground">
                    {e.starts_at ? formatEventTime(e.starts_at, e.timezone) : 'No date yet'}
                    <EventStatusBadge status={e.status} endsAt={e.ends_at} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** Drafts and unpublished events starting within 7 days: a nudge in case the organizer forgot to publish (D64). */
function UnpublishedSoon({ events }: { events: EventBrief[] }) {
  const n = events.length
  return (
    <div role="status" className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="grid min-w-0 gap-1">
        <p className="font-medium">
          {n === 1 ? '1 event starts' : `${n} events start`} within a week but {n === 1 ? "isn't" : "aren't"} published yet
        </p>
        <ul className="grid gap-0.5">
          {events.map((e) => (
            <li key={e.id}>
              <Link to={`/app/events/${e.id}/settings`} className="font-medium underline underline-offset-4">
                {e.name}
              </Link>
              {' · '}
              {formatEventTime(e.starts_at!, e.timezone)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
