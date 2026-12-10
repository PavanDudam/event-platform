import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, EyeIcon, EyeOffIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { getPreview, pageKey, previewKey, savePage } from '@/api/events'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { ErrorBanner } from '@/components/common/States'
import { EventPageRenderer } from '@/components/event-page/EventPageRenderer'
import { FONTS } from '@/components/event-page/theme'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useEvent } from '@/features/events/useEvent'
import { cn } from '@/lib/utils'
import type { PageConfig, PublicEvent, Section, SectionType } from '@/types/api'

import { SectionEditor } from './SectionEditor'
import { MAX_SECTIONS, newSection, sectionRegistry } from './sectionRegistry'

export function PageBuilderTab() {
  const event = useEvent()
  const query = useQuery({ queryKey: previewKey(event.id), queryFn: () => getPreview(event.id) })

  if (query.isPending) return <Skeleton className="h-96" role="status" aria-label="Loading page" />
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
  return <PageEditor key={JSON.stringify(query.data.page_config)} eventId={event.id} preview={query.data} />
}

/** "sections.2.speakers.items.0.image_url" -> "Section 3 (Speakers): …" so errors point somewhere visible. */
function describeError(path: string, message: string, page: PageConfig): string {
  const m = path.match(/^sections\.(\d+)/)
  if (m) {
    const section = page.sections[Number(m[1])]
    const item = path.match(/items\.(\d+)\.(\w+)/)
    const where = item ? `, item ${Number(item[1]) + 1} ${item[2].replace('_url', '').replace('_', ' ')}` : ''
    return `Section ${Number(m[1]) + 1} (${section ? sectionRegistry[section.type].label : '?'})${where}: ${message}`
  }
  return `${path.replace('.', ' ').replace('_', ' ')}: ${message}`
}

