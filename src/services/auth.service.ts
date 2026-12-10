import { getSupabase } from '@/lib/supabase'
import { detectTimeZone } from '@/utils/timezone'

export interface SignUpInput {
  email: string
  password: string
  fullName: string
}

export interface SignInInput {
  email: string
  password: string
}

/**
 * - signed_in: account created and logged straight in (email confirmation off)
 * - confirm_email: account created; user must click the link we emailed
 * - already_registered: that email already has an account
 */
export type SignUpResult = 'signed_in' | 'confirm_email' | 'already_registered'

const origin = () => window.location.origin

export const authService = {
  async signUp({ email, password, fullName }: SignUpInput): Promise<SignUpResult> {
    const { data, error } = await getSupabase().auth.signUp({
      email,
      password,
      options: {
        // Stored in the user's auth metadata. A database trigger copies these
        // into the profiles table, so the profile never depends on this page.
        data: { full_name: fullName, timezone: detectTimeZone() },
        emailRedirectTo: `${origin()}/dashboard`,
      },
    })
    if (error) throw error
    if (data.session) return 'signed_in'
    // With email confirmation on, Supabase hides whether the email is taken
    // by returning a user with no identities instead of an error.
    if (data.user && data.user.identities?.length === 0) return 'already_registered'
    return 'confirm_email'
  },

  async signIn({ email, password }: SignInInput) {
    const { data, error } = await getSupabase().auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  },

  async resendConfirmation(email: string) {
    const { error } = await getSupabase().auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${origin()}/dashboard` },
    })
    if (error) throw error
  },

  /** Clears this device's session. */
  async signOut() {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' })
    if (error) throw error
  },

  /** Emails a reset link that brings the user back to /reset-password. */
  async requestPasswordReset(email: string) {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: `${origin()}/reset-password`,
    })
    if (error) throw error
  },

  /** For reset links built with {{ .TokenHash }} (optional email template). */
  async verifyRecoveryToken(tokenHash: string) {
    const { error } = await getSupabase().auth.verifyOtp({
      token_hash: tokenHash,
      type: 'recovery',
    })
    if (error) throw error
  },

  /**
   * Sets a new password for the signed-in (recovering) user, then signs out
   * every OTHER device, in case someone else had access to the old password.
   */
  async updatePassword(password: string) {
    const supabase = getSupabase()
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
    // Best effort: a failure here shouldn't undo a successful reset.
    await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined)
  },
}
