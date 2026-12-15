/// <reference lib="webworker" />
// Taskflow service worker.
// 1. Caches the app shell so the app opens offline.
// 2. Receives push notifications sent by the backend (Edge Function).
// 3. Opens/focuses the app when a notification is tapped.
// 4. Handles the "Done" / "Snooze" buttons on reminders without opening the app.
// 5. Hands reminders to the open app (which plays the task's sound) when it is on screen.

import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

// Vite replaces these at build time (same values as the app's .env).
declare global {
  interface ImportMeta {
    readonly env: { readonly VITE_SUPABASE_URL?: string; readonly VITE_SUPABASE_ANON_KEY?: string }
  }
}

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
type ActionName = 'done' | 'snooze'

interface PushPayload {
  title: string
  body?: string
  url?: string
  tag?: string
  actions?: ActionName[]
  /** signed by the server; lets the buttons act on this one task */
  actionToken?: string
}

interface NotificationData {
  url: string
  actionToken?: string
}

const ACTION_TITLES: Record<ActionName, string> = { done: 'Done', snooze: 'Snooze 10 min' }

// Not in TypeScript's built-in types yet, but supported by Chrome/Edge/Android.
type NotificationOptionsWithActions = NotificationOptions & { actions?: { action: string; title: string }[] }

self.addEventListener('push', (event) => {
  let payload: PushPayload = { title: 'Taskflow', body: 'You have a reminder.' }
  try {
    if (event.data) payload = { ...payload, ...(event.data.json() as PushPayload) }
  } catch {
    if (event.data) payload.body = event.data.text()
  }

  const data: NotificationData = { url: payload.url ?? '/', actionToken: payload.actionToken }
  const options: NotificationOptionsWithActions = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    // Same tag = replaces an older notification instead of stacking.
    tag: payload.tag,
    data,
  }
  if (payload.actionToken && payload.actions?.length) {
    options.actions = payload.actions
      .filter((a): a is ActionName => a in ACTION_TITLES)
      .map((a) => ({ action: a, title: ACTION_TITLES[a] }))
  }
  event.waitUntil(
    (async () => {
      // A task reminder while the app is on screen: the app plays the task's
      // own sound and shows its reminder screen, so the notification stays
      // quiet instead of adding the phone's sound on top.
      const taskId = payload.tag?.startsWith('task-') ? payload.tag.slice(5) : null
      if (taskId) {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        const visible = windows.filter((c) => c.visibilityState === 'visible')
        if (visible.length) {
          options.silent = true
          for (const client of visible) client.postMessage({ type: 'REMINDER_DUE', taskId })
        }
      }
      // Someone sent a task: open copies of the app reload their list.
      if (payload.tag?.startsWith('shared-')) await notifyApp()
      await self.registration.showNotification(payload.title, options)
    })(),
  )
})

/** Tell open copies of the app to reload their task list. */
async function notifyApp() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of windows) client.postMessage({ type: 'TASKS_CHANGED' })
}

async function runAction(action: ActionName, notification: Notification) {
  const data = notification.data as NotificationData | null
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  try {
    if (!data?.actionToken || !supabaseUrl) throw new Error('missing token')
    const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/notification-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(anonKey ? { apikey: anonKey } : {}) },
      body: JSON.stringify({ token: data.actionToken, action }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    await notifyApp()
  } catch {
    // Offline or expired: put the reminder back with a hint, so it isn't lost.
    await self.registration.showNotification(notification.title, {
      body: action === 'done' ? "Couldn't mark it done. Tap to open Taskflow." : "Couldn't snooze it. Tap to open Taskflow.",
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: notification.tag || undefined,
      data: { url: data?.url ?? '/' } satisfies NotificationData,
    })
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  if (event.action === 'done' || event.action === 'snooze') {
    event.waitUntil(runAction(event.action, event.notification))
    return
  }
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
