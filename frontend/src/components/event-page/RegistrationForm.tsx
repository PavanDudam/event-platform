import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo } from 'react'
import { Controller, useForm, type Resolver } from 'react-hook-form'
import { z } from 'zod'

import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { buildAnswersSchema, emptyAnswers } from '@/lib/formSchema'
import type { FormFieldDef, PublicEvent } from '@/types/api'

export interface RegistrationInput {
  category_id: string
  answers: Record<string, string | string[]>
}

interface RegistrationFormProps {
  fields: FormFieldDef[]
  categories: PublicEvent['categories']
  /** Omit to render a non-submittable preview. */
  onSubmit?: (input: RegistrationInput) => void
  pending?: boolean
  /** Field errors from the server, keyed by field key (or "category_id"). */
  serverErrors?: Record<string, string>
}

const INPUT_TYPE: Partial<Record<FormFieldDef['type'], string>> = {
  text: 'text',
  email: 'email',
  phone: 'tel',
  number: 'number',
  date: 'date',
}

/** The registration form generated from an event's form_schema. Shared by the builder preview and the public page. */
export function RegistrationForm({ fields, categories, onSubmit, pending, serverErrors }: RegistrationFormProps) {
  const schema = useMemo(
    () =>
      z.object({
        category_id: z.string().min(1, 'Pick a ticket.'),
        answers: buildAnswersSchema(fields),
      }),
    [fields],
  )
  const available = categories.filter((c) => c.remaining > 0)

  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<RegistrationInput>({
    resolver: zodResolver(schema) as Resolver<RegistrationInput>,
    defaultValues: { category_id: available.length === 1 ? available[0].id : '', answers: emptyAnswers(fields) },
  })

  // The builder edits fields live: start over when the field list changes shape.
  const shape = fields.map((f) => `${f.key}:${f.type}`).join('|')
  useEffect(() => {
    reset({ category_id: available.length === 1 ? available[0].id : '', answers: emptyAnswers(fields) })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the field keys/types change
  }, [shape])

  useEffect(() => {
    for (const [key, message] of Object.entries(serverErrors ?? {})) {
      setError(key === 'category_id' ? 'category_id' : `answers.${key}`, { message })
    }
  }, [serverErrors, setError])

  const answerErrors = (errors.answers ?? {}) as Record<string, { message?: string } | undefined>
  const errorOf = (key: string) => answerErrors[key]?.message

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => onSubmit?.(values))}
      className="grid gap-4"
    >
      {categories.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium">
            Ticket<span className="text-destructive" aria-hidden> *</span>
          </legend>
          {categories.map((c) => (
            <label
              key={c.id}
              className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-checked:border-(--event-primary) has-disabled:cursor-not-allowed has-disabled:opacity-60"
            >
              <input
                type="radio"
                value={c.id}
                disabled={c.remaining === 0}
                className="mt-0.5 size-4 accent-(--event-primary)"
                {...register('category_id')}
              />
              <span className="grid flex-1 gap-0.5">
                <span className="font-medium">{c.name}</span>
                {c.description && <span className="text-muted-foreground">{c.description}</span>}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {c.remaining === 0 ? 'Sold out' : `${c.remaining} left`}
              </span>
            </label>
          ))}
          {errors.category_id?.message && (
            <p role="alert" className="text-sm text-destructive">
              {String(errors.category_id.message)}
            </p>
          )}
        </fieldset>
      )}

      {fields.map((f) => {
        const id = `answer-${f.key}`
        const error = errorOf(f.key)
        const a11y = { 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : undefined }
        const name = `answers.${f.key}` as const

        if (f.type === 'radio' || f.type === 'checkbox') {
          return (
            <fieldset key={f.key} className="grid gap-1.5" aria-describedby={a11y['aria-describedby']}>
              <legend className="mb-1.5 text-sm font-medium">
                {f.label}
                {f.required && <span className="text-destructive" aria-hidden> *</span>}
              </legend>
              <Controller
                control={control}
                name={name}
                render={({ field }) => (
                  <div className="grid gap-1.5">
                    {(f.options ?? []).map((option) => {
                      const checked =
                        f.type === 'radio' ? field.value === option : (field.value as string[]).includes(option)
                      return (
                        <label key={option} className="flex items-center gap-2 text-sm">
                          <input
                            type={f.type}
                            name={field.name}
                            checked={checked}
                            className="size-4 accent-(--event-primary)"
                            onChange={() =>
                              field.onChange(
                                f.type === 'radio'
                                  ? option
                                  : checked
                                    ? (field.value as string[]).filter((v) => v !== option)
                                    : [...(field.value as string[]), option],
                              )
                            }
                          />
                          {option}
                        </label>
                      )
                    })}
                  </div>
                )}
              />
              {error && (
                <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </fieldset>
          )
        }

        return (
          <FormField key={f.key} id={id} label={f.label} required={f.required} error={error}>
            {f.type === 'textarea' ? (
              <Textarea id={id} rows={3} placeholder={f.placeholder ?? undefined} {...a11y} {...register(name)} />
            ) : f.type === 'dropdown' ? (
              <NativeSelect id={id} className="w-full" {...a11y} {...register(name)}>
                <NativeSelectOption value="">{f.placeholder || 'Select…'}</NativeSelectOption>
                {(f.options ?? []).map((o) => (
                  <NativeSelectOption key={o} value={o}>
                    {o}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ) : (
              <Input
                id={id}
                type={INPUT_TYPE[f.type]}
                placeholder={f.placeholder ?? undefined}
                autoComplete={f.key === 'full_name' ? 'name' : f.key === 'email' ? 'email' : f.type === 'phone' ? 'tel' : undefined}
                {...a11y}
                {...register(name)}
              />
            )}
          </FormField>
        )
      })}

      <button
        type="submit"
        disabled={!onSubmit || pending || available.length === 0}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-(--event-primary) px-4 text-sm font-medium text-(--event-on-primary) transition hover:opacity-90 focus-visible:ring-3 focus-visible:ring-(--event-primary)/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending && <Spinner className="text-current" />}
        Register
      </button>
      {!onSubmit && <p className="text-center text-xs text-muted-foreground">Preview only: registration is disabled here.</p>}
    </form>
  )
}
