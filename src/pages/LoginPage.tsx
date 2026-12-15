import { zodResolver } from '@hookform/resolvers/zod'
import { Info, Loader2, MailCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { AuthLayout } from '@/components/auth/AuthLayout'
import { FormError } from '@/components/auth/FormError'
import { TextLink } from '@/components/auth/TextLink'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { useAuth } from '@/hooks/useAuth'
import { loginSchema, type LoginValues } from '@/lib/validation/auth-schemas'
import { authService } from '@/services/auth.service'
import { toFriendlyError, type FriendlyError } from '@/utils/auth-errors'

export default function LoginPage() {
  const { sessionExpired, linkError, dismissNotices } = useAuth()
  const [error, setError] = useState<FriendlyError | null>(null)
  const [resent, setResent] = useState(false)
  const [resending, setResending] = useState(false)

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    setResent(false)
    try {
      await authService.signIn(values)
      dismissNotices()
      // The route guard moves the user to the dashboard (or where they were going).
    } catch (err) {
      setError(toFriendlyError(err))
    }
  })

  const resend = async () => {
    setResending(true)
    try {
      await authService.resendConfirmation(form.getValues('email').trim())
      setResent(true)
      setError(null)
    } catch (err) {
      setError(toFriendlyError(err))
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      description="Log in to see your tasks."
      footer={
        <>
          Don't have an account? <TextLink to="/register">Create one</TextLink>
          <br />
          <TextLink to="/welcome" className="text-muted-foreground mt-2 inline-block font-normal">
            What is Taskflow?
          </TextLink>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {sessionExpired && (
          <Alert>
            <Info aria-hidden />
            <AlertDescription>Your session has expired. Please log in again.</AlertDescription>
          </Alert>
        )}
        {linkError && <FormError>{linkError}</FormError>}
        {resent && (
          <Alert>
            <MailCheck aria-hidden />
            <AlertDescription>We've sent a new confirmation link. Check your inbox.</AlertDescription>
          </Alert>
        )}

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <FormField id="email" label="Email" error={errors.email?.message}>
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...form.register('email')}
            />
          </FormField>

          <FormField
            id="password"
            label="Password"
            error={errors.password?.message}
            labelAction={
              <TextLink to="/forgot-password" className="text-muted-foreground text-xs font-normal">
                Forgot password?
              </TextLink>
            }
          >
            <PasswordInput
              id="password"
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'password-error' : undefined}
              {...form.register('password')}
            />
          </FormField>

          {error && (
            <FormError>
              {error.message}
              {error.kind === 'email_not_confirmed' && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  disabled={resending}
                  onClick={() => void resend()}
                >
                  {resending && <Loader2 className="animate-spin" aria-hidden />}
                  Resend confirmation email
                </Button>
              )}
            </FormError>
          )}

          <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1">
            {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
            {isSubmitting ? 'Logging in…' : 'Log in'}
          </Button>
        </form>
      </div>
    </AuthLayout>
  )
}
