import { useQuery } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { CheckCircle2Icon, DownloadIcon } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Link, useParams } from 'react-router-dom'

import { confirmationKey, getConfirmation } from '@/api/public'
import { NotFoundPage } from '@/components/common/NotFoundPage'
import { FullPageSpinner } from '@/components/common/Spinner'
import { ErrorBanner } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { formatEventTime } from '@/lib/datetime'

/** /registration/:code — confirmation with a QR code. Reachable from the email link too. */
export function ConfirmationPage() {
  const { code } = useParams()
  const query = useQuery({ queryKey: confirmationKey(code!), queryFn: () => getConfirmation(code!) })

  if (query.isPending) return <FullPageSpinner />
  if (query.isError) {
    if (query.error instanceof AxiosError && query.error.response?.status === 404) return <NotFoundPage />
    return (
      <main className="mx-auto max-w-xl p-6">
        <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
      </main>
    )
  }

  const r = query.data
  const rows: [string, string][] = [
    ['Name', r.full_name],
    ['Ticket', r.category_name],
    ...(r.starts_at ? [['When', `${formatEventTime(r.starts_at, r.timezone)} (${r.timezone})`] as [string, string]] : []),
    ['Where', r.mode === 'online' ? 'Online: the join link is in your confirmation email' : r.venue || 'To be announced'],
  ]

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 px-4 py-10 print:bg-transparent">
      <title>{`Registered: ${r.event_name}`}</title>
      <div className="grid w-full max-w-md gap-6 rounded-2xl bg-background p-6 shadow-sm ring-1 ring-foreground/10">
        <div className="grid justify-items-center gap-2 text-center">
          <CheckCircle2Icon aria-hidden className="size-10 text-green-600" />
          <h1 className="text-2xl font-semibold">You're registered</h1>
          <p className="text-muted-foreground">
            for <Link to={`/event/${r.event_slug}`} className="font-medium text-foreground underline-offset-4 hover:underline">{r.event_name}</Link>
          </p>
        </div>

        <div className="grid justify-items-center gap-2">
          <QRCodeSVG value={window.location.href} size={176} marginSize={2} title={`QR code for registration ${r.reg_code}`} />
          <p className="text-sm text-muted-foreground">Registration ID</p>
          <p className="font-mono text-xl font-semibold tracking-widest">{r.reg_code}</p>
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>

        <p className="text-center text-xs text-muted-foreground">
          A confirmation email is on its way. If you don't see it in a few minutes, check your spam or junk folder.
          Keep this page or the QR code handy for the event.
        </p>
        {/* The browser's print dialog saves the ticket as a PDF; no PDF library needed. */}
        <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
          <DownloadIcon />
          Download ticket (PDF)
        </Button>
      </div>
    </main>
  )
}
