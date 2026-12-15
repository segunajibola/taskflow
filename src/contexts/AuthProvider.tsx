import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'

import { useToast } from '@/hooks/useToast'
import { markKnownDevice } from '@/lib/known-device'
import { clearOfflineCache, hydrateOfflineCache, setOfflineCacheUser, startOfflinePersistence } from '@/lib/offline-cache'
import { outbox } from '@/lib/outbox'
import { queryClient } from '@/lib/query-client'
import { hadStoredSession, initialAuthRedirect, supabase } from '@/lib/supabase'
import { authService } from '@/services/auth.service'
import { pushService } from '@/services/push.service'
import { executeOp, isRetryableSyncError } from '@/services/sync.service'
import { isRecoveryLanding } from '@/utils/auth-redirect'
import { friendlyMessage, toFriendlyError } from '@/utils/auth-errors'
import { RESET_PATH } from '@/utils/route-guards'
import { AuthContext, type AuthContextValue } from './auth-context'

/** An error from an email link, unless it's for the reset page (which shows its own). */
function initialLinkError(): string | null {
  const { errorCode, path } = initialAuthRedirect
  if (!errorCode || path === RESET_PATH) return null
  return toFriendlyError({ code: errorCode === 'access_denied' ? 'otp_expired' : errorCode })
    .message
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  // No Supabase client means nothing to wait for.
  const [loading, setLoading] = useState(supabase !== null)
  const [isRecovery, setIsRecovery] = useState(() => isRecoveryLanding(initialAuthRedirect))
  const [sessionExpired, setSessionExpired] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(initialLinkError)

  const signingOut = useRef(false)
  const hasSession = useRef(false)
  const syncedPushFor = useRef<string | null>(null)
  const { toast } = useToast()

  // Offline changes: how to send them, and what to do afterwards.
  useEffect(() => {
    outbox.configure({
      execute: executeOp,
      isRetryable: isRetryableSyncError,
      onSynced: () => {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] })
        void queryClient.invalidateQueries({ queryKey: ['categories'] })
      },
      onDropped: (_op, error) =>
        toast({
          title: "A change made offline couldn't be saved",
          description: friendlyMessage(error),
          variant: 'error',
          duration: 8000,
        }),
    })
    outbox.start()
  }, [toast])

  // Keep a copy of tasks, categories and profile on the device so the app
  // opens with data when offline (cleared on logout).
  useEffect(() => startOfflinePersistence(queryClient), [])

  // "Done" / "Snooze" tapped on a notification changes tasks on the server.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === 'TASKS_CHANGED') {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] })
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!supabase) return

    // Remove "#error=..." left in the address bar by a failed email link.
    if (initialAuthRedirect.errorCode) {
      window.history.replaceState(null, '', window.location.pathname)
    }

    // One listener does everything. Supabase calls it straight away with the
    // saved session (INITIAL_SESSION, read from storage, no network request),
    // then again whenever the session changes or is refreshed.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      // Before anything else: only this account's data may be saved offline.
      setOfflineCacheUser(next?.user.id ?? null)
      if (event === 'INITIAL_SESSION' && !next && hadStoredSession) {
        // A login was saved but couldn't be restored: it has expired.
        setSessionExpired(true)
      }
      if (event === 'PASSWORD_RECOVERY') setIsRecovery(true)
      if (event === 'SIGNED_OUT') {
        if (hasSession.current && !signingOut.current) setSessionExpired(true)
        signingOut.current = false
        setIsRecovery(false)
        // Never show one user's cached data to the next user on this device.
        queryClient.clear()
        clearOfflineCache()
        syncedPushFor.current = null
      }
      // Each account has its own queue of unsynced changes.
      outbox.setUser(next?.user.id ?? null)
      if (next) {
        // From now on "/" skips the landing page on this device.
        markKnownDevice()
        // Show the saved copy of this user's data straight away (works offline).
        hydrateOfflineCache(queryClient, next.user.id)
        if (syncedPushFor.current !== next.user.id) {
          syncedPushFor.current = next.user.id
          // Outside this callback: Supabase calls made inside it can deadlock.
          setTimeout(() => void pushService.syncThisDevice().catch(() => undefined), 0)
        }
      }
      if (event === 'SIGNED_IN') setSessionExpired(false)

      hasSession.current = next !== null
      setSession(next)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const signOut = useCallback(async () => {
    signingOut.current = true
    const uid = session?.user.id
    try {
      // Last chance to send unsynced changes (give up after a few seconds).
      await Promise.race([outbox.flush(), new Promise((r) => setTimeout(r, 5000))])
      // Stop reminders arriving on this device for this account (best effort).
      await pushService.disableOnThisDevice().catch(() => undefined)
      await authService.signOut()
      // Nothing of this account's data stays on the device after logging out.
      if (uid) outbox.clear(uid)
    } catch (err) {
      signingOut.current = false
      throw err
    }
  }, [session])

  const finishRecovery = useCallback(() => setIsRecovery(false), [])
  const dismissNotices = useCallback(() => {
    setSessionExpired(false)
    setLinkError(null)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      isRecovery,
      sessionExpired,
      linkError,
      signOut,
      finishRecovery,
      dismissNotices,
    }),
    [session, loading, isRecovery, sessionExpired, linkError, signOut, finishRecovery, dismissNotices],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
