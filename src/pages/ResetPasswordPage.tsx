import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Loader2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'

import { AuthLayout } from '@/components/auth/AuthLayout'
import { FormError } from '@/components/auth/FormError'
import { TextLink } from '@/components/auth/TextLink'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { PasswordInput } from '@/components/ui/password-input'
import { useAuth } from '@/hooks/useAuth'
import { initialAuthRedirect } from '@/lib/supabase'
import { resetPasswordSchema, type ResetPasswordValues } from '@/lib/validation/auth-schemas'
import { authService } from '@/services/auth.service'
import { friendlyMessage, toFriendlyError } from '@/utils/auth-errors'
import { RESET_PATH } from '@/utils/route-guards'

// Info carried by the email link, if the app was opened on this page from it.
const landing = initialAuthRedirect.path === RESET_PATH ? initialAuthRedirect : null
const landingError = landing?.errorCode
  ? toFriendlyError({ code: landing.errorCode === 'access_denied' ? 'otp_expired' : landing.errorCode })
      .message
  : null
const tokenHashToVerify =
  landing && !landing.errorCode && landing.type === 'recovery' ? landing.tokenHash : null

export default function ResetPasswordPage() {
  const { user, loading, isRecovery, finishRecovery } = useAuth()
  const [verifying, setVerifying] = useState(tokenHashToVerify !== null)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const verifyStarted = useRef(false)

  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })
  const { errors, isSubmitting } = form.formState

  // Links built from {{ .TokenHash }} must be exchanged for a session here.
  useEffect(() => {
    if (!tokenHashToVerify || verifyStarted.current) return
    verifyStarted.current = true
    // Don't leave a usable token in the address bar / history.
    window.history.replaceState(null, '', RESET_PATH)
    authService
      .verifyRecoveryToken(tokenHashToVerify)
      .catch((err: unknown) => setVerifyError(friendlyMessage(err)))
      .finally(() => setVerifying(false))
  }, [])

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setSubmitError(null)
    try {
      await authService.updatePassword(password)
      setDone(true)
    } catch (err) {
      setSubmitError(friendlyMessage(err))
    }
  })

  if (done) {
    return (
      <AuthLayout title="Password updated">
        <div className="flex flex-col gap-4">
          <Alert>
            <CheckCircle2 className="text-status-completed" aria-hidden />
            <AlertTitle>You're all set</AlertTitle>
            <AlertDescription>
              Your new password is saved. For safety, you've been signed out on your other devices.
            </AlertDescription>
          </Alert>
          {/* Leaving recovery mode lets the route guard take the user to the dashboard. */}
          <Button size="lg" onClick={finishRecovery}>
            Continue to Taskflow
          </Button>
        </div>
      </AuthLayout>
    )
  }

  const invalidMessage =
    landingError ??
    verifyError ??
    (!loading && !verifying && !(user && isRecovery)
      ? 'This reset link is invalid or has already been used. Please request a new one.'
      : null)

  if (invalidMessage) {
    return (
      <AuthLayout title="Link not valid" footer={<TextLink to="/login">Back to log in</TextLink>}>
        <div className="flex flex-col gap-4">
          <Alert variant="destructive">
            <TriangleAlert aria-hidden />
            <AlertDescription>{invalidMessage}</AlertDescription>
          </Alert>
          <Button asChild size="lg">
            <Link to="/forgot-password">Request a new link</Link>
          </Button>
        </div>
      </AuthLayout>
    )
  }

  if (loading || verifying) {
    return (
      <AuthLayout title="Checking your link…">
        <div className="flex justify-center py-6" role="status">
          <Loader2 className="text-muted-foreground size-6 animate-spin" aria-hidden />
          <span className="sr-only">Checking your reset link</span>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Set a new password"
      description={user?.email ? `For ${user.email}` : undefined}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField
          id="password"
          label="New password"
          error={errors.password?.message}
          hint="At least 8 characters, with letters and numbers."
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            autoFocus
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'password-error' : 'password-hint'}
            {...form.register('password')}
          />
        </FormField>

        <FormField
          id="confirmPassword"
          label="Confirm new password"
          error={errors.confirmPassword?.message}
        >
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            aria-invalid={!!errors.confirmPassword}
            aria-describedby={errors.confirmPassword ? 'confirmPassword-error' : undefined}
            {...form.register('confirmPassword')}
          />
        </FormField>

        {submitError && <FormError>{submitError}</FormError>}

        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1">
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          {isSubmitting ? 'Saving…' : 'Save new password'}
        </Button>
      </form>
    </AuthLayout>
  )
}
