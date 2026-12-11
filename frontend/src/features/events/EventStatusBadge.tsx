import { Badge } from '@/components/ui/badge'
import { isEnded } from '@/lib/datetime'
import type { EventStatus } from '@/types/api'

const VARIANT = {
  draft: 'outline',
  published: 'default',
  unpublished: 'secondary',
  cancelled: 'destructive',
} as const

export function EventStatusBadge({ status, endsAt = null }: { status: EventStatus; endsAt?: string | null }) {
  if (isEnded({ status, ends_at: endsAt })) return <Badge variant="secondary">Ended</Badge>
  return (
    <Badge variant={VARIANT[status]} className="capitalize">
      {status}
    </Badge>
  )
}
