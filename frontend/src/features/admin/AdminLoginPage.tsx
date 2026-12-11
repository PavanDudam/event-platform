import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { adminLogin, adminTokenStorage } from '@/api/admin'
import { getErrorMessage } from '@/api/client'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { emailSchema } from '@/lib/validation'

const schema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.'),
})
type Values = z.infer<typeof schema>

/** /admin/login — platform owner login. There is no admin sign-up; the account is created by the seed script. */
export function AdminLoginPage() {
  const navigate = useNavigate()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) })

  const mutation = useMutation({
    mutationFn: (v: Values) => adminLogin(v.email, v.password),
    onSuccess: (res) => {
      adminTokenStorage.set(res.access_token)
      navigate('/admin', { replace: true })
    },
  })

  if (adminTokenStorage.get()) return <Navigate to="/admin" replace />

  return (
    <AuthLayout
      title="Admin log in"
      description="Platform owner access: all organizations and events."
      footer={
        <Link to="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Organization log in
        </Link>
      }
    >
      <form noValidate onSubmit={handleSubmit((v) => mutation.mutate(v))} className="grid gap-4">
        {mutation.isError && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {getErrorMessage(mutation.error)}
          </p>
        )}
        <FormField id="email" label="Email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
        </FormField>
        <FormField id="password" label="Password" error={errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'password-error' : undefined}
            {...register('password')}
          />
        </FormField>
        <Button type="submit" disabled={mutation.isPending} className="w-full">
          {mutation.isPending && <Spinner className="text-current" />}
          Log in
        </Button>
      </form>
    </AuthLayout>
  )
}
