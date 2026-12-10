import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { login } from '@/api/auth'
import { getErrorMessage } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import { FormField } from '@/components/common/FormField'
import { Spinner } from '@/components/common/Spinner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { emailSchema } from '@/lib/validation'

import { AuthLayout } from './AuthLayout'

const schema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.'),
})
type LoginValues = z.infer<typeof schema>

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/app/dashboard'

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(schema) })

  const mutation = useMutation({
    mutationFn: (values: LoginValues) => login(values.email, values.password),
    onSuccess: (auth) => {
      signIn(auth)
      navigate(redirectTo, { replace: true })
    },
  })

  return (
    <AuthLayout
      title="Log in"
      description="Manage your organization's events."
      footer={
        <span>
          New here?{' '}
          <Link to="/signup" className="font-medium text-foreground underline-offset-4 hover:underline">
            Create an organization account
          </Link>
        </span>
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
            autoComplete="email"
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
