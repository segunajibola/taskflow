/// <reference lib="webworker" />
// Taskflow service worker.
// 1. Caches the app shell so the app opens offline.
// 2. Receives push notifications sent by the backend (Edge Function).
// 3. Opens/focuses the app when a notification is tapped.

import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>
}

// --- Offline app shell -------------------------------------------------
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// Every in-app navigation (/, /calendar, /settings...) is served the cached
// index.html, and React Router takes over. Supabase API calls are NOT cached
// here; TanStack Query handles data.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

// The page asks us to activate a new version when the user accepts the
// "update available" prompt.
self.addEventListener('message', (event) => {
  if (event.data && (event.data as { type?: string }).type === 'SKIP_WAITING') {
    void self.skipWaiting()
  }
})
clientsClaim()

// --- Push notifications ------------------------------------------------
interface PushPayload {
  title: string
  body?: string
  url?: string
  tag?: string
}

self.addEventListener('push', (event) => {
  let payload: PushPayload = { title: 'Taskflow', body: 'You have a reminder.' }
  try {
    if (event.data) payload = { ...payload, ...(event.data.json() as PushPayload) }
  } catch {
    if (event.data) payload.body = event.data.text()
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      // Same tag = replaces an older notification instead of stacking.
      tag: payload.tag,
      data: { url: payload.url ?? '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(
    (event.notification.data as { url?: string } | null)?.url ?? '/',
    self.location.origin,
  ).href

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin) {
          await client.focus()
          if ('navigate' in client) await client.navigate(target)
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
