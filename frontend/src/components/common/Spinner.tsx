import { Loader2Icon } from 'lucide-react'

import { cn } from '@/lib/utils'

export function Spinner({ className }: { className?: string }) {
  return <Loader2Icon aria-hidden className={cn('size-5 animate-spin text-muted-foreground', className)} />
}

export function FullPageSpinner() {
  return (
    <div role="status" className="flex min-h-svh items-center justify-center">
      <Spinner className="size-8" />
      <span className="sr-only">Loading…</span>
    </div>
  )
}
