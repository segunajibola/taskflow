// send-reminders: called every minute by Supabase Cron (see migration
// 20261210000004_reminder_cron.sql). Not callable by browsers: requires the
// shared CRON_SECRET header. Deploy with --no-verify-jwt (see config.toml).
import { createClient } from 'npm:@supabase/supabase-js@2'

import { configureVapid, json, safeEqual, sendPush, type StoredSubscription } from '../_shared/push.ts'

const MAX_ATTEMPTS = 3
const BATCH = 100
const MAX_ROUNDS = 5

interface ClaimedReminder {
  reminder_id: string
  user_id: string
  task_id: string
  task_title: string
  due_at: string | null
  remind_at: string
  attempts: number
  timezone: string
  notifications_enabled: boolean
}

interface SubscriptionRow {
  id: string
  user_id: string
  subscription: StoredSubscription
  failure_count: number
}

function dueText(dueAt: string | null, tz: string): string {
  if (!dueAt) return 'Reminder'
  const due = new Date(dueAt)
  const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' })
  const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const time = timeFmt.format(due)
  const day = dayFmt.format(due)
  const today = dayFmt.format(new Date())
  const when = day === today ? 'today' : day
  // 23:59 means "any time that day" in this app.
  return time === '23:59' ? `Due ${when}` : `Due ${when} at ${time}`
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const secret = Deno.env.get('CRON_SECRET')
  const provided = req.headers.get('x-cron-secret') ?? ''
  if (!secret || !safeEqual(provided, secret)) return json({ error: 'Unauthorized' }, 401)

  try {
    configureVapid()
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const totals = { claimed: 0, sent: 0, skipped: 0, failed: 0, expired: 0, requeued: 0, removedDevices: 0 }

  for (let round = 0; round < MAX_ROUNDS; round++) {
    // Atomically marks reminders as sent, so overlapping runs never double-send.
    const { data, error } = await supabase.rpc('claim_due_reminders', { batch_size: BATCH })
    if (error) return json({ error: error.message, totals }, 500)
    const claimed = (data ?? []) as ClaimedReminder[]
    if (claimed.length === 0) break
    totals.claimed += claimed.length

    const userIds = [...new Set(claimed.map((r) => r.user_id))]
    const { data: subsData, error: subsError } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, subscription, failure_count')
      .in('user_id', userIds)
    if (subsError) return json({ error: subsError.message, totals }, 500)

    const byUser = new Map<string, SubscriptionRow[]>()
    for (const s of (subsData ?? []) as SubscriptionRow[]) {
      byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])
    }
    const removed = new Set<string>()
    const logs: { user_id: string; reminder_id: string; status: string; error: string | null }[] = []

    for (const r of claimed) {
      if (!r.notifications_enabled) {
        totals.skipped++
        logs.push({ user_id: r.user_id, reminder_id: r.reminder_id, status: 'skipped', error: 'notifications turned off' })
        continue
      }
      const subs = (byUser.get(r.user_id) ?? []).filter((s) => !removed.has(s.id))
      if (subs.length === 0) {
        totals.skipped++
        logs.push({ user_id: r.user_id, reminder_id: r.reminder_id, status: 'skipped', error: 'no devices registered' })
        continue
      }

      const payload = {
        title: r.task_title,
        body: dueText(r.due_at, r.timezone),
        url: `/dashboard?task=${r.task_id}`,
        tag: `reminder-${r.reminder_id}`,
      }
      const results = await Promise.all(subs.map((s) => sendPush(s.subscription, payload)))

      let delivered = 0
      let gone = 0
      const errors: string[] = []
      for (let i = 0; i < subs.length; i++) {
        const sub = subs[i]!
        const res = results[i]!
        if (res.ok) {
          delivered++
          await supabase.from('push_subscriptions').update({ last_used_at: new Date().toISOString(), failure_count: 0 }).eq('id', sub.id)
        } else if (res.gone) {
          gone++
          removed.add(sub.id)
          await supabase.from('push_subscriptions').delete().eq('id', sub.id)
        } else {
          errors.push(`${res.status ?? 'network'}: ${res.error}`)
          // Repeatedly failing devices are eventually dropped.
          if (sub.failure_count + 1 >= 10) {
            removed.add(sub.id)
            await supabase.from('push_subscriptions').delete().eq('id', sub.id)
          } else {
            await supabase.from('push_subscriptions').update({ failure_count: sub.failure_count + 1 }).eq('id', sub.id)
          }
        }
      }

      if (delivered > 0) {
        totals.sent++
        logs.push({ user_id: r.user_id, reminder_id: r.reminder_id, status: 'sent', error: errors.length ? errors.join('; ').slice(0, 500) : null })
      } else if (gone === subs.length) {
        totals.expired++
        logs.push({ user_id: r.user_id, reminder_id: r.reminder_id, status: 'expired', error: 'all device subscriptions expired' })
      } else if (r.attempts + 1 < MAX_ATTEMPTS) {
        // Temporary failure: put it back in the queue for the next run.
        totals.requeued++
        await supabase.from('reminders').update({ sent_at: null, attempts: r.attempts + 1 }).eq('id', r.reminder_id)
        logs.push({ user_id: r.user_id, reminder_id: r.reminder_id, status: 'failed', error: `will retry: ${errors.join('; ')}`.slice(0, 500) })
      } else {
        totals.failed++
        await supabase.from('reminders').update({ attempts: r.attempts + 1 }).eq('id', r.reminder_id)
        logs.push({ user_id: r.user_id, reminder_id: r.reminder_id, status: 'failed', error: errors.join('; ').slice(0, 500) })
      }
    }

    totals.removedDevices += removed.size
    if (logs.length) await supabase.from('notification_logs').insert(logs)
    if (claimed.length < BATCH) break
  }

  return json({ ok: true, ...totals })
})
