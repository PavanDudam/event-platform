import { z } from 'zod'

import type { FormFieldDef } from '@/types/api'

import { PHONE_RE } from './validation'

// Builds the client-side Zod schema from an event's form_schema. Mirrors
// backend/app/services/form_validation.py; the server stays the authority.

const DEFAULT_MAX = { text: 200, textarea: 2000 } as const

function fieldSchema(f: FormFieldDef): z.ZodType {
  const rules = f.validation ?? {}

  if (f.type === 'checkbox') {
    const options = f.options ?? []
    return z
      .array(z.string())
      .refine((v) => v.every((x) => options.includes(x)), 'Pick from the listed options.')
      .refine((v) => !f.required || v.length > 0, 'Pick at least one.')
  }

  const base = z.string()
  const check = (fn: (v: string) => true | string) =>
    base.superRefine((v, ctx) => {
      const result = fn(v)
      if (result !== true) ctx.addIssue({ code: 'custom', message: result })
    })

  return check((raw) => {
    const v = raw.trim()
    if (!v) return f.required ? 'This field is required.' : true
    switch (f.type) {
      case 'text':
      case 'textarea': {
        const max = rules.max_length ?? DEFAULT_MAX[f.type]
        if (v.length > max) return `At most ${max} characters.`
        if (rules.min_length && v.length < rules.min_length) return `At least ${rules.min_length} characters.`
        return true
      }
      case 'email':
        return (v.length <= 254 && z.email().safeParse(v).success) || 'Enter a valid email.'
      case 'phone':
        return PHONE_RE.test(v.replace(/[\s\-()]/g, '')) || 'Enter a valid phone number.'
      case 'number': {
        const n = Number(v)
        if (!Number.isFinite(n)) return 'Enter a number.'
        if (rules.min != null && n < rules.min) return `Must be at least ${rules.min}.`
        if (rules.max != null && n > rules.max) return `Must be at most ${rules.max}.`
        return true
      }
      case 'dropdown':
      case 'radio':
        return (f.options ?? []).includes(v) || 'Pick from the listed options.'
      case 'date':
        return (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))) || 'Enter a valid date.'
    }
    return true
  })
}

export function buildAnswersSchema(fields: FormFieldDef[]) {
  return z.object(Object.fromEntries(fields.map((f) => [f.key, fieldSchema(f)])))
}

export function emptyAnswers(fields: FormFieldDef[]): Record<string, string | string[]> {
  return Object.fromEntries(fields.map((f) => [f.key, f.type === 'checkbox' ? [] : '']))
}
