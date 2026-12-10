import { useQuery } from '@tanstack/react-query'
import { ArrowLeftIcon, CheckIcon } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { getEvent, listTickets, ticketsKey } from '@/api/events'
import { ErrorBanner } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { TicketsManager } from '@/features/tickets/TicketsManager'
import { cn } from '@/lib/utils'

import { DetailsStep } from './DetailsStep'
import { MediaStep } from './MediaStep'
import { ReviewStep } from './ReviewStep'

const STEPS = [
  { key: 'details', label: 'Details' },
  { key: 'media', label: 'Media' },
  { key: 'tickets', label: 'Tickets' },
  { key: 'review', label: 'Review' },
] as const
type StepKey = (typeof STEPS)[number]['key']

/**
 * /app/events/new           -> step 1 only; submitting creates the draft (POST /events)
 * /app/events/:id/setup     -> all steps edit that draft; ?step= keeps the step across refreshes
 */
export function EventWizardPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const requested = params.get('step') as StepKey | null
  const step: StepKey = id && STEPS.some((s) => s.key === requested) ? requested! : 'details'
  const index = STEPS.findIndex((s) => s.key === step)

  const eventQuery = useQuery({ queryKey: ['events', id], queryFn: () => getEvent(id!), enabled: !!id })
  const ticketsQuery = useQuery({ queryKey: ticketsKey(id ?? ''), queryFn: () => listTickets(id!), enabled: !!id })
  const event = eventQuery.data

  const goTo = (key: StepKey) => {
    setParams({ step: key })
    window.scrollTo({ top: 0 })
  }

  let body
  if (id && eventQuery.isPending) {
    body = (
      <div className="grid gap-4" role="status" aria-label="Loading event">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-40" />
      </div>
    )
  } else if (id && eventQuery.isError) {
    body = <ErrorBanner error={eventQuery.error} onRetry={() => eventQuery.refetch()} />
  } else if (step === 'details') {
    body = (
      <DetailsStep
        key={event?.id ?? 'new'}
        event={event}
        onSaved={(saved, created) => {
          if (!created) return goTo('media')
          navigate(`/app/events/${saved.id}/setup?step=media`, { replace: true })
          window.scrollTo({ top: 0 })
        }}
      />
    )
  } else if (event) {
    const hasTickets = (ticketsQuery.data?.length ?? 0) > 0
    body = (
      <div className="grid gap-6">
        {step === 'media' && <MediaStep event={event} />}
        {step === 'tickets' && <TicketsManager eventId={event.id} />}
        {step === 'review' && <ReviewStep event={event} />}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <Button variant="outline" onClick={() => goTo(STEPS[index - 1].key)}>
            Back
          </Button>
          {step === 'review' ? (
            <Button nativeButton={false} render={<Link to={`/app/events/${event.id}`} />}>Finish</Button>
          ) : (
            <div className="flex items-center gap-3">
              {step === 'tickets' && !hasTickets && (
                <span className="text-sm text-muted-foreground">Add a category to continue.</span>
              )}
              <Button disabled={step === 'tickets' && !hasTickets} onClick={() => goTo(STEPS[index + 1].key)}>
                {step === 'media' && !event.banner_url && !event.logo_url ? 'Skip for now' : 'Continue'}
              </Button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <div className="grid gap-2">
        <Link to="/app/events" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          Events
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{event ? event.name : 'Create event'}</h1>
      </div>

      <nav aria-label="Setup steps">
        <ol className="grid grid-cols-4 gap-2">
          {STEPS.map((s, i) => {
            const done = i < index
            const current = i === index
            // Later steps need the draft to exist; tickets must exist before review.
            const reachable = !!event && (s.key !== 'review' || (ticketsQuery.data?.length ?? 0) > 0)
            return (
              <li key={s.key}>
                <button
                  type="button"
                  disabled={!reachable || current}
                  onClick={() => goTo(s.key)}
                  aria-current={current ? 'step' : undefined}
                  className="group flex w-full flex-col items-start gap-1.5 text-left disabled:cursor-default"
                >
                  <span className={cn('h-1 w-full rounded-full bg-muted', (done || current) && 'bg-primary')} />
                  <span
                    className={cn(
                      'flex items-center gap-1 text-xs font-medium text-muted-foreground sm:text-sm',
                      current && 'text-foreground',
                      reachable && !current && 'group-hover:text-foreground',
                    )}
                  >
                    {done && <CheckIcon aria-hidden className="size-3.5" />}
                    <span className="hidden sm:inline">{i + 1}. </span>
                    {s.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <Card>
        <CardContent>{body}</CardContent>
      </Card>
    </div>
  )
}
