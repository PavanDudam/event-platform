import { ExternalLinkIcon, MailIcon, MapPinIcon, PhoneIcon, UserIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import type { Section, SectionType } from '@/types/api'

// Renderers for each page section. All user text is rendered as text (never HTML).
// Adding a section type = one renderer here + one entry in page-builder/sectionRegistry.

function Shell({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      {heading && <h2 className="text-xl font-semibold tracking-tight @xl:text-2xl">{heading}</h2>}
      {children}
    </section>
  )
}

const muted = 'opacity-75'

function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-(--event-primary) underline-offset-4 hover:underline">
      {children}
      <ExternalLinkIcon aria-hidden className="size-3.5" />
    </a>
  )
}

type Of<T extends SectionType> = Extract<Section, { type: T }>

const sectionRenderers: { [T in SectionType]: (props: { section: Of<T> }) => ReactNode } = {
  about: ({ section }) => (
    <Shell heading={section.heading}>
      <p className="leading-relaxed whitespace-pre-line">{section.body}</p>
    </Shell>
  ),

  schedule: ({ section }) => (
    <Shell heading={section.heading}>
      <ol className="grid gap-3 border-l-2 border-(--event-primary)/40 pl-4">
        {section.items.map((item, i) => (
          <li key={i} className="grid gap-0.5">
            {item.time && <span className="text-sm font-semibold text-(--event-primary)">{item.time}</span>}
            <span className="font-medium">{item.title}</span>
            {item.description && <span className={`text-sm whitespace-pre-line ${muted}`}>{item.description}</span>}
          </li>
        ))}
      </ol>
    </Shell>
  ),

  speakers: ({ section }) => (
    <Shell heading={section.heading}>
      <ul className="grid gap-4 @xl:grid-cols-2">
        {section.items.map((s, i) => (
          <li key={i} className="flex gap-3">
            {s.image_url ? (
              <img src={s.image_url} alt="" className="size-16 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="grid size-16 shrink-0 place-items-center rounded-full bg-(--event-primary)/10">
                <UserIcon aria-hidden className="size-6 text-(--event-primary)" />
              </span>
            )}
            <div className="grid content-start gap-0.5">
              <span className="font-medium">{s.name}</span>
              {s.role && <span className={`text-sm ${muted}`}>{s.role}</span>}
              {s.bio && <span className={`text-sm whitespace-pre-line ${muted}`}>{s.bio}</span>}
            </div>
          </li>
        ))}
      </ul>
    </Shell>
  ),

  sponsors: ({ section }) => (
    <Shell heading={section.heading}>
      <ul className="grid grid-cols-2 gap-4 @xl:grid-cols-3">
        {section.items.map((s, i) => {
          const content = s.logo_url ? (
            <img src={s.logo_url} alt={s.name} className="h-16 w-full object-contain" />
          ) : (
            <span className="font-medium">{s.name}</span>
          )
          return (
            <li key={i} className="grid min-h-24 place-items-center rounded-lg bg-white p-3 text-center text-neutral-900 ring-1 ring-black/10">
              {s.link ? (
                <a href={s.link} target="_blank" rel="noopener noreferrer" className="grid w-full place-items-center">
                  {content}
                </a>
              ) : (
                content
              )}
            </li>
          )
        })}
      </ul>
    </Shell>
  ),

  venue: ({ section }) => (
    <Shell heading={section.heading}>
      {section.body && (
        <p className="flex gap-2 leading-relaxed whitespace-pre-line">
          <MapPinIcon aria-hidden className="mt-1 size-4 shrink-0 text-(--event-primary)" />
          {section.body}
        </p>
      )}
      {section.map_link && <ExtLink href={section.map_link}>Open in maps</ExtLink>}
    </Shell>
  ),

  faq: ({ section }) => (
    <Shell heading={section.heading}>
      <div className="grid gap-2">
        {section.items.map((item, i) => (
          <details key={i} className="group rounded-lg border border-current/15 p-3">
            <summary className="cursor-pointer font-medium">{item.q}</summary>
            <p className={`mt-2 text-sm leading-relaxed whitespace-pre-line ${muted}`}>{item.a}</p>
          </details>
        ))}
      </div>
    </Shell>
  ),

  contact: ({ section }) => (
    <Shell heading={section.heading}>
      <div className="grid gap-2">
        {section.email && (
          <a href={`mailto:${section.email}`} className="flex items-center gap-2 hover:underline">
            <MailIcon aria-hidden className="size-4 text-(--event-primary)" />
            {section.email}
          </a>
        )}
        {section.phone && (
          <a href={`tel:${section.phone}`} className="flex items-center gap-2 hover:underline">
            <PhoneIcon aria-hidden className="size-4 text-(--event-primary)" />
            {section.phone}
          </a>
        )}
      </div>
    </Shell>
  ),
}

export function SectionView({ section }: { section: Section }) {
  const Render = sectionRenderers[section.type] as (props: { section: Section }) => ReactNode
  return <Render section={section} />
}
