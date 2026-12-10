import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useState, type ChangeEvent } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { signup } from '@/api/auth'
import { getErrorMessage, getFieldErrors } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { checkImage, emailSchema, phoneSchema } from '@/lib/validation'

import { AuthLayout } from './AuthLayout'

const schema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters.').max(120, 'At most 120 characters.'),
  email: emailSchema,
  phone: phoneSchema,
  password: z.string().min(8, 'At least 8 characters.').max(72, 'At most 72 characters.'),
  description: z.string().trim().max(2000, 'At most 2000 characters.').optional(),
})
type SignupValues = z.infer<typeof schema>
const FIELDS = ['name', 'email', 'phone', 'password', 'description'] as const

export function SignupPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [logo, setLogo] = useState<File | null>(null)
  const [logoError, setLogoError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, SignupValues>({ resolver: zodResolver(schema) })

  const mutation = useMutation({
    mutationFn: (values: SignupValues) => signup({ ...values, logo }),
    onSuccess: (auth) => {
      signIn(auth)
      navigate('/app/dashboard', { replace: true })
    },
    onError: (error) => {
      // Show server-side field errors inline, next to the field they belong to.
      const fields = getFieldErrors(error)
      for (const name of FIELDS) {
        if (fields[name]) setError(name, { message: fields[name] })
      }
      if (fields.logo) setLogoError(fields.logo)
    },
  })

  function onLogoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    const error = file ? checkImage(file) : null
    setLogoError(error)
    setLogo(error ? null : file)
  }

  const fieldError = (name: (typeof FIELDS)[number]) => ({
    'aria-invalid': !!errors[name],
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  })
  const hasFieldErrors = Object.keys(getFieldErrors(mutation.error)).length > 0

  return (
    <AuthLayout
      title="Create your organization"
      description="Sign up to create events and collect registrations."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
            Log in
          </Link>
        </span>
      }
    >
      <form noValidate onSubmit={handleSubmit((v) => !logoError && mutation.mutate(v))} className="grid gap-4">
        {mutation.isError && !hasFieldErrors && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {getErrorMessage(mutation.error)}
          </p>
        )}
        <FormField id="name" label="Organization name" required error={errors.name?.message}>
          <Input id="name" autoComplete="organization" {...fieldError('name')} {...register('name')} />
        </FormField>
        <FormField id="email" label="Email" required error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" {...fieldError('email')} {...register('email')} />
        </FormField>
        <FormField id="phone" label="Phone" required error={errors.phone?.message}>
          <Input id="phone" type="tel" autoComplete="tel" {...fieldError('phone')} {...register('phone')} />
        </FormField>
        <FormField
          id="password"
          label="Password"
          required
          error={errors.password?.message}
          hint="At least 8 characters."
        >
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            {...fieldError('password')}
            {...register('password')}
          />
        </FormField>
        <FormField id="logo" label="Logo" error={logoError ?? undefined} hint="Optional. JPEG, PNG or WebP, up to 2 MB.">
          <Input
            id="logo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-invalid={!!logoError}
            aria-describedby={logoError ? 'logo-error' : undefined}
            onChange={onLogoChange}
          />
        </FormField>
        <FormField id="description" label="Description" error={errors.description?.message}>
          <Textarea
            id="description"
            rows={3}
            placeholder="What does your organization do?"
            {...fieldError('description')}
            {...register('description')}
          />
        </FormField>
        <Button type="submit" disabled={mutation.isPending} className="w-full">
          {mutation.isPending && <Spinner className="text-current" />}
          Create account
        </Button>
      </form>
    </AuthLayout>
  )
}
