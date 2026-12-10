// Turns Supabase / network errors into plain-English messages.
// Pure (no imports) so it can be unit-tested with plain Node.

export type ErrorKind =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'email_taken'
  | 'weak_password'
  | 'same_password'
  | 'rate_limited'
  | 'link_expired'
  | 'session_expired'
  | 'network'
  | 'invalid_timezone'
  | 'permission'
  | 'duplicate'
  | 'invalid_data'
  | 'unknown'

export interface FriendlyError {
  kind: ErrorKind
  message: string
}

interface ErrorLike {
  name?: unknown
  code?: unknown
  status?: unknown
  message?: unknown
}

function asErrorLike(error: unknown): ErrorLike {
  return error && typeof error === 'object' ? (error as ErrorLike) : {}
}

/** true for errors that mean "your login is no longer valid" */
export function isSessionError(error: unknown): boolean {
  const e = asErrorLike(error)
  const code = typeof e.code === 'string' ? e.code : ''
  const message = typeof e.message === 'string' ? e.message.toLowerCase() : ''
  return (
    e.status === 401 ||
    code === 'PGRST301' || // JWT invalid
    code === 'PGRST303' || // JWT expired
    code === 'session_not_found' ||
    code === 'session_expired' ||
    code === 'refresh_token_not_found' ||
    code === 'refresh_token_already_used' ||
    message.includes('jwt expired') ||
    message.includes('invalid refresh token')
  )
}

function isNetworkError(e: ErrorLike): boolean {
  const message = typeof e.message === 'string' ? e.message.toLowerCase() : ''
  return (
    e.name === 'AuthRetryableFetchError' ||
    (e.name === 'TypeError' && message.includes('fetch')) ||
    message.includes('failed to fetch') ||
    message.includes('fetch failed') || // Node's wording
    message.includes('network request failed') ||
    message.includes('networkerror') || // Firefox's wording
    message.includes('load failed') // Safari's wording
  )
}

/** true when the request never reached the server (offline, DNS, dropped connection). */
export function isNetworkFailure(error: unknown): boolean {
  return isNetworkError(asErrorLike(error))
}

export function toFriendlyError(error: unknown): FriendlyError {
  const e = asErrorLike(error)
  const code = typeof e.code === 'string' ? e.code : ''
  const message = typeof e.message === 'string' ? e.message : ''
  const lower = message.toLowerCase()

  if (isNetworkError(e)) {
    return {
      kind: 'network',
      message: "Can't reach the server. Check your internet connection and try again.",
    }
  }

  switch (code) {
    case 'invalid_credentials':
      return { kind: 'invalid_credentials', message: 'Incorrect email or password.' }
    case 'email_not_confirmed':
      return {
        kind: 'email_not_confirmed',
        message: 'Please confirm your email first. Check your inbox for the link.',
      }
    case 'user_already_exists':
    case 'email_exists':
      return {
        kind: 'email_taken',
        message: 'An account with this email already exists. Try logging in instead.',
      }
    case 'weak_password':
      return {
        kind: 'weak_password',
        message: 'That password is too weak. Use at least 8 characters with letters and numbers.',
      }
    case 'same_password':
      return {
        kind: 'same_password',
        message: 'Your new password must be different from your current one.',
      }
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
    case 'over_sms_send_rate_limit':
      return {
        kind: 'rate_limited',
        message: 'Too many attempts. Please wait a minute and try again.',
      }
    case 'otp_expired':
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'bad_code_verifier':
      return {
        kind: 'link_expired',
        message: 'This link is invalid or has expired. Please request a new one.',
      }
    case '22023': // raised by our profile time-zone check in the database
      return { kind: 'invalid_timezone', message: "That time zone isn't recognised." }
    case '23505': // unique_violation
      return { kind: 'duplicate', message: 'That already exists. Try a different name.' }
    case '23514': // check_violation
    case '23503': // foreign_key_violation (e.g. category deleted meanwhile)
    case '22P02': // invalid input syntax
      return { kind: 'invalid_data', message: 'Some of the details are not valid. Please check and try again.' }
    case '42501':
      return { kind: 'permission', message: "You don't have permission to do that." }
  }

  if (isSessionError(error)) {
    return { kind: 'session_expired', message: 'Your session has expired. Please log in again.' }
  }
  if (e.status === 429 || lower.includes('rate limit')) {
    return { kind: 'rate_limited', message: 'Too many attempts. Please wait a minute and try again.' }
  }
  // Older Supabase versions don't send codes; fall back to the message text.
  if (lower.includes('invalid login credentials')) {
    return { kind: 'invalid_credentials', message: 'Incorrect email or password.' }
  }
  if (lower.includes('already registered')) {
    return {
      kind: 'email_taken',
      message: 'An account with this email already exists. Try logging in instead.',
    }
  }
  if (lower.includes('password should') || lower.includes('password is known')) {
    return {
      kind: 'weak_password',
      message: 'That password is too weak. Use at least 8 characters with letters and numbers.',
    }
  }

  return { kind: 'unknown', message: 'Something went wrong. Please try again.' }
}

/** Shortcut for UIs that only need the sentence. */
export function friendlyMessage(error: unknown): string {
  return toFriendlyError(error).message
}
