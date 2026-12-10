import { useMutation } from '@tanstack/react-query'
import { ArrowDownIcon, ArrowUpIcon, ImageIcon, PlusIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useState, type ChangeEvent } from 'react'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { uploadPageImage } from '@/api/events'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { checkImage } from '@/lib/validation'
import type { Section } from '@/types/api'

import { MAX_ITEMS, sectionRegistry, type FieldSpec } from './sectionRegistry'

type Values = Record<string, unknown>

const HTTPS_RE = /^https:\/\/\S+$/i

/** Client hint only; the server re-validates every link. */
function fieldProblem(spec: FieldSpec, value: unknown): string | undefined {
  const v = typeof value === 'string' ? value.trim() : ''
  if (spec.required && !v) return `${spec.label} is required.`
  if (spec.kind === 'url' && v && !HTTPS_RE.test(v)) return 'Use a full https:// link.'
  return undefined
}

function Field({ id, spec, value, eventId, onChange }: { id: string; spec: FieldSpec; value: unknown; eventId: string; onChange: (v: string | null) => void }) {
  const problem = fieldProblem(spec, value)
  const a11y = { 'aria-invalid': !!problem, 'aria-describedby': problem ? `${id}-error` : undefined }
  const text = typeof value === 'string' ? value : ''

  if (spec.kind === 'image') return <ImageField id={id} label={spec.label} value={value as string | null} eventId={eventId} onChange={onChange} />
  return (
    <FormField id={id} label={spec.label} required={spec.required} error={problem}>
      {spec.kind === 'textarea' ? (
        <Textarea id={id} rows={3} maxLength={spec.max} value={text} onChange={(e) => onChange(e.target.value)} {...a11y} />
      ) : (
        <Input
          id={id}
          type={spec.kind === 'url' ? 'url' : spec.kind}
          maxLength={spec.max ?? 500}
          placeholder={spec.placeholder}
          value={text}
          // Optional links, emails and phones are stored as null when empty.
          onChange={(e) => onChange(['url', 'email', 'tel'].includes(spec.kind) ? e.target.value || null : e.target.value)}
          {...a11y}
        />
      )}
    </FormField>
  )
}

function ImageField({ id, label, value, eventId, onChange }: { id: string; label: string; value: string | null; eventId: string; onChange: (v: string | null) => void }) {
  const [error, setError] = useState<string | null>(null)
  const upload = useMutation({
    mutationFn: (file: File) => uploadPageImage(eventId, file),
    onSuccess: (url) => onChange(url),
    onError: (err) => setError(getFieldErrors(err).file ?? getErrorMessage(err)),
  })

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const problem = checkImage(file)
    setError(problem)
    if (!problem) upload.mutate(file)
  }

  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-3">
        <div className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted">
          {value ? <img src={value} alt="" className="size-full object-cover" /> : <ImageIcon aria-hidden className="size-5 text-muted-foreground" />}
          {upload.isPending && (
            <span className="absolute inset-0 grid place-items-center bg-background/70" role="status">
              <Spinner />
              <span className="sr-only">Uploading…</span>
            </span>
          )}
        </div>
        <label htmlFor={id} className="cursor-pointer text-sm font-medium text-primary underline-offset-4 hover:underline">
          {value ? 'Replace' : 'Upload'}
        </label>
        <input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={upload.isPending} />
        {value && (
          <Button size="icon-xs" variant="ghost" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => onChange(null)}>
            <XIcon />
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export function SectionEditor({ section, eventId, onChange }: { section: Section; eventId: string; onChange: (s: Section) => void }) {
  const spec = sectionRegistry[section.type]
  const values = section as unknown as Values
  const set = (patch: Values) => onChange({ ...section, ...patch } as Section)
  const items = (values.items as Values[] | undefined) ?? []
  const setItems = (next: Values[]) => set({ items: next })
  const base = `sec-${section.id}`

  return (
    <div className="grid gap-3">
      <FormField id={`${base}-heading`} label="Heading">
        <Input id={`${base}-heading`} maxLength={120} value={section.heading} onChange={(e) => set({ heading: e.target.value })} />
      </FormField>
      {spec.fields.map((f) => (
        <Field key={f.name} id={`${base}-${f.name}`} spec={f} value={values[f.name]} eventId={eventId} onChange={(v) => set({ [f.name]: v })} />
      ))}

      {spec.item && (
        <div className="grid gap-2">
          {items.map((item, i) => (
            <fieldset key={i} className="grid gap-3 rounded-lg border p-3">
              <legend className="sr-only">
                {spec.item!.noun} {i + 1}
              </legend>
              <div className="flex items-center gap-1">
                <span className="flex-1 text-sm font-medium capitalize">
                  {spec.item!.noun} {i + 1}
                </span>
                <Button size="icon-xs" variant="ghost" aria-label={`Move ${spec.item!.noun} ${i + 1} up`} disabled={i === 0} onClick={() => setItems(swap(items, i, i - 1))}>
                  <ArrowUpIcon />
                </Button>
                <Button size="icon-xs" variant="ghost" aria-label={`Move ${spec.item!.noun} ${i + 1} down`} disabled={i === items.length - 1} onClick={() => setItems(swap(items, i, i + 1))}>
                  <ArrowDownIcon />
                </Button>
                <Button size="icon-xs" variant="ghost" aria-label={`Remove ${spec.item!.noun} ${i + 1}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                  <Trash2Icon />
                </Button>
              </div>
              {spec.item!.fields.map((f) => (
                <Field
                  key={f.name}
                  id={`${base}-${i}-${f.name}`}
                  spec={f}
                  value={item[f.name]}
                  eventId={eventId}
                  onChange={(v) => setItems(items.map((it, j) => (j === i ? { ...it, [f.name]: v } : it)))}
                />
              ))}
            </fieldset>
          ))}
          <Button variant="outline" size="sm" className="justify-self-start" disabled={items.length >= MAX_ITEMS} onClick={() => setItems([...items, spec.item!.empty()])}>
            <PlusIcon />
            Add {spec.item.noun}
          </Button>
        </div>
      )}
    </div>
  )
}

function swap<T>(list: T[], a: number, b: number): T[] {
  const next = [...list]
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}
