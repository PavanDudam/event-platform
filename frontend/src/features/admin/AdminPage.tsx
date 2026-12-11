import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOutIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import {
  adminTokenStorage,
  getPlatformStats,
  listAdminEvents,
  listAdminOrgs,
  setEventTakenDown,
  setOrgActive,
} from '@/api/admin'
import { getErrorMessage } from '@/api/client'
import { EmptyState, ErrorBanner } from '@/components/common/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EventStatusBadge } from '@/features/events/EventStatusBadge'

/** /admin — platform owner view: totals, every organization, every event (D66). */
export function AdminPage() {
  const navigate = useNavigate()
  if (!adminTokenStorage.get()) return <Navigate to="/admin/login" replace />

  const logOut = () => {
    adminTokenStorage.clear()
    navigate('/admin/login', { replace: true })
  }

  return (
    <div className="min-h-svh bg-muted/40">
      <header className="sticky top-0 z-10 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <span className="flex items-center gap-2 font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-6" />
            Eventful
          </span>
          <Badge variant="secondary">Admin</Badge>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={logOut}>
            <LogOutIcon />
            Log out
          </Button>
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Platform overview</h1>
        <Stats />
        <Orgs />
        <Events />
      </main>
    </div>
  )
}

function Stats() {
  const query = useQuery({ queryKey: ['admin', 'stats'], queryFn: getPlatformStats })
  if (query.isPending) return <Skeleton className="h-24" role="status" aria-label="Loading totals" />
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
  const s = query.data
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {[
        ['Organizations', s.organizations],
        ['Active organizations', s.active_organizations],
        ['Events', s.events],
        ['Registrations', s.registrations],
      ].map(([label, value]) => (
        <Card key={label} size="sm">
          <CardContent>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

/** One mutation shape for both toggles: refresh every admin query and toast the result. */
function useToggle(fn: (id: string, value: boolean) => Promise<unknown>, done: (value: boolean) => string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, value }: { id: string; value: boolean }) => fn(id, value),
    onSuccess: (_, { value }) => {
      queryClient.invalidateQueries({ queryKey: ['admin'] })
      toast.success(done(value))
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
}

function Orgs() {
  const query = useQuery({ queryKey: ['admin', 'orgs'], queryFn: listAdminOrgs })
  const toggle = useToggle(setOrgActive, (active) => (active ? 'Organization activated.' : 'Organization deactivated.'))
  return (
    <Section title="Organizations" query={query} empty="No organizations have signed up yet.">
      {(orgs) => (
        <Table head={['Organization', 'Events', 'Registrations', 'Status', '']}>
          {orgs.map((o) => (
            <tr key={o.id} className="border-t">
              <td className="py-2 pr-4">
                <p className="font-medium">{o.name}</p>
                <p className="text-muted-foreground">{o.email}</p>
              </td>
              <td className="py-2 pr-4 tabular-nums">{o.events}</td>
              <td className="py-2 pr-4 tabular-nums">{o.registrations}</td>
              <td className="py-2 pr-4">
                <Badge variant={o.is_active ? 'default' : 'destructive'}>{o.is_active ? 'Active' : 'Deactivated'}</Badge>
              </td>
              <td className="py-2 text-right">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate({ id: o.id, value: !o.is_active })}
                  aria-label={`${o.is_active ? 'Deactivate' : 'Activate'} ${o.name}`}
                >
                  {o.is_active ? 'Deactivate' : 'Activate'}
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  )
}

function Events() {
  const query = useQuery({ queryKey: ['admin', 'events'], queryFn: listAdminEvents })
  const toggle = useToggle(setEventTakenDown, (down) => (down ? 'Event taken down.' : 'Event restored.'))
  return (
    <Section title="Events" query={query} empty="No events have been created yet.">
      {(events) => (
        <Table head={['Event', 'Organization', 'Registrations', 'Status', '']}>
          {events.map((e) => (
            <tr key={e.id} className="border-t">
              <td className="py-2 pr-4">
                <p className="font-medium">{e.name}</p>
                <p className="text-muted-foreground">/event/{e.slug}</p>
              </td>
              <td className="py-2 pr-4">{e.org_name}</td>
              <td className="py-2 pr-4 tabular-nums">{e.registrations}</td>
              <td className="py-2 pr-4">
                {e.is_taken_down ? <Badge variant="destructive">Taken down</Badge> : <EventStatusBadge status={e.status} />}
              </td>
              <td className="py-2 text-right">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate({ id: e.id, value: !e.is_taken_down })}
                  aria-label={`${e.is_taken_down ? 'Restore' : 'Take down'} ${e.name}`}
                >
                  {e.is_taken_down ? 'Restore' : 'Take down'}
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  )
}

function Section<T>({
  title,
  query,
  empty,
  children,
}: {
  title: string
  query: { isPending: boolean; isError: boolean; error: unknown; data?: T[]; refetch: () => unknown }
  empty: string
  children: (items: T[]) => ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-32" role="status" aria-label={`Loading ${title.toLowerCase()}`} />
        ) : query.isError ? (
          <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
        ) : query.data!.length === 0 ? (
          <EmptyState title={empty} />
        ) : (
          children(query.data!)
        )}
      </CardContent>
    </Card>
  )
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    // Wide tables scroll inside the card on phones instead of pushing the page sideways.
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="pb-2 pr-4 font-medium">
                {h ? h : <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
