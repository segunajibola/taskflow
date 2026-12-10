// Pure helper (no imports) so it can be unit-tested with plain Node.

export interface AuthRedirectInfo {
  /** Path the user landed on, e.g. "/reset-password" */
  path: string
  /** "recovery", "signup", "email_change", ... when arriving from an email link */
  type: string | null
  /** Set when Supabase sent the user back with an error (e.g. expired link) */
  errorCode: string | null
  errorDescription: string | null
  /** Present when the email template uses {{ .TokenHash }} links */
  tokenHash: string | null
}

/**
 * Supabase puts auth info in the URL hash (#access_token=...&type=recovery)
 * or, for some flows, in the query string (?token_hash=...&type=recovery).
 * Errors arrive as #error=access_denied&error_code=otp_expired&error_description=...
 */
export function parseAuthRedirect(path: string, search: string, hash: string): AuthRedirectInfo {
  const h = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
  const q = new URLSearchParams(search)
  const get = (key: string) => h.get(key) ?? q.get(key)

  return {
    path,
    type: get('type'),
    errorCode: get('error_code') ?? get('error'),
    errorDescription: get('error_description'),
    tokenHash: q.get('token_hash'),
  }
}

/** true when the app was opened from a password-reset email link */
export function isRecoveryLanding(info: AuthRedirectInfo): boolean {
  return info.type === 'recovery' && info.errorCode === null
}
