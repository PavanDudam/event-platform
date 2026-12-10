import { useQuery } from '@tanstack/react-query'
import { ArrowLeftIcon, EyeIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { getEvent } from '@/api/events'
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

// Participants and Settings tabs arrive with block 5.
const TABS = [
  { to: '', label: 'Overview', end: true },
  { to: 'details', label: 'Details' },
  { to: 'page', label: 'Page' },
  { to: 'form', label: 'Form' },
  { to: 'tickets', label: 'Tickets' },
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
              <EventStatusBadge status={event.status} />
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
    <Card>
      <CardContent>
        <ReviewStep event={event} />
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
