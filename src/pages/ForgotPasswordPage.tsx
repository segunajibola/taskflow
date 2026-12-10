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
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/lib/validation/auth-schemas'
import { authService } from '@/services/auth.service'
import { friendlyMessage } from '@/utils/auth-errors'

export default function ForgotPasswordPage() {
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setError(null)
    try {
      await authService.requestPasswordReset(email)
      setSentTo(email)
    } catch (err) {
      setError(friendlyMessage(err))
    }
  })

  const footer = (
    <>
      Remembered it? <TextLink to="/login">Back to log in</TextLink>
    </>
  )

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" footer={footer}>
        <div className="flex flex-col gap-4">
          <Alert>
            <MailCheck aria-hidden />
            <AlertTitle>Reset link sent</AlertTitle>
            <AlertDescription>
              {/* Same message whether or not the account exists, so this page
                  can't be used to find out who has an account. */}
              <p>
                If an account exists for <strong className="text-foreground">{sentTo}</strong>,
                you'll get an email with a link to set a new password. The link expires after a
                while, so use it soon.
              </p>
            </AlertDescription>
          </Alert>
          <Button variant="outline" onClick={() => setSentTo(null)}>
            Didn't get it? Try again
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      description="Enter your email and we'll send you a link to reset it."
      footer={footer}
    >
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

        {error && <FormError>{error}</FormError>}

        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1">
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          {isSubmitting ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
    </AuthLayout>
  )
}
