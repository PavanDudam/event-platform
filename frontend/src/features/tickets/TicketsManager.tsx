import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { createTicket, deleteTicket, listTickets, ticketsKey, updateTicket } from '@/api/events'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { EmptyState, ErrorBanner } from '@/components/common/States'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import type { TicketCategory, TicketInput } from '@/types/api'

/** Ticket category list + add/edit/delete/reorder. Used by the wizard now and the Tickets tab later. */
export function TicketsManager({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ticketsKey(eventId), queryFn: () => listTickets(eventId) })
  const [adding, setAdding] = useState(false)

  // Reorder = swap two rows, then renumber 0..n-1 and PATCH only the rows whose order changed.
  const move = useMutation({
    mutationFn: async ({ from, to }: { from: number; to: number }) => {
      const order = [...(query.data ?? [])]
      ;[order[from], order[to]] = [order[to], order[from]]
      await Promise.all(
        order.map((t, i) => (t.sort_order === i ? null : updateTicket(eventId, t.id, { sort_order: i }))),
      )
    },
    onError: (err) => toast.error(getErrorMessage(err)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ticketsKey(eventId) }),
  })

  if (query.isPending) {
    return (
      <div className="grid gap-3" role="status" aria-label="Loading ticket categories">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    )
  }
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => query.refetch()} />

  const tickets = query.data
  return (
    <div className="grid gap-3">
      {tickets.length === 0 && !adding && (
        <EmptyState
          title="No ticket categories yet"
          description="Add at least one, like “General” or “VIP”, with how many seats it has."
          action={
            <Button onClick={() => setAdding(true)}>
              <PlusIcon />
              Add ticket category
            </Button>
          }
        />
      )}
      {tickets.length > 0 && (
        <ul className="grid gap-3">
          {tickets.map((ticket, i) => (
            <li key={ticket.id}>
              <TicketRow
                eventId={eventId}
                ticket={ticket}
                canMoveUp={i > 0 && !move.isPending}
                canMoveDown={i < tickets.length - 1 && !move.isPending}
                onMove={(dir) => move.mutate({ from: i, to: i + dir })}
              />
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <TicketForm eventId={eventId} onDone={() => setAdding(false)} />
      ) : (
        tickets.length > 0 && (
          <Button variant="outline" className="justify-self-start" onClick={() => setAdding(true)}>
            <PlusIcon />
            Add ticket category
          </Button>
        )
      )}
    </div>
  )
}

interface TicketRowProps {
  eventId: string
  ticket: TicketCategory
  canMoveUp: boolean
  canMoveDown: boolean
  onMove: (dir: -1 | 1) => void
}

function TicketRow({ eventId, ticket, canMoveUp, canMoveDown, onMove }: TicketRowProps) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ticketsKey(eventId) })

  const remove = useMutation({
    mutationFn: () => deleteTicket(eventId, ticket.id),
    onSuccess: () => toast.success('Ticket category deleted.'),
    onError: (err) => toast.error(getErrorMessage(err)),
    onSettled: refresh,
  })

  if (editing) return <TicketForm eventId={eventId} ticket={ticket} onDone={() => setEditing(false)} />

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{ticket.name}</p>
        {ticket.description && <p className="text-sm text-muted-foreground">{ticket.description}</p>}
        <p className="text-sm text-muted-foreground">
          {ticket.quantity} seats · {ticket.registered} registered
        </p>
      </div>
      <div className="flex items-center gap-1">
        <Button size="icon-sm" variant="ghost" aria-label={`Move ${ticket.name} up`} disabled={!canMoveUp} onClick={() => onMove(-1)}>
          <ArrowUpIcon />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={`Move ${ticket.name} down`} disabled={!canMoveDown} onClick={() => onMove(1)}>
          <ArrowDownIcon />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${ticket.name}`} onClick={() => setEditing(true)}>
          <PencilIcon />
        </Button>
        <AlertDialog>
          <AlertDialogTriggerButton name={ticket.name} disabled={ticket.registered > 0 || remove.isPending} />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{ticket.name}”?</AlertDialogTitle>
              <AlertDialogDescription>This ticket category will be removed. This can't be undone.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  )
}

function AlertDialogTriggerButton({ name, disabled }: { name: string; disabled: boolean }) {
  // Categories with registrations can't be deleted (the server enforces it too).
  return (
    <AlertDialogTrigger
      render={
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`Delete ${name}`}
          title={disabled ? 'Has registrations, so it can’t be deleted' : undefined}
          disabled={disabled}
        />
      }
    >
      <Trash2Icon />
    </AlertDialogTrigger>
  )
}

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(80, 'At most 80 characters.'),
  quantity: z
    .string()
    .trim()
    .refine((v) => /^\d+$/.test(v) && Number(v) > 0, 'Enter a whole number above 0.'),
  description: z.string().trim().max(500, 'At most 500 characters.'),
})
type TicketFormValues = z.infer<typeof schema>

function TicketForm({ eventId, ticket, onDone }: { eventId: string; ticket?: TicketCategory; onDone: () => void }) {
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TicketFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: ticket?.name ?? '',
      quantity: ticket?.quantity.toString() ?? '',
      description: ticket?.description ?? '',
    },
  })

  const mutation = useMutation({
    mutationFn: (v: TicketFormValues) => {
      const input: TicketInput = { name: v.name, quantity: Number(v.quantity), description: v.description || null }
      return ticket ? updateTicket(eventId, ticket.id, input) : createTicket(eventId, input)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketsKey(eventId) })
      toast.success(ticket ? 'Ticket category saved.' : 'Ticket category added.')
      onDone()
    },
    onError: (err) => {
      const fields = getFieldErrors(err)
      for (const name of ['name', 'quantity', 'description'] as const) {
        if (fields[name]) setError(name, { message: fields[name] })
      }
      if (!Object.keys(fields).length) toast.error(getErrorMessage(err))
    },
  })

  const prefix = ticket ? `ticket-${ticket.id}` : 'new-ticket'
  const a11y = (name: keyof TicketFormValues) => ({
    'aria-invalid': !!errors[name],
    'aria-describedby': errors[name] ? `${prefix}-${name}-error` : undefined,
  })

  return (
    <form noValidate onSubmit={handleSubmit((v) => mutation.mutate(v))} className="grid gap-3 rounded-lg border bg-background p-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <FormField id={`${prefix}-name`} label="Category name" required error={errors.name?.message}>
          <Input id={`${prefix}-name`} placeholder="General" autoFocus {...a11y('name')} {...register('name')} />
        </FormField>
        <FormField
          id={`${prefix}-quantity`}
          label="Seats"
          required
          error={errors.quantity?.message}
          hint={ticket?.registered ? `At least ${ticket.registered}.` : undefined}
        >
          <Input id={`${prefix}-quantity`} type="number" min={Math.max(1, ticket?.registered ?? 1)} inputMode="numeric" {...a11y('quantity')} {...register('quantity')} />
        </FormField>
      </div>
      <FormField id={`${prefix}-description`} label="Description" error={errors.description?.message}>
        <Input id={`${prefix}-description`} placeholder="Optional, e.g. includes lunch" {...a11y('description')} {...register('description')} />
      </FormField>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner className="text-current" />}
          {ticket ? 'Save' : 'Add'}
        </Button>
      </div>
    </form>
  )
}
