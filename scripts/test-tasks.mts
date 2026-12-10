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
    check(new Date(String(late)).getTime() > Date.now(), 'overdue daily task did not skip ahead')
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

  await scenario('Notification preference: users can toggle it; profile columns stay protected', async () => {
    const off = await A.client.from('profiles').update({ notifications_enabled: false }).eq('id', A.id).select().single()
    if (off.error) throw off.error
    check(off.data.notifications_enabled === false, 'preference not saved')
    const sneaky = await A.client.from('profiles').update({ id: B.id } as never).eq('id', A.id)
    check(sneaky.error, 'user could change their profile id')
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
