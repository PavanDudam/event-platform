import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, LockIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { formKey, getForm, getPreview, previewKey, saveForm } from '@/api/events'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { ErrorBanner } from '@/components/common/States'
import { RegistrationForm } from '@/components/event-page/RegistrationForm'
import { themeVars } from '@/components/event-page/theme'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useEvent } from '@/features/events/useEvent'
import { cn } from '@/lib/utils'
import type { FieldType, FormFieldDef, FormSchema, PublicEvent } from '@/types/api'

const MAX_FIELDS = 30
const TYPE_LABELS: Record<FieldType, string> = {
  text: 'Short text',
  textarea: 'Paragraph',
  email: 'Email',
  phone: 'Phone',
  number: 'Number',
  dropdown: 'Dropdown',
  radio: 'Single choice',
  checkbox: 'Checkboxes',
  date: 'Date',
}
const OPTION_TYPES: FieldType[] = ['dropdown', 'radio', 'checkbox']

/** A field being edited. `uid` is a stable React key; new fields get their `key` on save. */
type DraftField = FormFieldDef & { uid: string; isNew?: boolean }

const toDrafts = (form: FormSchema): DraftField[] => form.fields.map((f) => ({ ...f, uid: f.key }))

function keyFromLabel(label: string, taken: Set<string>): string {
  let base = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 34)
  if (!/^[a-z]/.test(base)) base = `field_${base}`.replace(/_+$/, '')
  let key = base
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`
  return key
}

/** Draft -> what the API stores: keys for new fields, blank options dropped. */
function toSchema(drafts: DraftField[]): FormSchema {
  const taken = new Set(drafts.filter((d) => !d.isNew).map((d) => d.key))
  return {
    version: 1,
    fields: drafts.map(({ uid: _uid, isNew, ...f }) => {
      const key = isNew ? keyFromLabel(f.label, taken) : f.key
      taken.add(key)
      return {
        ...f,
        key,
        placeholder: f.placeholder || null,
        options: OPTION_TYPES.includes(f.type) ? (f.options ?? []).map((o) => o.trim()).filter(Boolean) : null,
      }
    }),
  }
}

export function FormBuilderTab() {
  const event = useEvent()
  const query = useQuery({ queryKey: formKey(event.id), queryFn: () => getForm(event.id) })

  if (query.isPending) return <Skeleton className="h-96" role="status" aria-label="Loading form" />
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => query.refetch()} />
  // Remount the editor when the saved form changes, so drafts start from the server copy.
  return <FormEditor key={JSON.stringify(query.data)} eventId={event.id} saved={query.data} />
}

function FormEditor({ eventId, saved }: { eventId: string; saved: FormSchema }) {
  const queryClient = useQueryClient()
  const [fields, setFields] = useState<DraftField[]>(() => toDrafts(saved))
  const [open, setOpen] = useState<string | null>(null)
  // Same payload as the public page: real seats left (event cap included) and the page theme.
  const preview = useQuery({ queryKey: previewKey(eventId), queryFn: () => getPreview(eventId) })

  const schema = toSchema(fields)
  const dirty = JSON.stringify(schema) !== JSON.stringify(toSchema(toDrafts(saved)))

  const mutation = useMutation({
    mutationFn: () => saveForm(eventId, schema),
    onSuccess: (form) => {
      queryClient.setQueryData(formKey(eventId), form)
      queryClient.setQueryData<PublicEvent>(previewKey(eventId), (old) => old && { ...old, form_schema: form })
      toast.success('Form saved.')
    },
  })

  // Server errors look like {"fields.3.options": "..."}: show each next to its field.
  const serverErrors = getFieldErrors(mutation.error)
  const errorFor = (index: number) =>
    Object.entries(serverErrors).find(([k]) => k === `fields.${index}` || k.startsWith(`fields.${index}.`))?.[1]
  const generalErrors = Object.entries(serverErrors)
    .filter(([k]) => !/^fields\.\d+/.test(k))
    .map(([, v]) => v)

  const update = (uid: string, patch: Partial<DraftField>) =>
    setFields((fs) => fs.map((f) => (f.uid === uid ? { ...f, ...patch } : f)))
  const move = (index: number, dir: -1 | 1) =>
    setFields((fs) => {
      const next = [...fs]
      ;[next[index], next[index + dir]] = [next[index + dir], next[index]]
      return next
    })

  function addField(type: FieldType) {
    const uid = crypto.randomUUID()
    const field: DraftField = {
      uid,
      isNew: true,
      key: '',
      type,
      label: TYPE_LABELS[type],
      required: false,
      options: OPTION_TYPES.includes(type) ? ['Option 1', 'Option 2'] : null,
    }
    setFields((fs) => [...fs, field])
    setOpen(uid)
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,420px)]">
      <div className="grid content-start gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-medium">Registration form</h2>
            {dirty && <Badge variant="secondary">Unsaved changes</Badge>}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={!dirty || mutation.isPending} onClick={() => setFields(toDrafts(saved))}>
              Discard
            </Button>
            <Button disabled={!dirty || mutation.isPending} onClick={() => mutation.mutate()}>
              {mutation.isPending && <Spinner className="text-current" />}
              Save form
            </Button>
          </div>
        </div>

        {mutation.isError && (generalErrors.length > 0 || Object.keys(serverErrors).length === 0) && (
          <div role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {generalErrors.length ? generalErrors.join(' ') : getErrorMessage(mutation.error)}
          </div>
        )}

        <ul className="grid gap-2">
          {fields.map((f, i) => (
            <li key={f.uid}>
              <FieldEditor
                field={f}
                isOpen={open === f.uid}
                error={errorFor(i)}
                onToggle={() => setOpen(open === f.uid ? null : f.uid)}
                onChange={(patch) => update(f.uid, patch)}
                onDelete={() => setFields((fs) => fs.filter((x) => x.uid !== f.uid))}
                onMoveUp={i > 0 ? () => move(i, -1) : undefined}
                onMoveDown={i < fields.length - 1 ? () => move(i, 1) : undefined}
              />
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <NativeSelect
            aria-label="Add a field"
            value=""
            disabled={fields.length >= MAX_FIELDS}
            onChange={(e) => e.target.value && addField(e.target.value as FieldType)}
          >
            <NativeSelectOption value="">+ Add a field…</NativeSelectOption>
            {(Object.keys(TYPE_LABELS) as FieldType[]).map((t) => (
              <NativeSelectOption key={t} value={t}>
                {TYPE_LABELS[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="text-sm text-muted-foreground">
            {fields.length}/{MAX_FIELDS} fields
          </span>
        </div>
      </div>

      <Card className="lg:sticky lg:top-20 lg:self-start">
        <CardHeader>
          <CardTitle>Live preview</CardTitle>
        </CardHeader>
        {/* The theme variables give the preview the event's colours, like the real page. */}
        <CardContent style={themeVars(preview.data?.page_config.theme ?? DEFAULT_THEME)}>
          <RegistrationForm
            fields={schema.fields}
            categories={preview.data?.categories ?? []}
          />
        </CardContent>
      </Card>
    </div>
  )
}

const DEFAULT_THEME = { primary_color: '#4f46e5', font: 'Inter', background: '#ffffff' }

interface FieldEditorProps {
  field: DraftField
  isOpen: boolean
  error?: string
  onToggle: () => void
  onChange: (patch: Partial<DraftField>) => void
  onDelete: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
}

function FieldEditor({ field: f, isOpen, error, onToggle, onChange, onDelete, onMoveUp, onMoveDown }: FieldEditorProps) {
  const id = `field-${f.uid}`
  const hasOptions = OPTION_TYPES.includes(f.type)
  const rules = f.validation ?? {}
  const setRule = (name: keyof NonNullable<FormFieldDef['validation']>, value: string) =>
    onChange({ validation: { ...rules, [name]: value === '' ? null : Number(value) } })

  return (
    <div className={cn('rounded-lg border bg-background', error && 'border-destructive')}>
      <div className="flex items-center gap-2 p-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls={`${id}-panel`}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <ChevronDownIcon aria-hidden className={cn('size-4 shrink-0 transition-transform', !isOpen && '-rotate-90')} />
          <span className="truncate font-medium">{f.label || 'Untitled field'}</span>
          {f.required && <span className="text-destructive" aria-label="required">*</span>}
          <span className="shrink-0 text-xs text-muted-foreground">{TYPE_LABELS[f.type]}</span>
          {f.locked && <LockIcon aria-label="Always included" className="size-3.5 shrink-0 text-muted-foreground" />}
        </button>
        <Button size="icon-sm" variant="ghost" aria-label={`Move ${f.label} up`} disabled={!onMoveUp} onClick={onMoveUp}>
          <ArrowUpIcon />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={`Move ${f.label} down`} disabled={!onMoveDown} onClick={onMoveDown}>
          <ArrowDownIcon />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`Delete ${f.label}`}
          title={f.locked ? 'Name and email are always included' : undefined}
          disabled={f.locked}
          onClick={onDelete}
        >
          <Trash2Icon />
        </Button>
      </div>
      {error && !isOpen && <p className="px-3 pb-3 text-sm text-destructive">{error}</p>}

      {isOpen && (
        <div id={`${id}-panel`} className="grid gap-3 border-t p-3">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id={`${id}-label`} label="Label" required>
              <Input id={`${id}-label`} maxLength={120} value={f.label} onChange={(e) => onChange({ label: e.target.value })} />
            </FormField>
            <FormField id={`${id}-type`} label="Type" hint={f.isNew ? undefined : 'Changing the type is blocked once people register.'}>
              <NativeSelect
                id={`${id}-type`}
                className="w-full"
                value={f.type}
                disabled={f.locked}
                onChange={(e) => {
                  const type = e.target.value as FieldType
                  onChange({ type, options: OPTION_TYPES.includes(type) && !f.options?.length ? ['Option 1'] : f.options })
                }}
              >
                {(Object.keys(TYPE_LABELS) as FieldType[]).map((t) => (
                  <NativeSelectOption key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
          </div>

          {hasOptions ? (
            <FormField id={`${id}-options`} label="Options" required hint="One per line.">
              <Textarea
                id={`${id}-options`}
                rows={4}
                value={(f.options ?? []).join('\n')}
                onChange={(e) => onChange({ options: e.target.value.split('\n') })}
              />
            </FormField>
          ) : (
            f.type !== 'date' && (
              <FormField id={`${id}-placeholder`} label="Placeholder">
                <Input id={`${id}-placeholder`} maxLength={120} value={f.placeholder ?? ''} onChange={(e) => onChange({ placeholder: e.target.value })} />
              </FormField>
            )
          )}
          {f.type === 'dropdown' && (
            <FormField id={`${id}-placeholder`} label="Placeholder" hint="Shown before anything is picked.">
              <Input id={`${id}-placeholder`} maxLength={120} value={f.placeholder ?? ''} onChange={(e) => onChange({ placeholder: e.target.value })} />
            </FormField>
          )}

          {(f.type === 'text' || f.type === 'textarea') && (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField id={`${id}-min-length`} label="Minimum length">
                <Input id={`${id}-min-length`} type="number" min={0} value={rules.min_length ?? ''} onChange={(e) => setRule('min_length', e.target.value)} />
              </FormField>
              <FormField id={`${id}-max-length`} label="Maximum length">
                <Input id={`${id}-max-length`} type="number" min={1} value={rules.max_length ?? ''} onChange={(e) => setRule('max_length', e.target.value)} />
              </FormField>
            </div>
          )}
          {f.type === 'number' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField id={`${id}-min`} label="Minimum value">
                <Input id={`${id}-min`} type="number" value={rules.min ?? ''} onChange={(e) => setRule('min', e.target.value)} />
              </FormField>
              <FormField id={`${id}-max`} label="Maximum value">
                <Input id={`${id}-max`} type="number" value={rules.max ?? ''} onChange={(e) => setRule('max', e.target.value)} />
              </FormField>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={f.required}
              disabled={f.locked}
              onChange={(e) => onChange({ required: e.target.checked })}
            />
            Required
          </label>
        </div>
      )}
    </div>
  )
}
