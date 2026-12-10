import { isIos, isStandalone } from './platform'

/**
 * Where this device stands with push notifications.
 * - unsupported:     browser has no Web Push (e.g. old browsers, some in-app browsers)
 * - ios_needs_install: iPhone/iPad in Safari; Apple only allows push for apps
 *                    added to the Home Screen (iOS 16.4+)
 * - denied:          the user blocked notifications in browser/OS settings
 * - default:         not asked yet
 * - granted:         allowed
 */
export type PushAvailability = 'unsupported' | 'ios_needs_install' | 'denied' | 'default' | 'granted'

export function pushAvailability(): PushAvailability {
  const hasApis =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  if (isIos() && !isStandalone()) return 'ios_needs_install'
  if (!hasApis) return 'unsupported'
  return Notification.permission
}

/** VAPID public key (base64url) -> bytes for pushManager.subscribe. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** "Chrome on Android", "Safari on iPhone", ... for the devices list. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device'
  const ua = userAgent
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'device'
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung Internet'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua) && !/Chromium/.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser'
  return `${browser} on ${os}`
}
