// Decides who may see which screen. Pure (no imports) so it can be unit-tested.

/**
 * protected  - signed-in users only (dashboard, calendar, progress, settings)
 * guest      - signed-out users only (login, register, forgot password)
 * recovery   - the reset-password page: open while completing a reset
 */
export type RouteAccess = 'protected' | 'guest' | 'recovery'

export interface GuardState {
  /** still restoring the saved session */
  loading: boolean
  authenticated: boolean
  /** user arrived through a password-reset link */
  isRecovery: boolean
}

export type GuardDecision =
  | { kind: 'wait' }
  | { kind: 'allow' }
  | { kind: 'redirect'; to: string }

export const HOME_PATH = '/dashboard'
export const LOGIN_PATH = '/login'
export const RESET_PATH = '/reset-password'

export function decideAccess(
  access: RouteAccess,
  state: GuardState,
  /** where a guest was trying to go before being sent to login */
  returnTo?: string | null,
): GuardDecision {
  if (state.loading) return { kind: 'wait' }

  switch (access) {
    case 'protected':
      return state.authenticated ? { kind: 'allow' } : { kind: 'redirect', to: LOGIN_PATH }

    case 'guest':
      if (!state.authenticated) return { kind: 'allow' }
      // Mid password reset: finish that first.
      if (state.isRecovery) return { kind: 'redirect', to: RESET_PATH }
      return { kind: 'redirect', to: safeReturnPath(returnTo) }

    case 'recovery':
      // Signed in normally (not via a reset link) -> nothing to do here.
      if (state.authenticated && !state.isRecovery) return { kind: 'redirect', to: HOME_PATH }
      // Otherwise the page itself shows the form, a "verifying" state, or
      // an "invalid / expired link" message.
      return { kind: 'allow' }
  }
}

/** Only allow in-app paths, never another site (prevents open redirects). */
export function safeReturnPath(path: string | null | undefined): string {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return HOME_PATH
  const authPages = ['/login', '/register', '/forgot-password', '/reset-password']
  if (authPages.some((p) => path === p || path.startsWith(p + '?'))) return HOME_PATH
  return path
}

// ------------------------------------------------------------ start page

export const LANDING_PATH = '/welcome'

export interface StartState {
  loading: boolean
  authenticated: boolean
  /** this browser has been used with an account before (see lib/known-device) */
  knownDevice: boolean
  /** opened as the installed app (home screen / desktop app) */
  installed: boolean
}

/**
 * What opening Taskflow at "/" shows:
 * - signed in                    -> the dashboard
 * - signed out, but this device has had an account, or the app is installed
 *                                -> log in (the landing page has done its job)
 * - anyone else (first visit)    -> the landing page ('allow')
 */
export function decideStart(state: StartState): GuardDecision {
  if (state.loading) return { kind: 'wait' }
  if (state.authenticated) return { kind: 'redirect', to: HOME_PATH }
  if (state.knownDevice || state.installed) return { kind: 'redirect', to: LOGIN_PATH }
  return { kind: 'allow' }
}
