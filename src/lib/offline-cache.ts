import type { QueryClient } from '@tanstack/react-query'

import { AUTH_STORAGE_KEY } from './supabase'

// Keeps a copy of the user's tasks, categories and profile in localStorage so
// the app can show them when opened offline. Cleared on logout.

// All saved copies start with this; the version changes when the saved
// shape changes (v2: tasks include their checklist).
const PREFIX = 'taskflow-cache:'
const VERSIONED_PREFIX = PREFIX + 'v2:'
const PERSISTED = new Set(['tasks', 'categories', 'profile'])

interface Saved {
  savedAt: number
  data: unknown
}

const storageKey = (queryKey: readonly unknown[]) => VERSIONED_PREFIX + JSON.stringify(queryKey)

// Only the signed-in account's data is saved. Set by the auth provider; set to
// null on logout BEFORE the copy is cleared, so a request that finishes late
// (after logout) can't write the old account's data back.
let activeUser: string | null = null
export function setOfflineCacheUser(userId: string | null) {
  activeUser = userId
}

/** Put saved data into the query cache (marked old, so it refetches when online). */
export function hydrateOfflineCache(client: QueryClient, userId: string) {
  for (const name of PERSISTED) {
    const queryKey = [name, userId]
    if (client.getQueryData(queryKey) !== undefined) continue
    try {
      const raw = localStorage.getItem(storageKey(queryKey))
      if (!raw) continue
      const saved = JSON.parse(raw) as Saved
      client.setQueryData(queryKey, saved.data, { updatedAt: saved.savedAt })
      // Even a copy saved seconds ago may miss changes made elsewhere (another
      // device, a notification button), so always fetch fresh data on open.
      void client.invalidateQueries({ queryKey, exact: true, refetchType: 'none' })
    } catch {
      // Corrupt or blocked storage: just skip.
    }
  }
}

/** Save persisted queries whenever they successfully load. Returns an unsubscribe function. */
export function startOfflinePersistence(client: QueryClient): () => void {
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return
    const key = event.query.queryKey
    if (!PERSISTED.has(String(key[0])) || key[1] === 'anonymous' || key[1] !== activeUser) return
    // A query removed from the cache (e.g. by logout) that finished afterwards.
    if (client.getQueryCache().get(event.query.queryHash) !== event.query) return
    try {
      // No login stored on this device = logged out (Supabase removes it before
      // announcing the logout), so a late result is never written back.
      if (!localStorage.getItem(AUTH_STORAGE_KEY)) return
      const saved: Saved = { savedAt: Date.now(), data: event.query.state.data }
      localStorage.setItem(storageKey(key), JSON.stringify(saved))
    } catch {
      // Storage full or blocked: offline copy is a nice-to-have.
    }
  })
}

export function clearOfflineCache() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k)
    }
  } catch {
    // ignore
  }
}
