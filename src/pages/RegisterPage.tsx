import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, MailCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { AuthLayout } from '@/components/auth/AuthLayout'
import { FormError } from '@/components/auth/FormError'
import { TextLink } from '@/components/auth/TextLink'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { markKnownDevice } from '@/lib/known-device'
import { registerSchema, type RegisterValues } from '@/lib/validation/auth-schemas'
import { authService } from '@/services/auth.service'
import { friendlyMessage } from '@/utils/auth-errors'

export default function RegisterPage() {
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    try {
      const result = await authService.signUp(values)
      if (result === 'already_registered') {
        markKnownDevice()
        setError('An account with this email already exists. Try logging in instead.')
      } else if (result === 'confirm_email') {
        // They have an account now; next time "/" goes to log in.
        markKnownDevice()
        setSentTo(values.email)
      }
      // 'signed_in': the route guard takes the new user to the dashboard.
    } catch (err) {
      setError(friendlyMessage(err))
    }
  })

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" footer={<TextLink to="/login">Back to log in</TextLink>}>
        <Alert>
          <MailCheck aria-hidden />
          <AlertTitle>Your account is almost ready</AlertTitle>
          <AlertDescription>
            <p>
              We sent a confirmation link to <strong className="text-foreground">{sentTo}</strong>.
              Open it to finish creating your account. It may take a minute to arrive; check your
              spam folder too.
            </p>
          </AlertDescription>
        </Alert>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create your account"
      description="Start organising your day."
      footer={
        <>
          Already have an account? <TextLink to="/login">Log in</TextLink>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField id="fullName" label="Full name" error={errors.fullName?.message}>
          <Input
            id="fullName"
            autoComplete="name"
            autoCapitalize="words"
            aria-invalid={!!errors.fullName}
            aria-describedby={errors.fullName ? 'fullName-error' : undefined}
            {...form.register('fullName')}
          />
        </FormField>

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
          hint="At least 8 characters, with letters and numbers."
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'password-error' : 'password-hint'}
            {...form.register('password')}
          />
        </FormField>

        <FormField id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            aria-invalid={!!errors.confirmPassword}
            aria-describedby={errors.confirmPassword ? 'confirmPassword-error' : undefined}
            {...form.register('confirmPassword')}
          />
        </FormField>

        {error && <FormError>{error}</FormError>}

        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1">
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  )
}
