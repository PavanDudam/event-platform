import { useQuery } from '@tanstack/react-query'
import { ArrowLeftIcon } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { getPreview, previewKey } from '@/api/events'
import { FullPageSpinner } from '@/components/common/Spinner'
import { ErrorBanner } from '@/components/common/States'
import { EventPageRenderer } from '@/components/event-page/EventPageRenderer'

import { EventStatusBadge } from './EventStatusBadge'

/** /app/events/:id/preview — the public page as visitors will see it, for drafts too. */
export function EventPreviewPage() {
  const { id } = useParams()
  const query = useQuery({ queryKey: previewKey(id!), queryFn: () => getPreview(id!) })

  if (query.isPending) return <FullPageSpinner />
  return (
    <div className="flex min-h-svh flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background px-4 py-2 text-sm">
        <Link to={`/app/events/${id}/page`} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          Back to editor
        </Link>
        <span className="ml-auto font-medium">Preview</span>
        {query.data && <EventStatusBadge status={query.data.status} />}
      </div>
      {query.isError ? (
        <div className="p-6">
          <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
        </div>
      ) : (
        <div className="flex-1">
          <EventPageRenderer event={query.data!} preview />
        </div>
      )}
    </div>
  )
}
