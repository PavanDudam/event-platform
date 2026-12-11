import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { changeEventStatus, deleteEvent } from '@/api/events'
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isEnded, isPast } from '@/lib/datetime'
import type { LifecycleAction, OrgEvent } from '@/types/api'

import { useEvent } from './useEvent'

const DONE: Record<LifecycleAction, string> = {
  publish: 'Event published.',
  unpublish: 'Event unpublished.',
  'close-registrations': 'Registrations closed.',
  'reopen-registrations': 'Registrations reopened.',
  cancel: 'Event cancelled.',
}

/** /app/events/:id/settings — status changes and delete. The server enforces which moves are allowed. */
export function SettingsTab() {
  const event = useEvent()
  const queryClient = useQueryClient()
  const [problems, setProblems] = useState<string[]>([])

  const action = useMutation({
    mutationFn: (a: LifecycleAction) => changeEventStatus(event.id, a),
    onSuccess: (updated, a) => {
      setProblems([])
      queryClient.setQueryData(['events', event.id], updated)
      queryClient.invalidateQueries({ queryKey: ['events'] })
      toast.success(DONE[a])
    },
    onError: (error) => {
      // Publish pre-checks come back as one message per problem.
      setProblems(Object.values(getFieldErrors(error)))
      toast.error(getErrorMessage(error))
    },
  })
  const busy = action.isPending
  const run = (a: LifecycleAction) => action.mutate(a)
  // The server refuses close, reopen and cancel once the event is over (EVENT_ENDED).
  const over = isPast(event.ends_at)

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Status</CardTitle>
          <CardDescription>{isEnded(event) ? ENDED_HELP : STATUS_HELP[event.status]}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {problems.length > 0 && (
            <div role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <p className="font-medium">Fix these before publishing:</p>
              <ul className="mt-1 list-disc pl-5">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(event.status === 'draft' || event.status === 'unpublished') && (
              <Button disabled={busy} onClick={() => run('publish')}>
                Publish
              </Button>
            )}
            {event.status === 'published' && !over &&
              (event.registrations_closed ? (
                <Button disabled={busy} onClick={() => run('reopen-registrations')}>
                  Reopen registrations
                </Button>
              ) : (
                <Button variant="outline" disabled={busy} onClick={() => run('close-registrations')}>
                  Close registrations
                </Button>
              ))}
            {event.status === 'published' && (
              <Button variant="outline" disabled={busy} onClick={() => run('unpublish')}>
                Unpublish
              </Button>
            )}
            {(event.status === 'published' || event.status === 'unpublished') && !over && (
              <ConfirmButton
                label="Cancel event"
                title={`Cancel “${event.name}”?`}
                description="The public page will say the event is cancelled and registration stops. Registrations are kept and every participant gets a cancellation email. This can't be undone."
                confirmLabel="Cancel event"
                disabled={busy}
                onConfirm={() => run('cancel')}
              />
            )}
          </div>
        </CardContent>
      </Card>
      <DeleteCard event={event} />
    </div>
  )
}

const ENDED_HELP = 'This event has ended. Its page stays up with registration closed; unpublish it to hide the page.'

const STATUS_HELP: Record<OrgEvent['status'], string> = {
  draft: 'Only you can see this event. Publish it to open the public page and registration.',
  published: 'The public page is live. Unpublish to hide it, or close registrations to keep the page but stop sign-ups.',
  unpublished: 'The public page is hidden. Publish again to bring it back.',
  cancelled: 'This event is cancelled. Its page shows a cancellation notice and registration is closed.',
}

function ConfirmButton(props: {
  label: string
  title: string
  description: string
  confirmLabel: string
  disabled?: boolean
  onConfirm: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" disabled={props.disabled} />}>{props.label}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={props.onConfirm}>
            {props.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteCard({ event }: { event: OrgEvent }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [typed, setTyped] = useState('')

  const remove = useMutation({
    mutationFn: () => deleteEvent(event.id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['events', event.id] })
      queryClient.invalidateQueries({ queryKey: ['events'] })
      toast.success('Event deleted.')
      navigate('/app/events', { replace: true })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  return (
    <Card className="ring-destructive/30">
      <CardHeader>
        <CardTitle>Delete event</CardTitle>
        <CardDescription>Removes the event, its tickets and all registrations for good.</CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog onOpenChange={() => setTyped('')}>
          <AlertDialogTrigger render={<Button variant="destructive" disabled={remove.isPending} />}>Delete event</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{event.name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                All tickets and registrations go with it. This can't be undone. Type the event name to confirm.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="confirm-name" className="sr-only">
                Event name
              </Label>
              <Input id="confirm-name" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={event.name} />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={typed.trim() !== event.name} onClick={() => remove.mutate()}>
                Delete forever
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  )
}
