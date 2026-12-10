import { useEffect } from 'react'
import { Link, useRouteError } from 'react-router-dom'

import { Button } from '@/components/ui/button'

/** Router errorElement: a render crash anywhere shows this instead of a blank page. */
export function CrashPage() {
  const error = useRouteError()
  useEffect(() => console.error(error), [error])

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-muted-foreground">
        This page hit an unexpected error. Reloading usually fixes it; your saved work is safe.
      </p>
      <div className="flex gap-2">
        <Button onClick={() => window.location.reload()}>Reload page</Button>
        <Button variant="outline" nativeButton={false} render={<Link to="/" reloadDocument />}>
          Go home
        </Button>
      </div>
    </main>
  )
}
