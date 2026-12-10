import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { DownloadIcon, SearchIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { getErrorMessage } from '@/api/client'
import {
  exportParticipants,
  formKey,
  getForm,
  getParticipant,
  listParticipants,
  listTickets,
  participantsKey,
  ticketsKey,
} from '@/api/events'
import { Spinner } from '@/components/common/Spinner'
import { EmptyState, ErrorBanner } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { useEvent } from '@/features/events/useEvent'
import { formatEventTime } from '@/lib/datetime'
import type { Participant, ParticipantFilters } from '@/types/api'

const PAGE_SIZE = 20

/** /app/events/:id/participants — search, filter, detail and CSV export. */
export function ParticipantsTab() {
  const event = useEvent()
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<ParticipantFilters>({})
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const update = (patch: ParticipantFilters) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(1)
  }

  // Debounce typing so every keystroke isn't a request.
  useEffect(() => {
    const timer = setTimeout(() => {
      if ((filters.search ?? '') !== search.trim()) update({ search: search.trim() || undefined })
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run when the typed text changes
  }, [search])

  const tickets = useQuery({ queryKey: ticketsKey(event.id), queryFn: () => listTickets(event.id) })
  const query = useQuery({
    queryKey: [...participantsKey(event.id), filters, page],
    queryFn: () => listParticipants(event.id, { ...filters, page, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  })
  const data = query.data
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const hasFilters = Object.values(filters).some(Boolean)

  async function onExport() {
    setExporting(true)
    try {
      await exportParticipants(event.id, event.slug, filters)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-2 md:grid-cols-[1fr_auto_auto_auto_auto] md:items-end">
        <div className="relative">
          <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search name, email or phone"
            aria-label="Search participants"
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="Filter by ticket"
          className="w-full md:w-40"
          value={filters.category_id ?? ''}
          onChange={(e) => update({ category_id: e.target.value || undefined })}
        >
          <NativeSelectOption value="">All tickets</NativeSelectOption>
          {tickets.data?.map((t) => (
            <NativeSelectOption key={t.id} value={t.id}>
              {t.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <div className="grid gap-1">
          <Label htmlFor="from" className="text-xs text-muted-foreground">
            From
          </Label>
          <Input id="from" type="date" value={filters.from ?? ''} onChange={(e) => update({ from: e.target.value || undefined })} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="to" className="text-xs text-muted-foreground">
            To
          </Label>
          <Input id="to" type="date" value={filters.to ?? ''} onChange={(e) => update({ to: e.target.value || undefined })} />
        </div>
        <Button variant="outline" disabled={exporting || !data?.total} onClick={onExport}>
          {exporting ? <Spinner className="text-current" /> : <DownloadIcon />}
          Export CSV
        </Button>
      </div>

      {query.isPending ? (
        <Skeleton className="h-64" role="status" aria-label="Loading participants" />
      ) : query.isError ? (
        <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
      ) : data!.items.length === 0 ? (
        hasFilters ? (
          <EmptyState title="No participants match these filters" description="Try a different search or clear the filters." />
        ) : (
          <EmptyState
            title="No registrations yet"
            description={
              event.status === 'published'
                ? 'Share the public page to start collecting registrations.'
                : 'Publish the event from the Settings tab to open registration.'
            }
          />
        )
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {data!.total} participant{data!.total === 1 ? '' : 's'}
          </p>
          {/* Table on wider screens, cards on phones. */}
          <div className="hidden overflow-x-auto rounded-xl ring-1 ring-foreground/10 md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  {['Name', 'Email', 'Phone', 'Ticket', 'Registered', 'ID'].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data!.items.map((p) => (
                  <tr key={p.id} className="border-t hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <button type="button" className="font-medium underline-offset-4 hover:underline" onClick={() => setOpenId(p.id)}>
                        {p.full_name}
                      </button>
                    </td>
                    <td className="px-3 py-2">{p.email}</td>
                    <td className="px-3 py-2">{p.phone ?? '—'}</td>
                    <td className="px-3 py-2">{p.category_name}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatEventTime(p.created_at, event.timezone)}</td>
                    <td className="px-3 py-2 font-mono text-xs">{p.reg_code}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="grid gap-2 md:hidden">
            {data!.items.map((p) => (
              <li key={p.id}>
                <ParticipantCard participant={p} timezone={event.timezone} onOpen={() => setOpenId(p.id)} />
              </li>
            ))}
          </ul>
          {totalPages > 1 && (
            <nav className="flex items-center justify-center gap-3" aria-label="Pagination">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </nav>
          )}
        </>
      )}

      <ParticipantDialog eventId={event.id} timezone={event.timezone} id={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}

function ParticipantCard({ participant: p, timezone, onOpen }: { participant: Participant; timezone: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="grid w-full gap-0.5 rounded-xl p-3 text-left text-sm ring-1 ring-foreground/10 hover:bg-muted/30">
      <span className="flex justify-between gap-2">
        <span className="font-medium">{p.full_name}</span>
        <span className="text-muted-foreground">{p.category_name}</span>
      </span>
      <span className="truncate text-muted-foreground">{p.email}</span>
      <span className="text-xs text-muted-foreground">{formatEventTime(p.created_at, timezone)}</span>
    </button>
  )
}

function ParticipantDialog({ eventId, timezone, id, onClose }: { eventId: string; timezone: string; id: string | null; onClose: () => void }) {
  const detail = useQuery({
    queryKey: [...participantsKey(eventId), 'detail', id],
    queryFn: () => getParticipant(eventId, id!),
    enabled: !!id,
  })
  const form = useQuery({ queryKey: formKey(eventId), queryFn: () => getForm(eventId), enabled: !!id })
  const fields = form.data?.fields ?? []
  const labels = Object.fromEntries(fields.map((f) => [f.key, f.label]))
  const p = detail.data
  // Form order first; answers to removed fields (not in the form any more) go last.
  const position = (key: string) => (key in labels ? fields.findIndex((f) => f.key === key) : fields.length)
  const answers = p ? Object.entries(p.answers).sort(([a], [b]) => position(a) - position(b)) : []

  return (
    <Dialog open={!!id} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{p?.full_name ?? 'Participant'}</DialogTitle>
          {p && <DialogDescription>Registration {p.reg_code}</DialogDescription>}
        </DialogHeader>
        {detail.isPending ? (
          <Skeleton className="h-40" role="status" aria-label="Loading participant" />
        ) : detail.isError ? (
          <ErrorBanner error={detail.error} onRetry={() => detail.refetch()} />
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Ticket</dt>
            <dd>{p!.category_name}</dd>
            <dt className="text-muted-foreground">Registered</dt>
            <dd>{formatEventTime(p!.created_at, timezone)}</dd>
            {answers.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-muted-foreground">{labels[key] ?? key}</dt>
                <dd className="break-words">{Array.isArray(value) ? value.join(', ') : String(value)}</dd>
              </div>
            ))}
          </dl>
        )}
      </DialogContent>
    </Dialog>
  )
}
