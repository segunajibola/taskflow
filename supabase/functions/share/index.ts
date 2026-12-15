// share: send a task to a connection, or nudge them about one you sent.
// Called from the People screen by a signed-in user (JWT required).
//
//   POST { action: 'send_task', to, title, description?, dueAt?, priority?, repeatRule?, remindAt?: string[] }
//   POST { action: 'nudge', taskId }
//
// The rules (connected, rate limits, muted, task still open, ...) are
// checked inside the database functions send_task() / claim_nudge(), which
// run as the caller. This function then pushes a notification to the
// recipient's devices, with Done / Snooze buttons that act on THEIR task.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

import { ACTION_TOKEN_TTL_SECONDS, signActionToken } from '../_shared/action-token.ts'
import { configureVapid, json, sendPush, type PushPayload, type StoredSubscription } from '../_shared/push.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const reply = (body: unknown, status = 200) => json(body, status, cors)

function dueText(dueAt: string | null, tz: string): string {
  if (!dueAt) return 'No due date'
  const due = new Date(dueAt)
  const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' })
  const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const time = timeFmt.format(due)
  const day = dayFmt.format(due)
  const when = day === dayFmt.format(new Date()) ? 'today' : day
  return time === '23:59' ? `Due ${when}` : `Due ${when} at ${time}`
}

/** Pushes to every device of one user; tidies expired devices. Returns how many accepted it. */
async function pushToUser(admin: SupabaseClient, userId: string, payload: PushPayload): Promise<{ delivered: number; error: string | null }> {
  const { data, error } = await admin.from('push_subscriptions').select('id, subscription').eq('user_id', userId)
  if (error) return { delivered: 0, error: error.message }
  const subs = (data ?? []) as { id: string; subscription: StoredSubscription }[]
  if (subs.length === 0) return { delivered: 0, error: 'no devices registered' }
  let delivered = 0
  const errors: string[] = []
  for (const s of subs) {
    const res = await sendPush(s.subscription, payload)
    if (res.ok) {
      delivered++
      await admin.from('push_subscriptions').update({ last_used_at: new Date().toISOString(), failure_count: 0 }).eq('id', s.id)
    } else if (res.gone) {
      await admin.from('push_subscriptions').delete().eq('id', s.id)
    } else {
      errors.push(`${res.status ?? 'network'}: ${res.error}`)
    }
  }
  return { delivered, error: errors.length ? errors.join('; ').slice(0, 500) : null }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization') ?? ''
  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const token = authHeader.replace(/^Bearer\s+/i, '')
  const { data: who, error: whoError } = await admin.auth.getUser(token)
  if (whoError || !who.user) return reply({ error: 'Unauthorized' }, 401)

  // Runs the database functions as the caller, so auth.uid() is them.
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const action = body?.action
  const secret = Deno.env.get('CRON_SECRET') ?? ''

  let recipient: string
  let taskId: string
  let payload: PushPayload
  let kind: 'shared_task' | 'nudge'

  if (action === 'send_task') {
    const remindAt = Array.isArray(body?.remindAt) ? body.remindAt.filter((x): x is string => typeof x === 'string').slice(0, 5) : []
    const { data: id, error } = await asUser.rpc('send_task', {
      p_to: str(body?.to, 64),
      p_title: str(body?.title, 300) ?? '',
      p_description: str(body?.description, 5000) ?? null,
      p_due_at: str(body?.dueAt, 64) ?? null,
      p_priority: str(body?.priority, 16) ?? 'medium',
      p_repeat_rule: str(body?.repeatRule, 16) ?? null,
      p_remind_at: remindAt,
    })
    if (error) return reply({ error: error.message, code: error.code }, 400)
    taskId = id as string
    const { data: task } = await admin.from('tasks').select('user_id, title, due_at').eq('id', taskId).single()
    const { data: prof } = await admin.from('profiles').select('timezone, notifications_enabled').eq('id', task!.user_id).single()
    const { data: senderName } = await admin.rpc('display_name', { p_user: who.user.id })
    recipient = task!.user_id
    kind = 'shared_task'
    if (prof && prof.notifications_enabled === false) return reply({ ok: true, taskId, delivered: 0 })
    payload = {
      title: `${senderName ?? 'Someone'} sent you a task`,
      body: `${task!.title} · ${dueText(task!.due_at, prof?.timezone ?? 'UTC')}`.slice(0, 240),
      url: `/dashboard?task=${taskId}`,
      tag: `shared-${taskId}`,
    }
  } else if (action === 'nudge') {
    taskId = str(body?.taskId, 64) ?? ''
    const { data, error } = await asUser.rpc('claim_nudge', { p_task: taskId })
    if (error) return reply({ error: error.message, code: error.code }, 400)
    const n = (data as { recipient_id: string; task_title: string; due_at: string | null; sender_name: string; timezone: string; notifications_enabled: boolean }[])[0]
    if (!n) return reply({ error: 'Task not found' }, 400)
    recipient = n.recipient_id
    kind = 'nudge'
    if (!n.notifications_enabled) return reply({ ok: true, taskId, delivered: 0 })
    payload = {
      title: `${n.sender_name} reminded you`,
      body: `${n.task_title} · ${dueText(n.due_at, n.timezone)}`.slice(0, 240),
      url: `/dashboard?task=${taskId}`,
      tag: `nudge-${taskId}`,
    }
  } else {
    return reply({ error: 'Unknown action' }, 400)
  }

  // Done / Snooze buttons act on the recipient's own task.
  if (secret) {
    payload.actions = ['done', 'snooze']
    payload.actionToken = await signActionToken(secret, {
      u: recipient,
      t: taskId,
      exp: Math.floor(Date.now() / 1000) + ACTION_TOKEN_TTL_SECONDS,
    })
  }

  let delivered = 0
  let pushError: string | null = null
  try {
    configureVapid()
    ;({ delivered, error: pushError } = await pushToUser(admin, recipient, payload))
  } catch (err) {
    pushError = (err as Error).message
  }
  await admin.from('notification_logs').insert({
    user_id: recipient,
    reminder_id: null,
    status: delivered > 0 ? 'sent' : pushError === 'no devices registered' ? 'skipped' : 'failed',
    error: pushError,
    kind,
  })

  // The task is saved either way; "delivered" only says whether a phone got the push.
  return reply({ ok: true, taskId, delivered })
})
