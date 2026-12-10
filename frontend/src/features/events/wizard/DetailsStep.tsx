import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { getErrorMessage, getFieldErrors } from '@/api/client'
import { createEvent, updateEvent } from '@/api/events'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { DEFAULT_TIMEZONE, isoToZoned, timezoneOptions, zonedToIso } from '@/lib/datetime'
import { PHONE_RE } from '@/lib/validation'
import type { EventInput, OrgEvent } from '@/types/api'

const text = (max: number) => z.string().trim().max(max, `At most ${max} characters.`)

const schema = z
  .object({
    name: z.string().trim().min(2, 'At least 2 characters.').max(120, 'At most 120 characters.'),
    category: text(60),
    description: text(5000),
    mode: z.enum(['offline', 'online']),
    venue: text(300),
    online_link: text(500).refine((v) => !v || /^https:\/\/\S+$/i.test(v), 'Enter a full https:// link.'),
    start_date: z.string().min(1, 'Pick a start date.'),
    start_time: z.string().min(1, 'Pick a start time.'),
    end_date: z.string().min(1, 'Pick an end date.'),
    end_time: z.string().min(1, 'Pick an end time.'),
    timezone: z.string().min(1, 'Pick a timezone.'),
    organizer_name: text(120),
    contact_email: z.string().trim().refine((v) => !v || z.email().safeParse(v).success, 'Enter a valid email.'),
    contact_phone: z
      .string()
      .trim()
      .refine((v) => !v || PHONE_RE.test(v.replace(/[\s\-()]/g, '')), 'Enter a valid phone number (7 to 15 digits).'),
    max_registrations: z
      .string()
      .trim()
      .refine((v) => !v || (/^\d+$/.test(v) && Number(v) > 0), 'Enter a whole number above 0.'),
    reg_start: z.string(),
    reg_end: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'offline' && !v.venue) ctx.addIssue({ code: 'custom', path: ['venue'], message: 'Add a venue for an in-person event.' })
    if (v.mode === 'online' && !v.online_link)
      ctx.addIssue({ code: 'custom', path: ['online_link'], message: 'Add the link for an online event.' })
    // Same timezone on both sides, so comparing "YYYY-MM-DDTHH:mm" strings is enough.
    const start = `${v.start_date}T${v.start_time}`
    const end = `${v.end_date}T${v.end_time}`
    if (v.start_date && v.start_time && v.end_date && v.end_time && end <= start)
      ctx.addIssue({ code: 'custom', path: ['end_time'], message: 'The event must end after it starts.' })
    if (v.reg_start && v.reg_end && v.reg_end <= v.reg_start)
      ctx.addIssue({ code: 'custom', path: ['reg_end'], message: 'Registration must close after it opens.' })
    if (v.reg_end && v.end_date && v.end_time && v.reg_end > end)
      ctx.addIssue({ code: 'custom', path: ['reg_end'], message: 'Registration must close by the time the event ends.' })
  })

type FormInput = z.input<typeof schema>
type FormValues = z.output<typeof schema>
type FieldName = keyof FormInput

// Server field name -> form field it belongs to.
const SERVER_FIELDS: Record<string, FieldName> = {
  starts_at: 'start_time',
  ends_at: 'end_time',
  reg_start_at: 'reg_start',
  reg_end_at: 'reg_end',
}

function toFormValues(event?: OrgEvent): FormInput {
  const tz = event?.timezone ?? DEFAULT_TIMEZONE
  const at = (iso: string | null | undefined) => (iso ? isoToZoned(iso, tz) : { date: '', time: '' })
  const start = at(event?.starts_at)
  const end = at(event?.ends_at)
  const regStart = at(event?.reg_start_at)
  const regEnd = at(event?.reg_end_at)
  return {
    name: event?.name ?? '',
    category: event?.category ?? '',
    description: event?.description ?? '',
    mode: event?.mode ?? 'offline',
    venue: event?.venue ?? '',
    online_link: event?.online_link ?? '',
    start_date: start.date,
    start_time: start.time,
    end_date: end.date,
    end_time: end.time,
    timezone: tz,
    organizer_name: event?.organizer_name ?? '',
    contact_email: event?.contact_email ?? '',
    contact_phone: event?.contact_phone ?? '',
    max_registrations: event?.max_registrations?.toString() ?? '',
    reg_start: regStart.date && `${regStart.date}T${regStart.time}`,
    reg_end: regEnd.date && `${regEnd.date}T${regEnd.time}`,
  }
}

