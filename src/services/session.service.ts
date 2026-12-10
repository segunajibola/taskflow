import { getSupabase } from '@/lib/supabase'
import { isSessionError } from '@/utils/auth-errors'

let inFlight: Promise<void> | null = null

/**
 * Called when any data request fails. If the failure means the login is no
 * longer valid, try one silent refresh; if that fails too, sign out on this
 * device. The auth listener then sends the user to /login with a
 * "session expired" message. Concurrent failures share one attempt.
 */
export function handlePossibleSessionError(error: unknown): void {
  if (!isSessionError(error) || inFlight) return
  inFlight = (async () => {
    const supabase = getSupabase()
    const { error: refreshError } = await supabase.auth.refreshSession()
    if (refreshError) await supabase.auth.signOut({ scope: 'local' })
  })()
    .catch(() => undefined)
    .finally(() => {
      inFlight = null
    })
}
