import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { confirmationKey, getPublicEvent, publicEventKey, registerForEvent } from '@/api/public'
import { NotFoundPage } from '@/components/common/NotFoundPage'
import { FullPageSpinner } from '@/components/common/Spinner'
import { ErrorBanner } from '@/components/common/States'
import { EventPageRenderer } from '@/components/event-page/EventPageRenderer'
import type { RegistrationInput } from '@/components/event-page/RegistrationForm'

/** /event/:slug — the public landing page and registration form. No account needed. */
export function PublicEventPage() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [serverErrors, setServerErrors] = useState<Record<string, string>>()

  // Seat counts go stale while visitors fill the form; capacity is still enforced at submit (no seat holds).
  const query = useQuery({
    queryKey: publicEventKey(slug!),
    queryFn: () => getPublicEvent(slug!),
    refetchInterval: 30_000,
  })

  const mutation = useMutation({
    mutationFn: (input: RegistrationInput) => registerForEvent(slug!, input),
    onSuccess: (confirmation) => {
      queryClient.setQueryData(confirmationKey(confirmation.reg_code), confirmation)
      navigate(`/registration/${confirmation.reg_code}`)
    },
    onError: (error) => {
      // Answers stay in the form; only the errors and seat counts change.
      setServerErrors(getFieldErrors(error))
      toast.error(getErrorMessage(error))
      if (error instanceof AxiosError && error.response?.status === 409) query.refetch()
    },
  })

  if (query.isPending) return <FullPageSpinner />
  if (query.isError) {
    if (query.error instanceof AxiosError && query.error.response?.status === 404) return <NotFoundPage />
    return (
      <main className="mx-auto max-w-xl p-6">
        <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
      </main>
    )
  }
  return (
    <main className="min-h-svh">
      <title>{query.data.name}</title>
      <EventPageRenderer
        event={query.data}
        onRegister={(input) => mutation.mutate(input)}
        pending={mutation.isPending}
        serverErrors={serverErrors}
      />
    </main>
  )
}