function toPayload(v: FormValues): EventInput & { name: string } {
  const orNull = (s: string) => s || null
  const local = (s: string) => (s ? zonedToIso(s.slice(0, 10), s.slice(11, 16), v.timezone) : null)
  return {
    name: v.name,
    category: orNull(v.category),
    description: orNull(v.description),
    mode: v.mode,
    venue: orNull(v.venue),
    online_link: orNull(v.online_link),
    starts_at: zonedToIso(v.start_date, v.start_time, v.timezone),
    ends_at: zonedToIso(v.end_date, v.end_time, v.timezone),
    timezone: v.timezone,
    organizer_name: orNull(v.organizer_name),
    contact_email: orNull(v.contact_email),
    contact_phone: orNull(v.contact_phone),
    max_registrations: v.max_registrations ? Number(v.max_registrations) : null,
    reg_start_at: local(v.reg_start),
    reg_end_at: local(v.reg_end),
  }
}

interface DetailsStepProps {
  event?: OrgEvent
  onSaved: (event: OrgEvent, created: boolean) => void
  submitLabel?: string
}

export function DetailsStep({ event, onSaved, submitLabel }: DetailsStepProps) {
  const queryClient = useQueryClient()
  const timezones = useMemo(() => timezoneOptions(), [])

  const {
    register,
    handleSubmit,
    setError,
    control,
    setValue,
    getValues,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormInput, unknown, FormValues>({ resolver: zodResolver(schema), defaultValues: toFormValues(event) })
  const mode = useWatch({ control, name: 'mode' })

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      event ? updateEvent(event.id, toPayload(values)) : createEvent(toPayload(values)),
    onSuccess: (saved) => {
      queryClient.setQueryData(['events', saved.id], saved)
      queryClient.invalidateQueries({ queryKey: ['events', 'list'] })
      reset(toFormValues(saved)) // the saved values become the new baseline for isDirty
      if (!event) toast.success('Draft created.')
      onSaved(saved, !event)
    },
    onError: (error) => {
      const fields = getFieldErrors(error)
      for (const [key, message] of Object.entries(fields)) {
        setError(SERVER_FIELDS[key] ?? (key as FieldName), { message })
      }
    },
  })

  function onSubmit(values: FormValues) {
    // Nothing changed on an existing event: just move on.
    if (event && !isDirty) onSaved(event, false)
    else mutation.mutate(values)
  }

  const a11y = (name: FieldName) => ({
    'aria-invalid': !!errors[name],
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  })
  const hasFieldErrors = Object.keys(getFieldErrors(mutation.error)).length > 0

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-6">
      {mutation.isError && !hasFieldErrors && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {getErrorMessage(mutation.error)}
        </p>
      )}

      <section className="grid gap-4">
        <h2 className="font-medium">Basics</h2>
        <FormField id="name" label="Event name" required error={errors.name?.message}>
          <Input id="name" placeholder="TechFest 2027" {...a11y('name')} {...register('name')} />
        </FormField>
        <FormField id="category" label="Category" error={errors.category?.message} hint="For example: Workshop, Hackathon, Meetup.">
          <Input id="category" {...a11y('category')} {...register('category')} />
        </FormField>
        <FormField id="description" label="Description" error={errors.description?.message}>
          <Textarea id="description" rows={4} {...a11y('description')} {...register('description')} />
        </FormField>
      </section>

      <section className="grid gap-4">
        <h2 className="font-medium">Date and time</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="start_date" label="Start date" required error={errors.start_date?.message}>
            <Input
              id="start_date"
              type="date"
              {...a11y('start_date')}
              {...register('start_date', {
                // Most events are one day: copy the start date until an end date is picked.
                onChange: (e) => !getValues('end_date') && setValue('end_date', e.target.value),
              })}
            />
          </FormField>
          <FormField id="start_time" label="Start time" required error={errors.start_time?.message}>
            <Input id="start_time" type="time" {...a11y('start_time')} {...register('start_time')} />
          </FormField>
          <FormField id="end_date" label="End date" required error={errors.end_date?.message}>
            <Input id="end_date" type="date" {...a11y('end_date')} {...register('end_date')} />
          </FormField>
          <FormField id="end_time" label="End time" required error={errors.end_time?.message}>
            <Input id="end_time" type="time" {...a11y('end_time')} {...register('end_time')} />
          </FormField>
        </div>
        <FormField id="timezone" label="Timezone" required error={errors.timezone?.message} hint="Times above are in this timezone.">
          <NativeSelect id="timezone" className="w-full" {...a11y('timezone')} {...register('timezone')}>
            {timezones.map((tz) => (
              <NativeSelectOption key={tz} value={tz}>
                {tz}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
      </section>

      <section className="grid gap-4">
        <h2 className="font-medium">Location</h2>
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium">Event mode</legend>
          <div className="flex gap-4">
            {(['offline', 'online'] as const).map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input type="radio" value={m} className="size-4 accent-primary" {...register('mode')} />
                {m === 'offline' ? 'In person' : 'Online'}
              </label>
            ))}
          </div>
        </fieldset>
        {mode === 'offline' ? (
          <FormField id="venue" label="Venue" required error={errors.venue?.message}>
            <Input id="venue" placeholder="Main Auditorium, KGRCET" {...a11y('venue')} {...register('venue')} />
          </FormField>
        ) : (
          <FormField id="online_link" label="Online link" required error={errors.online_link?.message}>
            <Input id="online_link" type="url" placeholder="https://meet.example.com/..." {...a11y('online_link')} {...register('online_link')} />
          </FormField>
        )}
      </section>

      <section className="grid gap-4">
        <h2 className="font-medium">Organizer and contact</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="organizer_name" label="Organizer name" error={errors.organizer_name?.message}>
            <Input id="organizer_name" {...a11y('organizer_name')} {...register('organizer_name')} />
          </FormField>
          <FormField id="contact_email" label="Contact email" error={errors.contact_email?.message}>
            <Input id="contact_email" type="email" {...a11y('contact_email')} {...register('contact_email')} />
          </FormField>
          <FormField id="contact_phone" label="Contact phone" error={errors.contact_phone?.message}>
            <Input id="contact_phone" type="tel" {...a11y('contact_phone')} {...register('contact_phone')} />
          </FormField>
        </div>
      </section>

      <section className="grid gap-4">
        <h2 className="font-medium">Registration</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="reg_start" label="Registration opens" error={errors.reg_start?.message} hint="Optional. Empty means as soon as you publish.">
            <Input id="reg_start" type="datetime-local" {...a11y('reg_start')} {...register('reg_start')} />
          </FormField>
          <FormField id="reg_end" label="Registration closes" error={errors.reg_end?.message} hint="Optional. Empty means when the event ends.">
            <Input id="reg_end" type="datetime-local" {...a11y('reg_end')} {...register('reg_end')} />
          </FormField>
          <FormField
            id="max_registrations"
            label="Total capacity"
            error={errors.max_registrations?.message}
            hint="Optional. Empty means the sum of all ticket quantities."
          >
            <Input id="max_registrations" type="number" min={1} inputMode="numeric" {...a11y('max_registrations')} {...register('max_registrations')} />
          </FormField>
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner className="text-current" />}
          {submitLabel ?? (event ? 'Save and continue' : 'Create draft and continue')}
        </Button>
      </div>
    </form>
  )
}
