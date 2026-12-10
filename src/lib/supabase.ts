import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/database'
import { parseAuthRedirect, type AuthRedirectInfo } from '@/utils/auth-redirect'
import { env } from './env'

export const AUTH_STORAGE_KEY = 'taskflow-auth'

/**
 * Read any auth info from the URL (password-reset link, email confirmation,
 * or an "expired link" error) BEFORE the Supabase client starts, because the
 * client consumes the tokens and tidies the URL as soon as it's created.
 */
export const initialAuthRedirect: AuthRedirectInfo = parseAuthRedirect(
  window.location.pathname,
  window.location.search,
  window.location.hash,
)

/** Whether a saved login existed when the app opened (used to spot expired sessions). */
export const hadStoredSession: boolean = (() => {
  try {
    return localStorage.getItem(AUTH_STORAGE_KEY) !== null
  } catch {
    return false
  }
})()

/**
 * The single Supabase client for the browser, as Supabase recommends for a
 * single-page app. It only ever uses the public "anon" key; Row Level Security
 * in the database decides what each signed-in user can see. The service-role
 * key never appears in frontend code.
 *
 * Sessions are saved in localStorage, so you stay logged in across browser
 * restarts; the access token is refreshed automatically before it expires.
 *
 * `null` when the env vars are missing; the app shows a setup screen instead.
 */
export const supabase: SupabaseClient<Database> | null = env
  ? createClient<Database>(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: AUTH_STORAGE_KEY,
        // "implicit" makes email links (confirm signup, reset password) work
        // even when opened on a different device or browser from the one
        // that requested them, e.g. requested on a laptop, opened on a phone.
        flowType: 'implicit',
      },
    })
  : null

/** Use inside services: throws a clear error if Supabase isn't configured. */
export function getSupabase(): SupabaseClient<Database> {
  if (!supabase) throw new Error('Supabase is not configured. See .env.example.')
  return supabase
}
