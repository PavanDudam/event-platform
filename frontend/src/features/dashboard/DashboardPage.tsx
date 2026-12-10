import { useQuery } from '@tanstack/react-query'
import { PlusIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

import { getDashboardSummary } from '@/api/events'
import { useAuth } from '@/auth/AuthContext'
import { EmptyState, ErrorBanner } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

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
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['Total events', s!.total_events, '/app/events'],
              ['Active', s!.active_events, '/app/events?status=published&when=upcoming'],
              ['Upcoming', s!.upcoming_events, '/app/events?when=upcoming'],
              ['Past', s!.past_events, '/app/events?when=past'],
              ['Registrations', s!.total_registrations, null],
            ].map(([label, value, to]) => {
              const body = (
                <CardContent>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{value}</p>
                </CardContent>
              )
              return (
                // Registrations has no link and is the 5th card: full width on phones so it doesn't sit alone.
                <Card key={label as string} size="sm" className={to ? 'transition hover:ring-foreground/25' : 'col-span-2 md:col-span-1'}>
                  {to ? <Link to={to as string}>{body}</Link> : body}
                </Card>
              )
            })}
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
                        <Link to={`/app/events/${r.event_id}/participants`} className="hover:text-foreground hover:underline">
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
