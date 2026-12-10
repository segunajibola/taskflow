import { env } from '@/lib/env'
import { getSupabase } from '@/lib/supabase'
import type { PushDevice } from '@/types/task'
import { urlBase64ToUint8Array } from '@/utils/push-support'

async function currentRegistration(): Promise<ServiceWorkerRegistration> {
  // Resolves once our service worker (src/sw.ts) is active.
  return navigator.serviceWorker.ready
}

export const pushService = {
  isConfigured(): boolean {
    return !!env?.VITE_VAPID_PUBLIC_KEY
  },

  async currentSubscription(): Promise<PushSubscription | null> {
    if (!('serviceWorker' in navigator)) return null
    const reg = await currentRegistration()
    return reg.pushManager.getSubscription()
  },

  /**
   * Must be called from a tap/click: browsers (and iOS especially) only show
   * the permission prompt in response to a user action.
   */
  async enableOnThisDevice(): Promise<void> {
    const key = env?.VITE_VAPID_PUBLIC_KEY
    if (!key) throw new Error('Push notifications are not configured (VITE_VAPID_PUBLIC_KEY missing).')

    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      throw new Error(
        permission === 'denied'
          ? 'Notifications are blocked. Allow them for this site in your browser or phone settings.'
          : 'Notification permission was not granted.',
      )
    }

    const reg = await currentRegistration()
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      })
    }
    await this.saveSubscription(sub)
  },

  /** Stores (or refreshes) the subscription for the signed-in user. */
  async saveSubscription(sub: PushSubscription): Promise<void> {
    const { error } = await getSupabase().rpc('register_push_subscription', {
      p_subscription: sub.toJSON() as never,
      p_user_agent: navigator.userAgent.slice(0, 300),
    })
    if (error) throw error
  },

  /**
   * Called when the app starts: if this device already has permission and a
   * subscription, make sure the server has the current one (subscriptions
   * can change or move between accounts on a shared device).
   */
  async syncThisDevice(): Promise<void> {
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    const sub = await this.currentSubscription()
    if (sub) await this.saveSubscription(sub)
  },

  /** Stop notifications on this device (server record + browser subscription). */
  async disableOnThisDevice(): Promise<void> {
    const sub = await this.currentSubscription()
    if (!sub) return
    const { error } = await getSupabase().from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    if (error) throw error
    await sub.unsubscribe().catch(() => undefined)
  },

  async listDevices(): Promise<PushDevice[]> {
    const { data, error } = await getSupabase()
      .from('push_subscriptions')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return data
  },

  async removeDevice(id: string): Promise<void> {
    const { error } = await getSupabase().from('push_subscriptions').delete().eq('id', id)
    if (error) throw error
  },

  /** Asks the backend to send a test notification to all of this user's devices. */
  async sendTest(): Promise<{ sent: number; failed: number; removed: number }> {
    const { data, error } = await getSupabase().functions.invoke('send-test-notification', {
      method: 'POST',
      body: {},
    })
    if (error) throw error
    return data as { sent: number; failed: number; removed: number }
  },
}
