// send-reminders: called every minute by Supabase Cron (see migration
// 20261210000004_reminder_cron.sql). Not callable by browsers: requires the
// shared CRON_SECRET header. Deploy with --no-verify-jwt (see config.toml).
//
// Each run:
//   1. sends due task reminders (with "Done" / "Snooze" buttons), and
//   2. sends the morning summary to users whose chosen time has arrived.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

import { ACTION_TOKEN_TTL_SECONDS, signActionToken } from '../_shared/action-token.ts'
import { configureVapid, json, safeEqual, sendPush, type PushPayload, type StoredSubscription } from '../_shared/push.ts'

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

interface ClaimedSummary {
  user_id: string
  timezone: string
  due_today: number
  overdue: number
  today_titles: string[]
}

interface SubscriptionRow {
  id: string
  user_id: string
  subscription: StoredSubscription
  failure_count: number
}

interface LogRow {
  user_id: string
  reminder_id: string | null
  status: string
  error: string | null
  kind: 'reminder' | 'daily_summary'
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

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function summaryText(s: ClaimedSummary): { title: string; body: string } {
  const title =
    s.due_today > 0
      ? `${plural(s.due_today, 'task')} today${s.overdue ? `, ${s.overdue} overdue` : ''}`
      : `${plural(s.overdue, 'overdue task')}`
  const more = s.due_today - s.today_titles.length
  const body =
    s.due_today > 0
      ? `${s.today_titles.join(', ')}${more > 0 ? ` +${more} more` : ''}`
      : 'Nothing new due today. A good moment to clear the backlog.'
  return { title, body: body.slice(0, 240) }
}

/**
 * Sends one notification to every device of a user and keeps the device
 * list tidy (drops expired subscriptions and ones that keep failing).
 */
async function deliver(
  supabase: SupabaseClient,
  subs: SubscriptionRow[],
  payload: PushPayload,
  removed: Set<string>,
): Promise<{ delivered: number; gone: number; errors: string[] }> {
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
        sub.failure_count++
        await supabase.from('push_subscriptions').update({ failure_count: sub.failure_count }).eq('id', sub.id)
      }
    }
  }
  return { delivered, gone, errors }
}

async function devicesByUser(supabase: SupabaseClient, userIds: string[]): Promise<Map<string, SubscriptionRow[]>> {
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('id, user_id, subscription, failure_count')
    .in('user_id', userIds)
  if (error) throw new Error(error.message)
  const byUser = new Map<string, SubscriptionRow[]>()
  for (const s of (data ?? []) as SubscriptionRow[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])
  return byUser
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

  const totals = {
    claimed: 0, sent: 0, skipped: 0, failed: 0, expired: 0, requeued: 0, removedDevices: 0,
    summaries: 0, summariesSent: 0,
  }
  const removed = new Set<string>()

  try {
    // ------------------------------------------------ 1. task reminders
    for (let round = 0; round < MAX_ROUNDS; round++) {
      // Atomically marks reminders as sent, so overlapping runs never double-send.
      const { data, error } = await supabase.rpc('claim_due_reminders', { batch_size: BATCH })
      if (error) throw new Error(error.message)
      const claimed = (data ?? []) as ClaimedReminder[]
      if (claimed.length === 0) break
      totals.claimed += claimed.length

      const byUser = await devicesByUser(supabase, [...new Set(claimed.map((r) => r.user_id))])
      const logs: LogRow[] = []
      const log = (r: ClaimedReminder, status: string, error: string | null) =>
        logs.push({ user_id: r.user_id, reminder_id: r.reminder_id, status, error, kind: 'reminder' })

      for (const r of claimed) {
        if (!r.notifications_enabled) {
          totals.skipped++
          log(r, 'skipped', 'notifications turned off')
          continue
        }
        const subs = (byUser.get(r.user_id) ?? []).filter((s) => !removed.has(s.id))
        if (subs.length === 0) {
          totals.skipped++
          log(r, 'skipped', 'no devices registered')
          continue
        }

        const actionToken = await signActionToken(secret, {
          u: r.user_id,
          t: r.task_id,
          exp: Math.floor(Date.now() / 1000) + ACTION_TOKEN_TTL_SECONDS,
        })
        const { delivered, gone, errors } = await deliver(
          supabase,
          subs,
          {
            title: r.task_title,
            body: dueText(r.due_at, r.timezone),
            url: `/dashboard?task=${r.task_id}`,
            tag: `task-${r.task_id}`,
            actions: ['done', 'snooze'],
            actionToken,
          },
          removed,
        )

        if (delivered > 0) {
          totals.sent++
          log(r, 'sent', errors.length ? errors.join('; ').slice(0, 500) : null)
        } else if (gone === subs.length) {
          totals.expired++
          log(r, 'expired', 'all device subscriptions expired')
        } else if (r.attempts + 1 < MAX_ATTEMPTS) {
          // Temporary failure: put it back in the queue for the next run.
          totals.requeued++
          await supabase.from('reminders').update({ sent_at: null, attempts: r.attempts + 1 }).eq('id', r.reminder_id)
          log(r, 'failed', `will retry: ${errors.join('; ')}`.slice(0, 500))
        } else {
          totals.failed++
          await supabase.from('reminders').update({ attempts: r.attempts + 1 }).eq('id', r.reminder_id)
          log(r, 'failed', errors.join('; ').slice(0, 500))
        }
      }

      if (logs.length) await supabase.from('notification_logs').insert(logs)
      if (claimed.length < BATCH) break
    }

    // ------------------------------------------------ 2. morning summaries
    for (let round = 0; round < MAX_ROUNDS; round++) {
      // Stamps each user as "sent today" in the same statement (no double sends).
      const { data, error } = await supabase.rpc('claim_daily_summaries', { batch_size: BATCH })
      if (error) throw new Error(error.message)
      const claimed = ((data ?? []) as ClaimedSummary[]).filter((s) => s.due_today + s.overdue > 0)
      totals.summaries += (data ?? []).length
      if (claimed.length > 0) {
        const byUser = await devicesByUser(supabase, claimed.map((s) => s.user_id))
        const logs: LogRow[] = []
        for (const s of claimed) {
          const subs = (byUser.get(s.user_id) ?? []).filter((d) => !removed.has(d.id))
          if (subs.length === 0) continue
          const { title, body } = summaryText(s)
          const { delivered, errors } = await deliver(supabase, subs, { title, body, url: '/dashboard', tag: 'daily-summary' }, removed)
          if (delivered > 0) totals.summariesSent++
          logs.push({
            user_id: s.user_id,
            reminder_id: null,
            status: delivered > 0 ? 'sent' : 'failed',
            error: errors.length ? errors.join('; ').slice(0, 500) : null,
            kind: 'daily_summary',
          })
        }
        if (logs.length) await supabase.from('notification_logs').insert(logs)
      }
      if ((data ?? []).length < BATCH) break
    }
  } catch (err) {
    totals.removedDevices = removed.size
    return json({ error: (err as Error).message, totals }, 500)
  }

  totals.removedDevices = removed.size
  return json({ ok: true, ...totals })
})
