import { Badge } from '@/components/ui/badge'
import type { EventStatus } from '@/types/api'

const VARIANT = {
  draft: 'outline',
  published: 'default',
  unpublished: 'secondary',
  cancelled: 'destructive',
} as const

export function EventStatusBadge({ status }: { status: EventStatus }) {
  return (
    <Badge variant={VARIANT[status]} className="capitalize">
      {status}
    </Badge>
  )
}
