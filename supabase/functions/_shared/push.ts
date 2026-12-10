// Shared Web Push helpers for Edge Functions (Deno).
// Uses the standard `web-push` library with VAPID authentication.
import webpush from 'npm:web-push@3.6.7'

export interface StoredSubscription {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface PushPayload {
  title: string
  body?: string
  /** in-app path opened when the notification is tapped */
  url?: string
  /** same tag replaces an older notification instead of stacking */
  tag?: string
  /** buttons to show (reminders: "Done" and "Snooze") */
  actions?: ('done' | 'snooze')[]
  /** signed token the buttons send back to the notification-action function */
  actionToken?: string
}

export type PushResult =
  | { ok: true }
  | { ok: false; gone: boolean; status: number | null; error: string }

let configured = false

/** Throws if the VAPID secrets haven't been set with `supabase secrets set`. */
export function configureVapid(): void {
  if (configured) return
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT') // e.g. mailto:you@example.com
  if (!publicKey || !privateKey || !subject) {
    throw new Error('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set as function secrets')
  }
  webpush.setVapidDetails(subject, publicKey, privateKey)
  configured = true
}

export async function sendPush(subscription: StoredSubscription, payload: PushPayload): Promise<PushResult> {
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: 60 * 60, // drop it if the device is unreachable for an hour
      urgency: 'high',
    })
    return { ok: true }
  } catch (err) {
    const e = err as { statusCode?: number; body?: string; message?: string }
    const status = typeof e.statusCode === 'number' ? e.statusCode : null
    return {
      ok: false,
      // 404/410 = the subscription no longer exists (app uninstalled, permission revoked...)
      gone: status === 404 || status === 410,
      status,
      error: String(e.body || e.message || 'unknown error').slice(0, 300),
    }
  }
}

/** Constant-time string comparison (avoids leaking the secret through timing). */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const x = enc.encode(a)
  const y = enc.encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}