function PageEditor({ eventId, preview }: { eventId: string; preview: PublicEvent }) {
  const queryClient = useQueryClient()
  const saved = preview.page_config
  const [page, setPage] = useState<PageConfig>(saved)
  const [open, setOpen] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false) // mobile only; desktop always shows it
  const dirty = JSON.stringify(page) !== JSON.stringify(saved)

  const mutation = useMutation({
    mutationFn: () => savePage(eventId, page),
    onSuccess: (config) => {
      queryClient.setQueryData(pageKey(eventId), config)
      queryClient.setQueryData<PublicEvent>(previewKey(eventId), (old) => old && { ...old, page_config: config })
      toast.success('Page saved.')
    },
  })
  const errors = Object.entries(getFieldErrors(mutation.error))
  const sectionHasError = (i: number) => errors.some(([k]) => k === `sections.${i}` || k.startsWith(`sections.${i}.`))

  const setSections = (sections: Section[]) => setPage((p) => ({ ...p, sections }))
  const updateSection = (s: Section) => setSections(page.sections.map((x) => (x.id === s.id ? s : x)))
  const move = (i: number, dir: -1 | 1) => {
    const next = [...page.sections]
    ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
    setSections(next)
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_1fr]">
      <div className="grid content-start gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-medium">Landing page</h2>
            {dirty && <Badge variant="secondary">Unsaved changes</Badge>}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={!dirty || mutation.isPending} onClick={() => setPage(saved)}>
              Discard
            </Button>
            <Button disabled={!dirty || mutation.isPending} onClick={() => mutation.mutate()}>
              {mutation.isPending && <Spinner className="text-current" />}
              Save page
            </Button>
          </div>
        </div>

        {mutation.isError && (
          <div role="alert" className="grid gap-1 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {errors.length ? errors.map(([k, v]) => <p key={k}>{describeError(k, v, page)}</p>) : getErrorMessage(mutation.error)}
          </div>
        )}

        <Card size="sm">
          <CardHeader>
            <CardTitle>Theme</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <ColorField id="theme-primary" label="Accent colour" value={page.theme.primary_color} onChange={(v) => setPage((p) => ({ ...p, theme: { ...p.theme, primary_color: v } }))} />
            <ColorField id="theme-bg" label="Background" value={page.theme.background} onChange={(v) => setPage((p) => ({ ...p, theme: { ...p.theme, background: v } }))} />
            <FormField id="theme-font" label="Font">
              <NativeSelect id="theme-font" className="w-full" value={page.theme.font} onChange={(e) => setPage((p) => ({ ...p, theme: { ...p.theme, font: e.target.value } }))}>
                {FONTS.map((f) => (
                  <NativeSelectOption key={f} value={f}>
                    {f}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Header</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <FormField id="hero-heading" label="Heading" hint="Leave empty to use the event name.">
              <Input id="hero-heading" maxLength={120} value={page.hero.heading} onChange={(e) => setPage((p) => ({ ...p, hero: { ...p.hero, heading: e.target.value } }))} />
            </FormField>
            <FormField id="hero-sub" label="Subheading">
              <Input id="hero-sub" maxLength={300} value={page.hero.subheading} onChange={(e) => setPage((p) => ({ ...p, hero: { ...p.hero, subheading: e.target.value } }))} />
            </FormField>
            <FormField id="highlights" label="Highlights" hint="Short badges like “500+ students”. One per line, up to 10.">
              <Textarea
                id="highlights"
                rows={3}
                value={page.highlights.join('\n')}
                // Keep blank lines while typing; they're dropped on save.
                onChange={(e) => setPage((p) => ({ ...p, highlights: e.target.value.split('\n').slice(0, 10) }))}
                onBlur={() => setPage((p) => ({ ...p, highlights: p.highlights.map((h) => h.trim()).filter(Boolean) }))}
              />
            </FormField>
          </CardContent>
        </Card>

        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Sections</h3>
          {page.sections.length === 0 && <p className="text-sm text-muted-foreground">No sections yet. Add one below.</p>}
          <ul className="grid gap-2">
            {page.sections.map((s, i) => {
              const isOpen = open === s.id
              const label = sectionRegistry[s.type].label
              return (
                <li key={s.id} className={cn('rounded-lg border bg-background', sectionHasError(i) && 'border-destructive')}>
                  <div className="flex items-center gap-1 p-2">
                    <button type="button" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen} className="flex min-w-0 flex-1 items-center gap-2 px-1 text-left">
                      <ChevronDownIcon aria-hidden className={cn('size-4 shrink-0 transition-transform', !isOpen && '-rotate-90')} />
                      <span className={cn('truncate font-medium', !s.visible && 'text-muted-foreground line-through')}>{s.heading || label}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
                    </button>
                    <Button size="icon-sm" variant="ghost" aria-label={s.visible ? `Hide ${label}` : `Show ${label}`} aria-pressed={!s.visible} onClick={() => updateSection({ ...s, visible: !s.visible })}>
                      {s.visible ? <EyeIcon /> : <EyeOffIcon />}
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUpIcon />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} down`} disabled={i === page.sections.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDownIcon />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Delete ${label}`} onClick={() => setSections(page.sections.filter((x) => x.id !== s.id))}>
                      <Trash2Icon />
                    </Button>
                  </div>
                  {isOpen && (
                    <div className="border-t p-3">
                      <SectionEditor section={s} eventId={eventId} onChange={updateSection} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <NativeSelect
            aria-label="Add a section"
            value=""
            disabled={page.sections.length >= MAX_SECTIONS}
            onChange={(e) => {
              if (!e.target.value) return
              const section = newSection(e.target.value as SectionType)
              setSections([...page.sections, section])
              setOpen(section.id)
            }}
          >
            <NativeSelectOption value="">+ Add a section…</NativeSelectOption>
            {(Object.keys(sectionRegistry) as SectionType[]).map((t) => (
              <NativeSelectOption key={t} value={t}>
                {sectionRegistry[t].label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        <Button variant="outline" className="xl:hidden" onClick={() => setShowPreview((v) => !v)} aria-expanded={showPreview}>
          {showPreview ? 'Hide preview' : 'Show preview'}
        </Button>
      </div>

      <div className={cn('xl:sticky xl:top-20 xl:block xl:self-start', !showPreview && 'hidden')}>
        <p className="mb-2 text-sm text-muted-foreground">Live preview</p>
        <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10 xl:max-h-[calc(100svh-7rem)] xl:overflow-y-auto">
          <EventPageRenderer event={{ ...preview, page_config: page }} preview />
        </div>
      </div>
    </div>
  )
}

function ColorField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <FormField id={id} label={label}>
      <div className="flex items-center gap-2">
        <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 shrink-0 cursor-pointer rounded border bg-transparent" />
        <span className="font-mono text-xs text-muted-foreground">{value}</span>
      </div>
    </FormField>
  )
}
