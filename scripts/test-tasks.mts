// Live database tests for tasks, categories, reminders, repeating tasks,
// push devices and reminder claiming (RLS + triggers + functions).
//
//   npm run test:tasks
//
// Needs VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
// in .env.local. Creates two throw-away users and deletes them at the end
// (their tasks, reminders etc. are removed by ON DELETE CASCADE).

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL!
const anonKey = process.env.VITE_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
if (!url || !anonKey || !serviceKey) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const anon = () => createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

type Outcome = 'PASS' | 'FAIL'
const results: { name: string; outcome: Outcome; note?: string }[] = []
const createdUsers: string[] = []

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}
async function scenario(name: string, fn: () => Promise<string | void>) {
  try {
    const note = await fn()
    results.push({ name, outcome: 'PASS', note: note || undefined })
  } catch (err) {
    results.push({ name, outcome: 'FAIL', note: err instanceof Error ? err.message : JSON.stringify(err) })
  }
}

const stamp = Date.now().toString(36)
async function makeUser(tag: string, timezone = 'Africa/Lagos') {
  const email = `taskflow-tt-${tag}-${stamp}@example.com`
  const password = `Pass-${stamp}-${tag}-9`
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Tester ${tag}`, timezone },
  })
  if (error) throw error
  createdUsers.push(data.user.id)
  const client = anon()
  const { error: signInError } = await client.auth.signInWithPassword({ email, password })
  if (signInError) throw signInError
  return { id: data.user.id, client }
}

const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString()
const HOUR = 3_600_000
const DAY = 24 * HOUR

let A: { id: string; client: SupabaseClient }
let B: { id: string; client: SupabaseClient }
let C: { id: string; client: SupabaseClient }

async function run() {
  A = await makeUser('a')
  B = await makeUser('b')

  let catA = ''
  let taskA = ''

  await scenario('Tasks + categories get the signed-in user as owner automatically', async () => {
    const cat = await A.client.from('categories').insert({ name: 'Work' }).select().single()
    if (cat.error) throw cat.error
    check(cat.data.user_id === A.id, 'category owner not set from session')
    catA = cat.data.id

    const t = await A.client
      .from('tasks')
      .insert({ title: 'Write report', category_id: catA, priority: 'high', due_at: iso(2 * DAY) })
      .select()
      .single()
    if (t.error) throw t.error
    check(t.data.user_id === A.id, 'task owner not set from session')
    check(t.data.status === 'pending' && t.data.completed_at === null, 'bad defaults')
    taskA = t.data.id
  })

  await scenario('Duplicate category names (any case) are rejected', async () => {
    const dup = await A.client.from('categories').insert({ name: '  work ' })
    check(dup.error?.code === '23505', `expected 23505, got ${dup.error?.code ?? 'success'}`)
    const other = await B.client.from('categories').insert({ name: 'Work' }).select().single()
    check(!other.error, 'another user could not use the same name')
  })

  await scenario("A user cannot create data owned by someone else, or use another user's category", async () => {
    const spoof = await B.client.from('tasks').insert({ title: 'spoof', user_id: A.id })
    check(spoof.error, 'inserted a task with another user_id')
    const foreignCat = await B.client.from('tasks').insert({ title: 'x', category_id: catA })
    check(foreignCat.error, "used another user's category")
    const spoofRem = await B.client.from('reminders').insert({ task_id: taskA, remind_at: iso(HOUR) })
    check(spoofRem.error, "added a reminder to another user's task")
  })

  await scenario("Users can't read, change or delete each other's tasks/categories", async () => {
    const read = await B.client.from('tasks').select('id').eq('id', taskA)
    check(!read.error && read.data.length === 0, 'B can read A task')
    const upd = await B.client.from('tasks').update({ title: 'hijacked' }).eq('id', taskA).select()
    check(!upd.data?.length, 'B updated A task')
    const del = await B.client.from('tasks').delete().eq('id', taskA).select()
    check(!del.data?.length, 'B deleted A task')
    const cats = await B.client.from('categories').select('id').eq('id', catA)
    check(cats.data?.length === 0, 'B can see A category')
    const still = await admin.from('tasks').select('title').eq('id', taskA).single()
    check(still.data?.title === 'Write report', 'A task was modified')
    const anonRead = await anon().from('tasks').select('id')
    check(anonRead.error?.code === '42501' || anonRead.data?.length === 0, 'anonymous visitor can read tasks')
  })

  await scenario('Completing sets completed_at; reopening clears it', async () => {
    const done = await A.client.from('tasks').update({ status: 'completed' }).eq('id', taskA).select().single()
    if (done.error) throw done.error
    check(done.data.completed_at, 'completed_at not set')
    const reopened = await A.client.from('tasks').update({ status: 'pending' }).eq('id', taskA).select().single()
    if (reopened.error) throw reopened.error
    check(reopened.data.completed_at === null, 'completed_at not cleared')
    const bad = await A.client.from('tasks').update({ completed_at: new Date().toISOString() }).eq('id', taskA).select().single()
    check(bad.data?.completed_at === null, 'pending task kept a completion time')
  })

  await scenario('Reminders: users cannot mark them sent; rescheduling re-arms them', async () => {
    const r = await A.client
      .from('reminders')
      .insert({ task_id: taskA, remind_at: iso(DAY), sent_at: new Date().toISOString() } as never)
      .select()
      .single()
    if (r.error) throw r.error
    check(r.data.sent_at === null, 'user set sent_at on insert')
    check(r.data.user_id === A.id, 'reminder owner not set')
    await admin.from('reminders').update({ sent_at: new Date().toISOString() }).eq('id', r.data.id)
    const tamper = await A.client.from('reminders').update({ sent_at: null } as never).eq('id', r.data.id).select().single()
    check(tamper.data?.sent_at !== null, 'user cleared sent_at directly')
    const moved = await A.client.from('reminders').update({ remind_at: iso(2 * DAY) }).eq('id', r.data.id).select().single()
    check(moved.data?.sent_at === null, 'rescheduled reminder was not re-armed')
    const dup = await A.client.from('reminders').insert({ task_id: taskA, remind_at: moved.data!.remind_at })
    check(dup.error?.code === '23505', 'duplicate reminder time allowed')
  })

  await scenario('Repeating task: completing creates the next occurrence (once) with its reminders', async () => {
    const due = new Date(Date.now() + 3 * HOUR)
    const t = await A.client
      .from('tasks')
      .insert({ title: 'Daily stand-up', due_at: due.toISOString(), repeat_rule: 'daily' })
      .select()
      .single()
    if (t.error) throw t.error
    await A.client.from('reminders').insert({ task_id: t.data.id, remind_at: new Date(due.getTime() - HOUR).toISOString() })

    await A.client.from('tasks').update({ status: 'completed' }).eq('id', t.data.id)
    const after = await A.client.from('tasks').select('*, reminders(*)').eq('id', t.data.id).single()
    check(after.data?.next_task_id, 'next_task_id not set')
    const next = await A.client.from('tasks').select('*, reminders(*)').eq('id', after.data.next_task_id).single()
    if (next.error) throw next.error
    const gap = new Date(next.data.due_at!).getTime() - due.getTime()
    check(gap === DAY, `next occurrence is ${gap / HOUR}h later, expected 24h`)
    check(next.data.status === 'pending' && next.data.repeat_rule === 'daily', 'next occurrence wrong')
    check(next.data.reminders.length === 1, `expected 1 copied reminder, got ${next.data.reminders.length}`)
    const remGap = new Date(next.data.due_at!).getTime() - new Date(next.data.reminders[0].remind_at).getTime()
    check(remGap === HOUR, 'copied reminder not 1h before the new due time')

    // Reopen + complete again must not create a second copy.
    await A.client.from('tasks').update({ status: 'pending' }).eq('id', t.data.id)
    await A.client.from('tasks').update({ status: 'completed' }).eq('id', t.data.id)
    const copies = await A.client.from('tasks').select('id').eq('title', 'Daily stand-up')
    check(copies.data?.length === 2, `expected 2 occurrences, found ${copies.data?.length}`)
  })

  await scenario('Repeat rules: weekdays skips the weekend; overdue repeats skip ahead to the future', async () => {
    const { data: friday, error } = await admin.rpc('next_occurrence', {
      p_due: '2030-01-04T08:00:00Z', // a Friday
      p_rule: 'weekdays',
      p_tz: 'Africa/Lagos',
    })
    if (error) throw error
    check(String(friday).startsWith('2030-01-07'), `weekdays after Friday gave ${friday}`)
    const { data: late } = await admin.rpc('next_occurrence', {
      p_due: new Date(Date.now() - 10 * DAY).toISOString(),
      p_rule: 'daily',
      p_tz: 'UTC',
    })
    // 1 minute allowance: this computer's clock can run a few seconds ahead of the database's.
    check(new Date(String(late)).getTime() > Date.now() - 60_000, `overdue daily task did not skip ahead (${late})`)
    const { data: monthly } = await admin.rpc('next_occurrence', {
      p_due: '2030-01-15T10:00:00Z',
      p_rule: 'monthly',
      p_tz: 'UTC',
    })
    check(String(monthly).startsWith('2030-02-15'), `monthly gave ${monthly}`)
  })

  await scenario('Deleting a category keeps its tasks (uncategorised); deleting a task removes its reminders', async () => {
    const del = await A.client.from('categories').delete().eq('id', catA)
    if (del.error) throw del.error
    const t = await A.client.from('tasks').select('category_id').eq('id', taskA).single()
    check(t.data && t.data.category_id === null, 'task lost or still categorised')
    const delTask = await A.client.from('tasks').delete().eq('id', taskA)
    if (delTask.error) throw delTask.error
    const rems = await admin.from('reminders').select('id').eq('task_id', taskA)
    check(rems.data?.length === 0, 'reminders left behind')
  })

  await scenario('Push devices: register via RPC, multi-device, ownership moves on shared devices', async () => {
    const sub = (n: string) => ({
      endpoint: `https://push.example.invalid/${stamp}/${n}`,
      keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' },
    })
    const r1 = await A.client.rpc('register_push_subscription', { p_subscription: sub('phone'), p_user_agent: 'Test phone' })
    if (r1.error) throw r1.error
    const r2 = await A.client.rpc('register_push_subscription', { p_subscription: sub('laptop'), p_user_agent: 'Test laptop' })
    if (r2.error) throw r2.error
    const again = await A.client.rpc('register_push_subscription', { p_subscription: sub('phone'), p_user_agent: 'Test phone' })
    check(again.data === r1.data, 're-registering the same device created a new row')
    const mine = await A.client.from('push_subscriptions').select('id')
    check(mine.data?.length === 2, `expected 2 devices, got ${mine.data?.length}`)

    const bSees = await B.client.from('push_subscriptions').select('id')
    check(bSees.data?.length === 0, "B can see A's devices")
    // B logs in on A's phone and enables notifications: the device moves to B.
    const moved = await B.client.rpc('register_push_subscription', { p_subscription: sub('phone'), p_user_agent: 'Test phone' })
    if (moved.error) throw moved.error
    const aNow = await A.client.from('push_subscriptions').select('id')
    check(aNow.data?.length === 1, 'shared device still delivers to the previous account')

    const bad = await A.client.rpc('register_push_subscription', { p_subscription: { endpoint: 'http://insecure' } })
    check(bad.error?.code === '22023', 'invalid subscription accepted')
    const anonCall = await anon().rpc('register_push_subscription', { p_subscription: sub('x') })
    check(anonCall.error, 'anonymous visitor registered a device')
  })

  await scenario('Reminder claiming: backend only, each reminder claimed exactly once, done tasks skipped', async () => {
    const userTry = await A.client.rpc('claim_due_reminders', { batch_size: 10 })
    check(userTry.error, 'a normal user could claim reminders')
    const userCron = await A.client.rpc('invoke_send_reminders')
    check(userCron.error, 'a normal user could trigger the sender')
    const userCfg = await A.client.rpc('configure_reminder_cron', { p_functions_url: 'https://x/functions/v1', p_cron_secret: 'x'.repeat(40) })
    check(userCfg.error, 'a normal user could change cron settings')

    // Due reminders are created by the backend here (users can't create past ones via the app).
    const t1 = await admin.from('tasks').insert({ user_id: A.id, title: 'Claim me', due_at: iso(HOUR) }).select().single()
    const t2 = await admin.from('tasks').insert({ user_id: A.id, title: 'Already done', status: 'completed', due_at: iso(HOUR) }).select().single()
    if (t1.error || t2.error) throw t1.error ?? t2.error
    const r1 = await admin.from('reminders').insert({ user_id: A.id, task_id: t1.data.id, remind_at: iso(-60_000) }).select().single()
    const r2 = await admin.from('reminders').insert({ user_id: A.id, task_id: t2.data.id, remind_at: iso(-60_000) }).select().single()
    if (r1.error || r2.error) throw r1.error ?? r2.error

    // Two "cron runs" at once: the reminder must be claimed by exactly one.
    const [c1, c2] = await Promise.all([
      admin.rpc('claim_due_reminders', { batch_size: 500 }),
      admin.rpc('claim_due_reminders', { batch_size: 500 }),
    ])
    if (c1.error || c2.error) throw c1.error ?? c2.error
    const all = [...(c1.data ?? []), ...(c2.data ?? [])].filter((r: { task_id: string }) =>
      [t1.data.id, t2.data.id].includes(r.task_id),
    )
    check(all.length === 1, `expected exactly 1 claim, got ${all.length}`)
    check(all[0].reminder_id === r1.data.id, 'wrong reminder claimed')
    check(all[0].timezone === 'Africa/Lagos' && all[0].notifications_enabled === true, 'missing user settings in claim')

    const again = await admin.rpc('claim_due_reminders', { batch_size: 500 })
    check(!(again.data ?? []).some((r: { reminder_id: string }) => r.reminder_id === r1.data.id), 'reminder claimed twice')
    const retired = await admin.from('reminders').select('is_active, sent_at').eq('id', r2.data.id).single()
    check(retired.data?.is_active === false && retired.data.sent_at === null, 'reminder for completed task not retired')

    const logs = await A.client.from('notification_logs').insert({ user_id: A.id, status: 'sent' } as never)
    check(logs.error, 'user could write notification logs')
  })

  await scenario('Checklists: owner-only, capped at 50, copied unticked to the next repeat, removed with their task', async () => {
    const t = await A.client
      .from('tasks')
      .insert({ title: 'Plan trip', due_at: iso(5 * HOUR), repeat_rule: 'weekly' })
      .select()
      .single()
    if (t.error) throw t.error
    const items = await A.client
      .from('subtasks')
      .insert([
        { task_id: t.data.id, title: 'Book flight', position: 0 },
        { task_id: t.data.id, title: 'Book hotel', position: 1, is_done: true },
      ], { defaultToNull: false })
      .select()
    if (items.error) throw items.error
    check(items.data.every((s) => s.user_id === A.id), 'checklist owner not set from session')

    const bRead = await B.client.from('subtasks').select('id').eq('task_id', t.data.id)
    check(bRead.data?.length === 0, "B can see A's checklist")
    const bAdd = await B.client.from('subtasks').insert({ task_id: t.data.id, title: 'sneaky' })
    check(bAdd.error, "B added to A's checklist")
    const bTick = await B.client.from('subtasks').update({ is_done: true }).eq('id', items.data[0]!.id).select()
    check(!bTick.data?.length, "B ticked A's checklist item")
    const blank = await A.client.from('subtasks').insert({ task_id: t.data.id, title: '   ' })
    check(blank.error, 'blank checklist item accepted')

    const many = Array.from({ length: 48 }, (_, i) => ({ task_id: t.data.id, title: `Step ${i}`, position: i + 2 }))
    const fill = await A.client.from('subtasks').insert(many)
    if (fill.error) throw fill.error
    const over = await A.client.from('subtasks').insert({ task_id: t.data.id, title: 'One too many' })
    check(over.error, 'a 51st checklist item was accepted')
    await A.client.from('subtasks').delete().eq('task_id', t.data.id).like('title', 'Step %')

    await A.client.from('tasks').update({ status: 'completed' }).eq('id', t.data.id)
    const done = await A.client.from('tasks').select('next_task_id').eq('id', t.data.id).single()
    check(done.data?.next_task_id, 'no next occurrence')
    const next = await A.client.from('subtasks').select('title, is_done, position').eq('task_id', done.data.next_task_id).order('position')
    check(next.data?.length === 2, `expected 2 copied items, got ${next.data?.length}`)
    check(next.data.every((s) => !s.is_done), 'copied items are not unticked')
    check(next.data[0]!.title === 'Book flight', 'copied items out of order')

    await A.client.from('tasks').delete().eq('id', t.data.id)
    const left = await admin.from('subtasks').select('id').eq('task_id', t.data.id)
    check(left.data?.length === 0, 'checklist left behind after deleting its task')
  })

  await scenario('Offline sync: client-made ids work, and replaying a change that already landed is harmless', async () => {
    const catId = crypto.randomUUID()
    const taskId = crypto.randomUUID()
    const c = await A.client.from('categories').insert({ id: catId, name: `Offline ${stamp}` })
    if (c.error) throw c.error
    const t = await A.client.from('tasks').insert({ id: taskId, title: 'Made offline', category_id: catId })
    if (t.error) throw t.error
    // The app replays a queued create whose reply was lost: same id again.
    const replay = await A.client.from('tasks').insert({ id: taskId, title: 'Made offline', category_id: catId })
    check(replay.error?.code === '23505' && replay.error.message.includes('_pkey'), 'replay was not reported as an existing row')
    const nameClash = await A.client.from('categories').insert({ id: crypto.randomUUID(), name: `offline ${stamp}` })
    check(nameClash.error?.code === '23505' && !nameClash.error.message.includes('_pkey'), 'name clash looks like a replay')
    // Someone else can't claim an id that exists.
    const steal = await B.client.from('tasks').insert({ id: taskId, title: 'mine now' })
    check(steal.error, 'another user reused an existing task id')
    const sub = crypto.randomUUID()
    const s1 = await A.client.from('subtasks').insert({ id: sub, task_id: taskId, title: 'Step' })
    if (s1.error) throw s1.error
    const s2 = await A.client.from('subtasks').upsert({ id: sub, task_id: taskId, title: 'Step' }, { onConflict: 'id', ignoreDuplicates: true })
    check(!s2.error, `replayed checklist item failed: ${s2.error?.message}`)
  })

  await scenario('Morning summary: user picks it, backend claims it once a day in their time zone with the right counts', async () => {
    const lagosNow = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
    const on = await B.client
      .from('profiles')
      .update({ daily_summary_enabled: true, daily_summary_time: lagosNow })
      .eq('id', B.id)
      .select()
      .single()
    if (on.error) throw on.error
    check(on.data.daily_summary_enabled && on.data.daily_summary_time.startsWith(lagosNow), 'preference not saved')
    const forged = await B.client.from('profiles').update({ daily_summary_last_sent: '2099-01-01' } as never).eq('id', B.id)
    check(forged.error, 'user could set daily_summary_last_sent')
    const userClaim = await B.client.rpc('claim_daily_summaries', { batch_size: 10 })
    check(userClaim.error, 'a normal user could claim summaries')

    const ins = await B.client.from('tasks').insert([
      { title: 'Later today', due_at: iso(2 * 60_000) },
      { title: 'Was due earlier', due_at: iso(-2 * HOUR) },
      { title: 'Finished', due_at: iso(-HOUR), status: 'completed' },
    ], { defaultToNull: false })
    if (ins.error) throw ins.error

    const first = await admin.rpc('claim_daily_summaries', { batch_size: 10, p_only_user: B.id })
    if (first.error) throw first.error
    check(first.data?.length === 1, `expected 1 summary, got ${first.data?.length}`)
    const s = first.data[0]!
    check(s.timezone === 'Africa/Lagos', 'wrong time zone')
    check(s.overdue === 1, `overdue = ${s.overdue}`)
    check(s.due_today === 1 && s.today_titles[0] === 'Later today', `today = ${s.due_today} ${JSON.stringify(s.today_titles)}`)

    const second = await admin.rpc('claim_daily_summaries', { batch_size: 10, p_only_user: B.id })
    check(second.data?.length === 0, 'summary claimed twice on the same day')

    // Turned on long after the chosen time: no surprise "morning" summary.
    await admin.from('profiles').update({ daily_summary_last_sent: null }).eq('id', B.id)
    const [hh, mm] = lagosNow.split(':').map(Number) as [number, number]
    const fourHoursAgo = `${String((hh + 20) % 24).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    await B.client.from('profiles').update({ daily_summary_time: fourHoursAgo }).eq('id', B.id)
    const late = await admin.rpc('claim_daily_summaries', { batch_size: 10, p_only_user: B.id })
    check(late.data?.length === 0, 'summary sent 4 hours after its time')

    await B.client.from('profiles').update({ daily_summary_enabled: false }).eq('id', B.id)
  })

  await scenario('Notification buttons: Done completes (repeats continue), Snooze re-reminds in 10 min, scoped to the token user', async () => {
    const userTry = await A.client.rpc('apply_notification_action', { p_user_id: A.id, p_task_id: crypto.randomUUID(), p_action: 'done' })
    check(userTry.error, 'a normal user could call the notification action')

    const t = await A.client.from('tasks').insert({ title: 'Take meds', due_at: iso(HOUR), repeat_rule: 'daily' }).select().single()
    if (t.error) throw t.error
    const wrongUser = await admin.rpc('apply_notification_action', { p_user_id: B.id, p_task_id: t.data.id, p_action: 'done' })
    check(wrongUser.data === 'not_found', `token for another user acted on the task (${wrongUser.data})`)

    const snooze = await admin.rpc('apply_notification_action', { p_user_id: A.id, p_task_id: t.data.id, p_action: 'snooze' })
    if (snooze.error) throw snooze.error
    check(snooze.data === 'snoozed', `snooze returned ${snooze.data}`)
    const rems = await admin.from('reminders').select('remind_at, sent_at, is_active').eq('task_id', t.data.id)
    const ahead = (rems.data ?? []).map((r) => new Date(r.remind_at).getTime() - Date.now())
    check(rems.data?.length === 1 && rems.data[0]!.is_active && rems.data[0]!.sent_at === null, 'snooze reminder missing')
    check(ahead[0]! > 8 * 60_000 && ahead[0]! <= 10 * 60_000, `snooze is ${Math.round(ahead[0]! / 60_000)} min ahead`)

    const done = await admin.rpc('apply_notification_action', { p_user_id: A.id, p_task_id: t.data.id, p_action: 'done' })
    check(done.data === 'done', `done returned ${done.data}`)
    const after = await A.client.from('tasks').select('status, completed_at, next_task_id').eq('id', t.data.id).single()
    check(after.data?.status === 'completed' && after.data.completed_at, 'task not completed')
    check(after.data.next_task_id, 'repeating task did not continue')

    const twice = await admin.rpc('apply_notification_action', { p_user_id: A.id, p_task_id: t.data.id, p_action: 'done' })
    check(twice.data === 'not_pending', `second tap returned ${twice.data}`)
    const bad = await admin.rpc('apply_notification_action', { p_user_id: A.id, p_task_id: after.data.next_task_id, p_action: 'explode' })
    check(bad.error, 'unknown action accepted')
  })

  await scenario('Notification preference: users can toggle it; profile columns stay protected', async () => {
    const off = await A.client.from('profiles').update({ notifications_enabled: false }).eq('id', A.id).select().single()
    if (off.error) throw off.error
    check(off.data.notifications_enabled === false, 'preference not saved')
    const sneaky = await A.client.from('profiles').update({ id: B.id } as never).eq('id', A.id)
    check(sneaky.error, 'user could change their profile id')
  })

  await scenario('Reminder sounds: valid choices are saved, bad ones rejected, repeats keep the sound', async () => {
    const song = `song:${crypto.randomUUID()}`
    const t = await A.client
      .from('tasks')
      .insert({ title: 'Water plants', due_at: iso(2 * HOUR), repeat_rule: 'daily', reminder_sound: 'tone:birdsong' })
      .select()
      .single()
    if (t.error) throw t.error
    check(t.data.reminder_sound === 'tone:birdsong', 'tone not saved')
    for (const ok of ['none', song, null]) {
      const r = await A.client.from('tasks').update({ reminder_sound: ok }).eq('id', t.data.id).select('reminder_sound').single()
      check(!r.error && r.data.reminder_sound === ok, `valid sound ${ok} rejected: ${r.error?.message}`)
    }
    for (const bad of ['tone:', 'song:not-a-uuid', 'https://example.com/a.mp3', 'TONE:chime']) {
      const r = await A.client.from('tasks').update({ reminder_sound: bad }).eq('id', t.data.id)
      check(r.error?.code === '23514', `bad sound "${bad}" accepted (${r.error?.code ?? 'success'})`)
    }
    await A.client.from('tasks').update({ reminder_sound: song }).eq('id', t.data.id)
    await A.client.from('tasks').update({ status: 'completed' }).eq('id', t.data.id)
    const after = await A.client.from('tasks').select('next_task_id').eq('id', t.data.id).single()
    check(after.data?.next_task_id, 'no next occurrence')
    const next = await A.client.from('tasks').select('reminder_sound').eq('id', after.data.next_task_id).single()
    check(next.data?.reminder_sound === song, `next occurrence sound is ${next.data?.reminder_sound}`)
  })

  await scenario('Calendar link: owner-only token, feed has the right tasks, new link / turn off revoke the old one', async () => {
    const feedFor = (token: string) => fetch(`${url}/functions/v1/calendar-feed/${token}.ics`)

    // Signed-out visitors can't make or read links; users can't write the table directly.
    const anonReset = await anon().rpc('reset_calendar_feed')
    check(anonReset.error, 'signed-out reset_calendar_feed was allowed')
    const direct = await A.client.from('calendar_feeds').insert({ user_id: A.id, token: 'a'.repeat(64) })
    check(direct.error, 'direct insert into calendar_feeds was allowed')

    const made = await A.client.rpc('reset_calendar_feed')
    if (made.error) throw made.error
    const token = made.data as string
    check(/^[0-9a-f]{64}$/.test(token), `odd token format: ${token}`)
    const mine = await A.client.from('calendar_feeds').select('token').maybeSingle()
    check(mine.data?.token === token, 'owner cannot read their own link')
    const theirs = await B.client.from('calendar_feeds').select('token')
    check(!theirs.error && theirs.data.length === 0, "another user can see A's link")

    // A day 3 days ahead, as a Lagos (UTC+1) date.
    const day = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10)
    const rows = [
      { title: 'Cal timed, with; comma', due_at: `${day}T08:00:00Z`, description: 'Line one\nLine two', status: 'pending' },
      { title: 'Cal all day', due_at: `${day}T22:59:00Z`, status: 'pending' },
      { title: 'Cal done', due_at: iso(-DAY), status: 'completed', completed_at: iso(-DAY) },
      { title: 'Cal archived', due_at: iso(DAY), status: 'archived' },
      { title: 'Cal no date', due_at: null, status: 'pending' },
      { title: 'Cal too old', due_at: iso(-120 * DAY), status: 'pending' },
    ]
    const ins = await A.client.from('tasks').insert(rows).select('id, title')
    if (ins.error) throw ins.error
    const other = await B.client.from('tasks').insert({ title: 'Cal other user', due_at: iso(DAY) })
    if (other.error) throw other.error

    const res = await feedFor(token)
    check(res.status === 200, `feed status ${res.status}`)
    check((res.headers.get('content-type') ?? '').startsWith('text/calendar'), `content-type ${res.headers.get('content-type')}`)
    const ics = (await res.text()).replace(/\r\n /g, '')
    check(ics.startsWith('BEGIN:VCALENDAR') && ics.includes('X-WR-CALNAME:Taskflow'), 'not a Taskflow calendar')
    check(ics.includes('SUMMARY:Cal timed\\, with\\; comma'), 'timed task missing or badly escaped')
    check(ics.includes(`DTSTART:${day.replace(/-/g, '')}T080000Z`), 'timed task has the wrong start')
    check(ics.includes('DESCRIPTION:Line one\\nLine two'), 'description missing')
    check(ics.includes(`DTSTART;VALUE=DATE:${day.replace(/-/g, '')}`), 'all-day task is not an all-day event')
    check(ics.includes('SUMMARY:✓ Cal done'), 'completed task not marked')
    for (const absent of ['Cal archived', 'Cal no date', 'Cal too old', 'Cal other user']) {
      check(!ics.includes(absent), `"${absent}" should not be in the feed`)
    }
    const fetched = await A.client.from('calendar_feeds').select('last_fetched_at').single()
    check(fetched.data?.last_fetched_at, 'last_fetched_at not recorded')

    // Unknown and malformed tokens: 404 with no data.
    check((await feedFor('0'.repeat(64))).status === 404, 'unknown token not 404')
    check((await feedFor('not-a-token')).status === 404, 'malformed token not 404')

    // A new link replaces the old one.
    const again = await A.client.rpc('reset_calendar_feed')
    if (again.error) throw again.error
    check(again.data !== token, 'new link has the same token')
    check((await feedFor(token)).status === 404, 'old link still works after making a new one')
    check((await feedFor(again.data as string)).status === 200, 'new link does not work')

    // Turning it off stops the link.
    const off = await A.client.rpc('disable_calendar_feed')
    if (off.error) throw off.error
    check((await feedFor(again.data as string)).status === 404, 'link still works after turning it off')
    const gone = await A.client.from('calendar_feeds').select('token').maybeSingle()
    check(!gone.error && gone.data === null, 'link row still there after turning off')
  })

  await scenario('People: invite links connect two people once; strangers and reused/expired links are refused', async () => {
    C = await makeUser('c')
    const anonCreate = await anon().rpc('create_invite')
    check(anonCreate.error, 'signed-out create_invite was allowed')

    const made = await A.client.rpc('create_invite')
    if (made.error) throw made.error
    const token = made.data as string
    check(/^[0-9a-f]{32}$/.test(token), `odd invite token ${token}`)

    const info = await anon().rpc('invite_info', { p_token: token })
    check(!info.error && info.data[0]?.status === 'ok' && info.data[0]?.inviter_name === 'Tester a', `invite_info: ${JSON.stringify(info.data ?? info.error)}`)
    const bogus = await anon().rpc('invite_info', { p_token: 'f'.repeat(32) })
    check(bogus.data?.[0]?.status === 'not_found' && bogus.data[0].inviter_name === null, 'unknown token leaked something')

    const own = await A.client.rpc('accept_invite', { p_token: token })
    check(own.error?.message.includes('your own'), 'accepting your own invite was allowed')
    const ok = await B.client.rpc('accept_invite', { p_token: token })
    if (ok.error) throw ok.error
    check(ok.data[0]?.friend_name === 'Tester a', 'accept_invite returned the wrong name')
    const again = await C.client.rpc('accept_invite', { p_token: token })
    check(again.error?.message.includes('already been used'), 'used invite accepted again')

    const aConn = await A.client.rpc('my_connections')
    const bConn = await B.client.rpc('my_connections')
    const cConn = await C.client.rpc('my_connections')
    check(aConn.data?.length === 1 && aConn.data[0]?.friend_id === B.id && aConn.data[0]?.name === 'Tester b', 'A does not see B')
    check(bConn.data?.length === 1 && bConn.data[0]?.friend_id === A.id, 'B does not see A')
    check(cConn.data?.length === 0, 'C sees connections it should not')

    const forged = await C.client.from('connections').insert({ user_id: C.id, friend_id: A.id })
    check(forged.error, 'user inserted a connection directly')
    const otherRows = await C.client.from('connections').select('*')
    check(otherRows.data?.length === 0, "C can read other people's connections")

    const old = await admin.from('invites').insert({ token: 'e'.repeat(32), inviter_id: A.id, expires_at: iso(-HOUR) })
    if (old.error) throw old.error
    const expired = await C.client.rpc('accept_invite', { p_token: 'e'.repeat(32) })
    check(expired.error?.message.includes('expired'), 'expired invite accepted')
  })

  await scenario('People: a sent task is the recipient’s alone; the sender only sees done / not done', async () => {
    const stranger = await A.client.rpc('send_task', { p_to: C.id, p_title: 'Not allowed' })
    check(stranger.error?.message.includes('connected'), 'sent a task to someone not connected')

    const sent = await A.client.rpc('send_task', {
      p_to: B.id,
      p_title: 'Take medicine',
      p_due_at: iso(2 * HOUR),
      p_priority: 'high',
      p_remind_at: [iso(HOUR), iso(-HOUR)],
    })
    if (sent.error) throw sent.error
    const id = sent.data as string

    const mine = await B.client.from('tasks').select('user_id, sent_by, title, priority, reminders(remind_at)').eq('id', id).single()
    check(mine.data?.user_id === B.id && mine.data.sent_by === A.id, 'task not owned by recipient / sent_by wrong')
    check(mine.data.reminders.length === 1, `expected 1 future reminder, got ${mine.data.reminders.length}`)

    const peek = await A.client.from('tasks').select('id').eq('id', id)
    check(peek.data?.length === 0, 'sender can read the task row')
    await A.client.from('tasks').update({ title: 'Hacked' }).eq('id', id)
    await A.client.from('tasks').delete().eq('id', id)
    const still = await admin.from('tasks').select('title').eq('id', id).single()
    check(still.data?.title === 'Take medicine', 'sender changed or deleted the task')
    const peekRem = await A.client.from('reminders').select('id').eq('task_id', id)
    check(peekRem.data?.length === 0, "sender can read the recipient's reminders")

    let list = await A.client.rpc('my_sent_tasks')
    const row = list.data?.find((t: { id: string }) => t.id === id)
    check(row && row.done === false && row.recipient_name === 'Tester b', 'sender does not see the task as not done')
    check(Object.keys(row).sort().join() === 'created_at,done,due_at,id,last_nudged_at,recipient_id,recipient_name,title', `sender sees extra fields: ${Object.keys(row)}`)
    const ownTask = await B.client.from('tasks').insert({ title: 'B private' }).select('id').single()
    list = await A.client.rpc('my_sent_tasks')
    check(!list.data?.some((t: { id: string }) => t.id === ownTask.data?.id), "sender sees the recipient's own tasks")

    await B.client.from('tasks').update({ status: 'completed' }).eq('id', id)
    list = await A.client.rpc('my_sent_tasks')
    check(list.data?.find((t: { id: string }) => t.id === id)?.done === true, 'sender does not see it done')

    // Nobody can fake or change "sent by".
    const fakeInsert = await B.client.from('tasks').insert({ title: 'Fake', sent_by: A.id })
    check(fakeInsert.error?.code === '42501', `fake sent_by insert: ${fakeInsert.error?.code ?? 'allowed'}`)
    const fakeUpdate = await B.client.from('tasks').update({ sent_by: C.id }).eq('id', id)
    check(fakeUpdate.error?.code === '42501', `sent_by change: ${fakeUpdate.error?.code ?? 'allowed'}`)
    const clear = await B.client.from('tasks').update({ sent_by: null }).eq('id', id)
    check(clear.error?.code === '42501', 'sent_by cleared by user')

    // Repeating: the next occurrence is still "from" the sender.
    const rep = await A.client.rpc('send_task', { p_to: B.id, p_title: 'Water plants', p_due_at: iso(HOUR), p_repeat_rule: 'daily' })
    if (rep.error) throw rep.error
    const upd = await B.client.from('tasks').update({ status: 'completed' }).eq('id', rep.data)
    if (upd.error) throw upd.error
    // next_task_id is set by a trigger after the update, so read it back.
    const done = await B.client.from('tasks').select('next_task_id').eq('id', rep.data).single()
    if (done.error) throw done.error
    const next = await B.client.from('tasks').select('sent_by, status').eq('id', done.data.next_task_id).single()
    check(next.data?.sent_by === A.id && next.data.status === 'pending', 'repeat lost sent_by')
  })

  await scenario('People: send + nudge through the share function; hourly limit, mute, done and removal are enforced', async () => {
    const call = async (who: { client: SupabaseClient }, body: object) => {
      const { data, error } = await who.client.functions.invoke('share', { body })
      if (!error) return { ok: true as const, data: data as { taskId: string; delivered: number } }
      const ctx = (error as { context?: Response }).context
      const err = ctx ? ((await ctx.json().catch(() => ({}))) as { error?: string }).error : error.message
      return { ok: false as const, error: err ?? 'unknown' }
    }

    const noAuth = await fetch(`${url}/functions/v1/share`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    check(noAuth.status === 401, `share without login: ${noAuth.status}`)

    const s = await call(A, { action: 'send_task', to: B.id, title: 'Call grandma', dueAt: iso(3 * HOUR), remindAt: [iso(2 * HOUR)] })
    check(s.ok, `send_task via function: ${!s.ok && s.error}`)
    const taskId = s.ok ? s.data.taskId : ''
    const t = await B.client.from('tasks').select('title, sent_by').eq('id', taskId).single()
    check(t.data?.title === 'Call grandma' && t.data.sent_by === A.id, 'function did not create the task for B')
    const logged = await admin.from('notification_logs').select('kind, status').eq('user_id', B.id).eq('kind', 'shared_task')
    check((logged.data?.length ?? 0) >= 1, 'shared_task not logged')

    const n1 = await call(A, { action: 'nudge', taskId })
    check(n1.ok, `first nudge refused: ${!n1.ok && n1.error}`)
    const n2 = await call(A, { action: 'nudge', taskId })
    check(!n2.ok && n2.error.includes('once an hour'), `second nudge within the hour: ${JSON.stringify(n2)}`)
    const sentList = await A.client.rpc('my_sent_tasks')
    check(sentList.data?.find((x: { id: string }) => x.id === taskId)?.last_nudged_at, 'last_nudged_at not shown')

    const byOther = await call(C, { action: 'nudge', taskId })
    check(!byOther.ok, 'someone else nudged a task they did not send')
    const byRecipient = await call(B, { action: 'nudge', taskId })
    check(!byRecipient.ok, 'recipient nudged themselves via a task they did not send')

    // Muted: tasks still arrive, nudges don't.
    const mute = await B.client.from('connections').update({ muted: true }).eq('friend_id', A.id)
    if (mute.error) throw mute.error
    const s2 = await call(A, { action: 'send_task', to: B.id, title: 'Buy bread' })
    check(s2.ok, 'muted person could not receive a task')
    const n3 = await call(A, { action: 'nudge', taskId: s2.ok ? s2.data.taskId : '' })
    check(!n3.ok && n3.error.includes('paused'), `nudge while muted: ${JSON.stringify(n3)}`)
    await B.client.from('connections').update({ muted: false }).eq('friend_id', A.id)
    const cantForge = await B.client.from('connections').update({ friend_id: C.id }).eq('friend_id', A.id)
    check(cantForge.error, 'user changed who a connection points to')

    // Done tasks can't be nudged.
    await B.client.from('tasks').update({ status: 'completed' }).eq('id', s2.ok ? s2.data.taskId : '')
    const n4 = await call(A, { action: 'nudge', taskId: s2.ok ? s2.data.taskId : '' })
    check(!n4.ok && n4.error.includes('already done'), `nudge on done task: ${JSON.stringify(n4)}`)

    // Removing works both ways and hides sent tasks from the sender.
    const rm = await B.client.rpc('remove_connection', { p_friend: A.id })
    if (rm.error) throw rm.error
    const after = await A.client.rpc('my_connections')
    check(after.data?.length === 0, 'still connected after removal')
    const sentAfter = await A.client.rpc('my_sent_tasks')
    check(sentAfter.data?.length === 0, 'sender still sees tasks after removal')
    const s3 = await call(A, { action: 'send_task', to: B.id, title: 'After removal' })
    check(!s3.ok, 'sent a task after being removed')
    const kept = await B.client.from('tasks').select('id').eq('id', taskId)
    check(kept.data?.length === 1, 'removing a person deleted their sent tasks from your list')
  })

  await scenario('Invite links: no expiry, one use, can be cancelled (only by their owner)', async () => {
    const made = await A.client.rpc('create_invite')
    if (made.error) throw made.error
    const row = await admin.from('invites').select('expires_at').eq('token', made.data).single()
    check(row.data && row.data.expires_at === null, `new link expires at ${row.data?.expires_at}`)
    const open = await A.client.from('invites').select('token').is('used_at', null)
    check(open.data?.some((i: { token: string }) => i.token === made.data), 'open invite not listed for its owner')
    const notMine = await B.client.from('invites').select('token')
    check(notMine.data?.length === 0, "B can see A's invites")
    await B.client.rpc('cancel_invite', { p_token: made.data })
    check((await anon().rpc('invite_info', { p_token: made.data })).data?.[0]?.status === 'ok', 'someone else cancelled the link')
    const cancel = await A.client.rpc('cancel_invite', { p_token: made.data })
    if (cancel.error) throw cancel.error
    check((await anon().rpc('invite_info', { p_token: made.data })).data?.[0]?.status === 'not_found', 'cancelled link still works')
  })

  await scenario('Points & badges: awarded on completion, once per task, no farming, invite bonus only for new users', async () => {
    const points = async (who: { client: SupabaseClient }) => {
      const r = await who.client.rpc('my_points')
      if (r.error) throw r.error
      return r.data[0] as { total: number; today: number; this_week: number }
    }
    const badges = async (who: { client: SupabaseClient }) =>
      ((await who.client.from('user_badges').select('badge')).data ?? []).map((b: { badge: string }) => b.badge).sort()
    // Tasks "created" 2 minutes ago, so the 1-minute anti-farming rule doesn't apply.
    const oldTasks = async (owner: string, n: number, extra: object = {}) => {
      const rows = Array.from({ length: n }, (_, i) => ({
        user_id: owner, title: `Reward task ${i}`, created_at: iso(-2 * 60_000), due_at: iso(DAY), status: 'pending', ...extra,
      }))
      const r = await admin.from('tasks').insert(rows).select('id')
      if (r.error) throw r.error
      return r.data.map((t: { id: string }) => t.id)
    }

    // A invites a brand-new user D.
    const inv = await A.client.rpc('create_invite')
    if (inv.error) throw inv.error
    await new Promise((r) => setTimeout(r, 1500))
    const D = await makeUser('d')
    const acc = await D.client.rpc('accept_invite', { p_token: inv.data })
    if (acc.error) throw acc.error
    const aBefore = (await points(A)).total

    const [t1, ...rest] = await oldTasks(D.id, 5)
    await D.client.from('tasks').update({ status: 'completed' }).eq('id', t1)
    check((await points(D)).total === 10, 'first task did not earn 10')
    check((await points(A)).total === aBefore + 50, 'inviter did not get the 50 bonus')
    check((await badges(A)).includes('first_invite'), 'inviter missing first_invite badge')
    check((await badges(D)).includes('first_task'), 'missing first_task badge')

    // Reopen + complete again: no second payout.
    await D.client.from('tasks').update({ status: 'pending' }).eq('id', t1)
    await D.client.from('tasks').update({ status: 'completed' }).eq('id', t1)
    check((await points(D)).total === 10, 're-completing paid again')

    // Created and ticked off straight away: nothing.
    const quick = await D.client.from('tasks').insert({ title: 'Instant' }).select('id').single()
    await D.client.from('tasks').update({ status: 'completed' }).eq('id', quick.data!.id)
    check((await points(D)).total === 10, 'a just-created task earned points')

    // Four more today -> 5 in a day; all were due tomorrow -> on time.
    for (const id of rest) await D.client.from('tasks').update({ status: 'completed' }).eq('id', id)
    const dp = await points(D)
    check(dp.total === 50 && dp.today === 50, `expected 50 today, got ${JSON.stringify(dp)}`)
    check((await badges(D)).includes('five_in_a_day'), 'five_in_a_day not awarded')
    check((await points(A)).total === aBefore + 50, 'inviter got the bonus more than once')

    // Task someone sent you: +5 bonus.
    const sent = await A.client.rpc('send_task', { p_to: D.id, p_title: 'From A' })
    if (sent.error) throw sent.error
    await admin.from('tasks').update({ created_at: iso(-2 * 60_000) }).eq('id', sent.data)
    await D.client.from('tasks').update({ status: 'completed' }).eq('id', sent.data)
    check((await points(D)).total === 65, 'sent-task bonus missing')
    const hist = await A.client.rpc('my_points_history', { p_limit: 5 })
    check(hist.data?.some((h: { reason: string; label: string }) => h.reason === 'invite_bonus' && h.label === 'Tester d'), 'invite bonus not in history')

    // Nobody can give themselves points or badges, or read someone else's.
    const fakePts = await D.client.from('points_ledger').insert({ user_id: D.id, points: 1000, reason: 'task_completed' })
    check(fakePts.error, 'user inserted points')
    const fakeBadge = await D.client.from('user_badges').insert({ user_id: D.id, badge: 'tasks_100' })
    check(fakeBadge.error, 'user inserted a badge')
    await D.client.from('points_ledger').update({ points: 999 }).eq('user_id', D.id)
    check((await points(D)).total === 65, 'user changed their points')
    const peek = await D.client.from('points_ledger').select('id').eq('user_id', A.id)
    check(peek.data?.length === 0, "user can read someone else's points")

    // An existing user (C) joining through a link earns the inviter nothing.
    const inv2 = await A.client.rpc('create_invite')
    await C.client.rpc('accept_invite', { p_token: inv2.data })
    const [c1] = await oldTasks(C.id, 1)
    const aMid = (await points(A)).total
    await C.client.from('tasks').update({ status: 'completed' }).eq('id', c1)
    check((await points(C)).total === 10, 'existing user did not earn their own 10')
    check((await points(A)).total === aMid, 'invite bonus paid for an existing user')

    // Daily cap: at most 20 rewarded tasks a day.
    const many = await oldTasks(C.id, 22, { title: 'Cap task' })
    const bulk = await C.client.from('tasks').update({ status: 'completed' }).in('id', many)
    if (bulk.error) throw bulk.error
    const cp = await points(C)
    check(cp.today === 200, `daily cap: expected 200 today, got ${cp.today}`)
  })

  await scenario('Owner stats: only accounts in app_admins can read them; totals only, no emails', async () => {
    const before = await B.client.rpc('is_app_admin')
    check(before.data === false, 'non-admin reported as admin')
    const refused = await B.client.rpc('admin_stats')
    check(refused.error?.code === '42501', `non-admin got stats (${refused.error?.code ?? 'no error'})`)
    const selfAdd = await B.client.from('app_admins').insert({ user_id: B.id })
    check(selfAdd.error, 'a user added themselves as admin')
    const anonCall = await anon().rpc('admin_stats')
    check(anonCall.error, 'signed-out caller got stats')

    const add = await admin.from('app_admins').insert({ user_id: B.id })
    if (add.error) throw add.error
    try {
      check((await B.client.rpc('is_app_admin')).data === true, 'admin not recognised')
      const r = await B.client.rpc('admin_stats')
      if (r.error) throw r.error
      const s = r.data as { users: { total: number; active_7d: number }; daily: { day: string }[]; tasks: { total: number } }
      check(s.users.total >= createdUsers.length, 'user total too low')
      check(s.users.active_7d >= 1 && s.tasks.total >= 1, 'activity missing')
      check(s.daily.length === 30, `expected 30 days, got ${s.daily.length}`)
      const text = JSON.stringify(s)
      check(!text.includes('@'), 'stats contain an email address')
      check(!text.includes('Reward task'), 'stats contain a task title')
      // Another signed-in user still can't read the admin list.
      const peek = await C.client.from('app_admins').select('user_id')
      check(!peek.data?.length, 'non-admin can read the admin list')
    } finally {
      await admin.from('app_admins').delete().eq('user_id', B.id)
    }
  })
}

try {
  await run()
} catch (err) {
  results.push({ name: 'setup', outcome: 'FAIL', note: err instanceof Error ? err.message : JSON.stringify(err) })
} finally {
  for (const id of createdUsers) {
    const { error } = await admin.auth.admin.deleteUser(id)
    if (error) console.warn(`Could not delete test user ${id}: ${error.message}`)
  }
}

for (const r of results) console.log(`${r.outcome}  ${r.name}${r.note ? `\n      ${r.note}` : ''}`)
const failed = results.filter((r) => r.outcome === 'FAIL').length
console.log(`\n${results.length - failed}/${results.length} passed${failed ? `, ${failed} FAILED` : ''}`)
console.log(`Test users cleaned up: ${createdUsers.length}`)
process.exit(failed ? 1 : 0)
