import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CalendarIcon, MapPinIcon, MonitorIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { listEvents, type EventListParams } from '@/api/events'
import { EmptyState, ErrorBanner } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { formatEventTime } from '@/lib/datetime'
import type { EventStatus, OrgEvent } from '@/types/api'

import { EventStatusBadge } from './EventStatusBadge'

const PAGE_SIZE = 12

export function EventsListPage() {
  // Filters live in the URL, so back/refresh keep them.
  const [params, setParams] = useSearchParams()
  const filters: EventListParams = {
    status: (params.get('status') as EventStatus) || undefined,
    when: (params.get('when') as 'upcoming' | 'past') || undefined,
    q: params.get('q') || undefined,
    page: Number(params.get('page')) || 1,
    page_size: PAGE_SIZE,
  }

  function setFilter(key: string, value: string | undefined) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        if (key !== 'page') next.delete('page')
        return next
      },
      { replace: true },
    )
  }

  // Debounce typing so every keystroke isn't a request.
  const [search, setSearch] = useState(filters.q ?? '')
  useEffect(() => {
    const timer = setTimeout(() => {
      if ((filters.q ?? '') !== search.trim()) setFilter('q', search.trim() || undefined)
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run when the typed text changes
  }, [search])

  const query = useQuery({
    queryKey: ['events', 'list', filters],
    queryFn: () => listEvents(filters),
    placeholderData: keepPreviousData,
  })
  const data = query.data
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const hasFilters = !!(filters.status || filters.when || filters.q)

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Events</h1>
          <p className="text-muted-foreground">Create, edit and track your events.</p>
        </div>
        <Button nativeButton={false} render={<Link to="/app/events/new" />}>
          <PlusIcon />
          Create event
        </Button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search by name"
            aria-label="Search events by name"
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="Filter by status"
          className="w-full sm:w-40"
          value={filters.status ?? ''}
          onChange={(e) => setFilter('status', e.target.value || undefined)}
        >
          <NativeSelectOption value="">All statuses</NativeSelectOption>
          <NativeSelectOption value="draft">Draft</NativeSelectOption>
          <NativeSelectOption value="published">Published</NativeSelectOption>
          <NativeSelectOption value="unpublished">Unpublished</NativeSelectOption>
          <NativeSelectOption value="cancelled">Cancelled</NativeSelectOption>
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by date"
          className="w-full sm:w-40"
          value={filters.when ?? ''}
          onChange={(e) => setFilter('when', e.target.value || undefined)}
        >
          <NativeSelectOption value="">Any time</NativeSelectOption>
          <NativeSelectOption value="upcoming">Upcoming</NativeSelectOption>
          <NativeSelectOption value="past">Past</NativeSelectOption>
        </NativeSelect>
      </div>

      {query.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading events">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-56 rounded-xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
      ) : data!.items.length === 0 ? (
        hasFilters ? (
          <EmptyState title="No events match these filters" description="Try a different search or clear the filters." />
        ) : (
          <EmptyState
            title="No events yet"
            description="Create your first event to start collecting registrations."
            action={
              <Button nativeButton={false} render={<Link to="/app/events/new" />}>
                <PlusIcon />
                Create event
              </Button>
            }
          />
        )
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data!.items.map((event) => (
              <li key={event.id}>
                <EventCard event={event} />
              </li>
            ))}
          </ul>
          {totalPages > 1 && (
            <nav className="flex items-center justify-center gap-3" aria-label="Pagination">
              <Button
                variant="outline"
                size="sm"
                disabled={filters.page === 1}
                onClick={() => setFilter('page', String(filters.page! - 1))}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {filters.page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={filters.page! >= totalPages}
                onClick={() => setFilter('page', String(filters.page! + 1))}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}

function EventCard({ event }: { event: OrgEvent }) {
  return (
    <Link
      to={`/app/events/${event.id}`}
      className="flex h-full flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 transition hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {event.banner_url ? (
        <img src={event.banner_url} alt="" className="aspect-[3/1] w-full object-cover" />
      ) : (
        <div className="aspect-[3/1] w-full bg-gradient-to-br from-primary/15 to-primary/5" aria-hidden />
      )}
      <div className="grid gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="line-clamp-2 font-medium">{event.name}</h2>
          <EventStatusBadge status={event.status} endsAt={event.ends_at} />
        </div>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarIcon aria-hidden className="size-4 shrink-0" />
          {event.starts_at ? formatEventTime(event.starts_at, event.timezone) : 'Date not set'}
        </p>
        <p className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">
          {event.mode === 'online' ? (
            <>
              <MonitorIcon aria-hidden className="size-4 shrink-0" /> Online
            </>
          ) : (
            <>
              <MapPinIcon aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{event.venue || 'Venue not set'}</span>
            </>
          )}
        </p>
      </div>
    </Link>
  )
}
