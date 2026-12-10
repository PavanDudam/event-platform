import { CalendarIcon, MapPinIcon, MonitorIcon, UserIcon } from 'lucide-react'
import { useEffect } from 'react'

import { formatEventTime } from '@/lib/datetime'
import type { ClosedReason, PublicEvent } from '@/types/api'

import { RegistrationForm, type RegistrationInput } from './RegistrationForm'
import { hasContent } from './sectionContent'
import { SectionView } from './sections'
import { loadFont, themeStyle } from './theme'

const CLOSED_MESSAGE: Record<ClosedReason, string> = {
  cancelled: 'This event has been cancelled.',
  not_published: 'Registration opens once the event is published.',
  closed_by_organizer: 'Registration has been closed by the organizer.',
  not_started: 'Registration has not opened yet.',
  ended: 'Registration has ended.',
  sold_out: 'This event is sold out.',
}

interface EventPageRendererProps {
  event: PublicEvent
  /** Builder preview: the form renders but can't be submitted. */
  preview?: boolean
  onRegister?: (input: RegistrationInput) => void
  pending?: boolean
  serverErrors?: Record<string, string>
}

/** The "classic" template. The page builder preview and the public page both render this,
 * so what organizers preview is exactly what visitors see. */
export function EventPageRenderer({ event, preview, onRegister, pending, serverErrors }: EventPageRendererProps) {
  const page = event.page_config
  const state = event.registration_state
  const tz = event.timezone
  useEffect(() => loadFont(page.theme.font), [page.theme.font])

  const sections = page.sections.filter((s) => s.visible && hasContent(s))
  const showForm = state.open || preview

  // Container queries (not viewport breakpoints), so the same layout works full-page and inside the builder pane.
  return (
    <div style={themeStyle(page.theme)} className="@container min-h-full">
      {event.banner_url && (
        <img src={event.banner_url} alt="" className="aspect-[3/1] max-h-96 w-full object-cover @2xl:aspect-[4/1]" />
      )}

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-8 @2xl:px-6 @4xl:grid-cols-[1fr_360px] @4xl:py-12">
        <div className="grid content-start gap-10">
          <header className="grid gap-4">
            <div className="flex items-center gap-4">
              {event.logo_url && <img src={event.logo_url} alt="" className="size-16 shrink-0 rounded-xl object-cover" />}
              <div className="grid gap-1">
                {event.category && (
                  <span className="text-sm font-semibold tracking-wide text-(--event-primary) uppercase">{event.category}</span>
                )}
                <h1 className="text-3xl font-bold tracking-tight text-balance @2xl:text-4xl">{page.hero.heading || event.name}</h1>
              </div>
            </div>
            {page.hero.subheading && <p className="text-lg opacity-80">{page.hero.subheading}</p>}

            <ul className="grid gap-1.5 text-sm">
              {event.starts_at && event.ends_at && (
                <li className="flex items-start gap-2">
                  <CalendarIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-(--event-primary)" />
                  <span>
                    {formatEventTime(event.starts_at, tz)} to {formatEventTime(event.ends_at, tz)}{' '}
                    <span className="opacity-70">({tz})</span>
                  </span>
                </li>
              )}
              <li className="flex items-start gap-2">
                {event.mode === 'online' ? (
                  <>
                    <MonitorIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-(--event-primary)" />
                    Online event: the link is sent after you register
                  </>
                ) : (
                  <>
                    <MapPinIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-(--event-primary)" />
                    {event.venue || 'Venue to be announced'}
                  </>
                )}
              </li>
              {event.organizer_name && (
                <li className="flex items-start gap-2">
                  <UserIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-(--event-primary)" />
                  Organized by {event.organizer_name}
                </li>
              )}
            </ul>

            {page.highlights.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {page.highlights.map((h, i) => (
                  <li key={i} className="rounded-full bg-(--event-primary) px-3 py-1 text-sm font-medium text-(--event-on-primary)">
                    {h}
                  </li>
                ))}
              </ul>
            )}
          </header>

          {sections.map((s) => (
            <SectionView key={s.id} section={s} />
          ))}
        </div>

        <aside id="register" className="@4xl:sticky @4xl:top-6 @4xl:self-start">
          <div className="grid gap-4 rounded-2xl bg-white p-5 text-neutral-900 shadow-sm ring-1 ring-black/10">
            <h2 className="text-lg font-semibold">Register</h2>
            {!state.open && state.reason && (
              <p role="status" className="rounded-lg bg-neutral-100 px-3 py-2 text-sm">
                {CLOSED_MESSAGE[state.reason]}
              </p>
            )}
            {showForm && (
              <RegistrationForm
                fields={event.form_schema.fields}
                categories={event.categories}
                onSubmit={preview ? undefined : onRegister}
                pending={pending}
                serverErrors={serverErrors}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
