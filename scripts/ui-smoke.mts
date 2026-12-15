// Browser smoke test: drives the real app in headless Chrome/Edge.
//
//   npm run build && npm run test:ui
//
// - Starts `vite preview` (the production build) on port 4318
// - Creates a throw-away user with sample tasks (deleted at the end)
// - Logs in through the real login form, visits every screen on a phone-sized
//   and a desktop-sized window, adds/completes a task through the UI
// - Fails on any console error or uncaught exception
// - Saves screenshots to ./ui-screenshots (git-ignored)
//
// Uses the Chrome DevTools Protocol over Node's built-in WebSocket: no extra
// packages. Set CHROME_PATH if Chrome/Edge isn't in the default location.

import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const PORT = 4318
const APP = `http://localhost:${PORT}`
const OUT = 'ui-screenshots'
const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean) as string[]

const chromePath = CANDIDATES.find((p) => existsSync(p))
if (!chromePath || !url || !serviceKey) {
  console.error('Need Chrome/Edge (CHROME_PATH) and VITE_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A short sine tone as a 16-bit mono WAV file (test song). */
function makeWav(seconds: number, freq: number): Buffer {
  const rate = 8000
  const samples = Math.round(seconds * rate)
  const buf = Buffer.alloc(44 + samples * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + samples * 2, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20) // PCM
  buf.writeUInt16LE(1, 22) // mono
  buf.writeUInt32LE(rate, 24)
  buf.writeUInt32LE(rate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 8000), 44 + i * 2)
  return buf
}
const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
const problems: string[] = []
const steps: string[] = []
const procs: ChildProcess[] = []
let userId = ''
let graceId = ''
let inviteLink = ''

// ------------------------------------------------------------------ CDP
class Page {
  private id = 0
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private ws: WebSocket
  constructor(ws: WebSocket) {
    this.ws = ws
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!
        this.pending.delete(msg.id)
        if (msg.error) p.reject(new Error(msg.error.message))
        else p.resolve(msg.result)
      } else if (msg.method === 'Runtime.exceptionThrown') {
        problems.push(`Uncaught: ${msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text}`)
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        problems.push(`console.error: ${msg.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(' ')}`)
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        const e = msg.params.entry
        // Ignore the browser's own noise unrelated to the app.
        // ...and failed requests while the test deliberately switches the network off.
        if (!/favicon|chrome-extension/.test(e.url ?? '') && !/ERR_INTERNET_DISCONNECTED/.test(e.text ?? ''))
          problems.push(`log: ${e.text} ${e.url ?? ''}`)
      }
    })
  }
  send<T = unknown>(method: string, params: object = {}): Promise<T> {
    const id = ++this.id
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise<T>((resolve, reject) => this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject }))
  }
  async eval<T = unknown>(expression: string): Promise<T> {
    const r = await this.send<{ result: { value: T }; exceptionDetails?: { text: string } }>('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.text} in ${expression.slice(0, 80)}`)
    return r.result.value
  }
  async waitFor(expression: string, label: string, timeout = 15000) {
    const start = Date.now()
    while (Date.now() - start < timeout) {
      if (await this.eval<boolean>(`!!(${expression})`).catch(() => false)) return
      await sleep(150)
    }
    throw new Error(`Timed out waiting for: ${label}`)
  }
  async goto(path: string) {
    await this.send('Page.navigate', { url: APP + path })
    await sleep(300)
    await this.waitFor(`document.readyState === 'complete'`, 'page load')
  }
  async screenshot(name: string) {
    await sleep(350) // let transitions settle
    const { data } = await this.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'))
  }
  async viewport(width: number, height: number, mobile: boolean) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
  }
  text = (selector: string) => this.eval<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`)
  /** Press Enter in an element (React listens to the native keydown). */
  enter = (selector: string) =>
    this.eval(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
  offline = (on: boolean) =>
    this.send('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  click = (expression: string) => this.eval(`(${expression}).click()`)
  /** Set a React-controlled input's value like a user typing. */
  type = (selector: string, value: string) =>
    this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`)
}

const byText = (tag: string, text: string) =>
  `[...document.querySelectorAll(${JSON.stringify(tag)})].find(e => e.innerText.trim().includes(${JSON.stringify(text)}))`

// ------------------------------------------------------------------ data
async function seed(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: 'Ada Lovelace', timezone: 'Africa/Lagos' },
  })
  if (error) throw error
  userId = data.user.id
  const cat = await admin.from('categories').insert({ user_id: userId, name: 'Work' }).select().single()
  const home = await admin.from('categories').insert({ user_id: userId, name: 'Home' }).select().single()
  const H = 3_600_000
  const at = (ms: number) => new Date(Date.now() + ms).toISOString()
  const rows = [
    { title: 'Send invoice to client', priority: 'urgent', due_at: at(-26 * H), category_id: cat.data!.id },
    { title: 'Renew car insurance', priority: 'high', due_at: at(-3 * H) },
    { title: 'Prepare Monday slides', priority: 'high', due_at: at(2 * H), category_id: cat.data!.id, repeat_rule: 'weekly' },
    { title: 'Buy groceries', priority: 'medium', due_at: at(5 * H), category_id: home.data!.id },
    { title: 'Call mum', priority: 'low', due_at: at(30 * H) },
    { title: 'Dentist appointment', priority: 'medium', due_at: at(3 * 24 * H) },
    { title: 'Read "Deep Work"', priority: 'low', due_at: null },
    { title: 'Morning run', priority: 'medium', status: 'completed', due_at: at(-1 * H) },
    { title: 'Reply to emails', priority: 'medium', status: 'completed', due_at: at(-28 * H) },
  ]
  const ins = await admin.from('tasks').insert(rows.map((r) => ({ ...r, user_id: userId })), { defaultToNull: false }).select()
  if (ins.error) throw ins.error
  const slides = ins.data.find((t) => t.title === 'Prepare Monday slides')!
  await admin.from('reminders').insert({ user_id: userId, task_id: slides.id, remind_at: at(1 * H) })
}

// ------------------------------------------------------------------ main
async function main() {
  mkdirSync(OUT, { recursive: true })

  // 1. Serve the production build.
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { shell: true, stdio: 'ignore' })
  procs.push(preview)
  for (let i = 0; i < 60; i++) {
    if (await fetch(APP).then((r) => r.ok).catch(() => false)) break
    await sleep(500)
  }

  // 2. Test user + sample data.
  const stamp = Date.now().toString(36)
  const email = `taskflow-ui-${stamp}@example.com`
  const password = `Ui-pass-${stamp}-7`
  await seed(email, password)

  // 3. Headless browser.
  const profileDir = mkdtempSync(join(tmpdir(), 'taskflow-ui-'))
  const chrome = spawn(chromePath!, [
    '--headless=new',
    '--remote-debugging-port=9333',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    // Lets reminder sounds play without a tap first. On a phone the first tap
    // in the app unlocks sound; the reminder screen offers "Play sound" otherwise.
    '--autoplay-policy=no-user-gesture-required',
    'about:blank',
  ])
  procs.push(chrome)
  let wsUrl = ''
  for (let i = 0; i < 60 && !wsUrl; i++) {
    const targets = await fetch('http://127.0.0.1:9333/json').then((r) => r.json() as Promise<{ type: string; webSocketDebuggerUrl: string }[]>).catch(() => [])
    wsUrl = targets.find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? ''
    if (!wsUrl) await sleep(300)
  }
  if (!wsUrl) throw new Error('Could not connect to the headless browser')
  const ws = new WebSocket(wsUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  const page = new Page(ws)
  await page.send('Runtime.enable')
  await page.send('Log.enable')
  await page.send('Page.enable')
  await page.viewport(390, 844, true)

  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn()
      steps.push(`PASS  ${name}`)
    } catch (err) {
      steps.push(`FAIL  ${name}: ${(err as Error).message}`)
      await page.screenshot(`FAIL-${name.replace(/\W+/g, '-')}`).catch(() => undefined)
    }
  }

  await step('First visit: "/" shows the landing page, with sign-up and log-in links', async () => {
    await page.goto('/')
    await page.waitFor(`document.body.innerText.includes('Plan your day. Get reminded. Get it done.')`, 'landing page')
    if ((await page.eval<string>('location.pathname')) !== '/') throw new Error('landing moved away from /')
    const links: [string, string][] = [['Get started', '/register'], ['I have an account', '/login'], ['Create your account', '/register']]
    for (const [text, href] of links) {
      const got = await page.eval<string>(`${byText('a', text)}?.getAttribute('href') ?? ''`)
      if (got !== href) throw new Error(`"${text}" links to "${got}"`)
    }
    await page.screenshot('00-landing-mobile')
    await page.viewport(1280, 860, false)
    await page.goto('/')
    await page.waitFor(`document.body.innerText.includes('Everything you need')`, 'landing desktop')
    await page.screenshot('00-landing-desktop')
    await page.eval('window.scrollTo(0, document.body.scrollHeight)')
    await page.screenshot('00-landing-desktop-bottom')
    await page.viewport(390, 844, true)
  })

  await step('Signed-out visitor is sent to /login', async () => {
    await page.goto('/calendar')
    await page.waitFor(`location.pathname === '/login'`, 'redirect to /login')
    await page.screenshot('01-login-mobile')
  })

  await step('Login form validates and logs in', async () => {
    await page.click(byText('button', 'Log in'))
    await page.waitFor(`document.body.innerText.includes('Enter your email address')`, 'validation message')
    await page.type('#email', email)
    await page.type('#password', password)
    await page.click(byText('button', 'Log in'))
    // Returns to the page the visitor originally asked for.
    await page.waitFor(`location.pathname === '/calendar'`, 'back to /calendar after login')
    await page.goto('/dashboard')
    await page.waitFor(`document.body.innerText.includes('Send invoice to client')`, 'tasks loaded')
  })

  await step('Signed in: "/" opens the dashboard, not the landing page', async () => {
    await page.goto('/')
    await page.waitFor(`location.pathname === '/dashboard'`, '/ -> /dashboard')
    if ((await page.eval<string>(`localStorage.getItem('taskflow-has-account')`)) !== '1') throw new Error('device not remembered')
  })

  await step('Dashboard shows greeting, summary and grouped tasks', async () => {
    // The name arrives with the profile, which may load after the tasks.
    await page.waitFor(`document.querySelector('h1')?.innerText.includes('Ada')`, 'greeting with name')
    const body = await page.text('main')
    for (const s of ['Ada', 'Overdue', 'Today', 'Due today', 'Done today', 'Renew car insurance', 'Prepare Monday slides', 'No date']) {
      if (!body.includes(s)) throw new Error(`missing "${s}"`)
    }
    await page.screenshot('02-dashboard-mobile')
  })

  await step('Add a task through the form', async () => {
    await page.click(`document.querySelector('button[aria-label="Add task"]')`)
    await page.waitFor(`document.querySelector('#task-title')`, 'task form')
    await page.screenshot('03-add-task-mobile')
    await page.click(`document.querySelector('[role=dialog] button[type=submit]')`)
    await page.waitFor(`document.body.innerText.includes('Give the task a title')`, 'title validation')
    await page.type('#task-title', 'Book flights to Lagos')
    await page.click(byText('[role=dialog] button', 'Tomorrow'))
    await page.click(`document.querySelector('[role=dialog] button[type=submit]')`)
    await page.waitFor(`!document.querySelector('#task-title')`, 'form closes')
    await page.waitFor(`document.body.innerText.includes('Book flights to Lagos')`, 'new task listed')
    const { data } = await admin.from('tasks').select('title, due_at').eq('user_id', userId).eq('title', 'Book flights to Lagos').single()
    if (!data?.due_at) throw new Error('task not saved with a due date')
  })

  await step('Complete a task with Undo toast', async () => {
    await page.click(`document.querySelector('[role=checkbox][aria-label*="Buy groceries"]')`)
    await page.waitFor(`document.body.innerText.includes('Completed')`, 'completed toast')
    await page.screenshot('04-completed-toast-mobile')
    await sleep(800)
    const { data } = await admin.from('tasks').select('status, completed_at').eq('user_id', userId).eq('title', 'Buy groceries').single()
    if (data?.status !== 'completed' || !data.completed_at) throw new Error('completion not saved')
  })

  const QUICK = 'input[aria-label="Quick add a task"]'
  const quickSubmit = `document.querySelector('${QUICK}').form.querySelector('button[type=submit]')`
  const lagos = (iso: string) => {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    return f.format(new Date(iso)).replace(',', '')
  }
  const lagosDay = (msFromNow: number) => lagos(new Date(Date.now() + msFromNow).toISOString()).slice(0, 10)

  await step('Quick add understands date, time, repeat, category and priority', async () => {
    await page.waitFor(`document.querySelector('${QUICK}')`, 'quick add box')
    await page.type(QUICK, 'Water plants tomorrow 7am every week #home !high')
    await page.waitFor(
      `(() => { const f = document.querySelector('${QUICK}').form.innerText; return f.includes('Tomorrow') && f.includes('07:00') && f.includes('Home') && f.includes('High') })()`,
      'understood chips',
    )
    await page.screenshot('04a-quick-add-mobile')
    await page.click(quickSubmit)
    await page.waitFor(`document.body.innerText.includes('Task added')`, 'added toast')
    await page.waitFor(`document.querySelector('${QUICK}').value === ''`, 'box cleared')
    let row: { title: string; due_at: string | null; repeat_rule: string | null; priority: string; category_id: string | null } | null = null
    for (let i = 0; i < 20 && !row; i++) {
      const r = await admin.from('tasks').select('title, due_at, repeat_rule, priority, category_id').eq('user_id', userId).eq('title', 'Water plants').maybeSingle()
      row = r.data
      if (!row) await sleep(300)
    }
    if (!row) throw new Error('quick-added task not saved')
    const { data: home } = await admin.from('categories').select('id').eq('user_id', userId).eq('name', 'Home').single()
    if (row.repeat_rule !== 'weekly' || row.priority !== 'high' || row.category_id !== home?.id) throw new Error(`saved wrongly: ${JSON.stringify(row)}`)
    if (lagos(row.due_at!) !== `${lagosDay(24 * 3_600_000)} 07:00`) throw new Error(`due ${lagos(row.due_at!)}`)
  })

  await step('Checklist: add steps, tick one, progress shows on the card', async () => {
    await page.click(byText('main button', 'Water plants'))
    await page.waitFor(`document.querySelector('[role=dialog] input[aria-label="New checklist item"]')`, 'checklist in details')
    const NEW = '[role=dialog] input[aria-label="New checklist item"]'
    await page.type(NEW, 'Buy compost')
    await page.enter(NEW)
    await page.waitFor(`document.querySelector('[role=dialog] [role=checkbox][aria-label="Buy compost"]')`, 'first step')
    await page.type(NEW, 'Repot the fern')
    await page.enter(NEW)
    await page.waitFor(`document.querySelector('[role=dialog] [role=checkbox][aria-label="Repot the fern"]')`, 'second step')
    await page.click(`document.querySelector('[role=dialog] [role=checkbox][aria-label="Buy compost"]')`)
    await page.waitFor(`document.querySelector('[role=dialog]').innerText.includes('1/2 done')`, 'progress 1/2')
    await page.screenshot('04b-checklist-mobile')
    let ok = false
    for (let i = 0; i < 20 && !ok; i++) {
      const { data } = await admin.from('subtasks').select('title, is_done').eq('user_id', userId).order('position')
      ok = data?.length === 2 && data[0]!.title === 'Buy compost' && data[0]!.is_done && !data[1]!.is_done
      if (!ok) await sleep(300)
    }
    if (!ok) throw new Error('checklist not saved')
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await page.waitFor(`!document.querySelector('[role=dialog]')`, 'dialog closes')
    await page.waitFor(byText('main li', 'Water plants') + `?.innerText.includes('1/2')`, 'card shows 1/2')
  })

  await step('Offline: changes are kept (even after a reload) and sync when back online', async () => {
    await page.send('Network.enable')
    try {
      await offlineScenario()
    } finally {
      // Never leave the rest of the test without a network.
      await page.offline(false)
    }
  })

  async function offlineScenario() {
    await page.offline(true)
    await page.waitFor(`document.body.innerText.includes("You're offline")`, 'offline banner')
    await page.type(QUICK, 'Offline errand tomorrow')
    await page.click(quickSubmit)
    await page.waitFor(byText('main button', 'Offline errand'), 'offline task listed')
    await page.click(`document.querySelector('[role=checkbox][aria-label*="Call mum"]')`)
    await page.waitFor(`document.body.innerText.includes('2 changes saved on this device')`, 'pending count')
    await page.screenshot('04c-offline-mobile')
    const early = await admin.from('tasks').select('id').eq('user_id', userId).eq('title', 'Offline errand')
    if (early.data?.length) throw new Error('reached the server while offline')

    // Reopen the app with no connection: the change is still there.
    await page.send('Page.reload')
    await sleep(500)
    await page.waitFor(byText('main button', 'Offline errand'), 'offline task survives reload')
    await page.waitFor(`document.body.innerText.includes('2 changes saved on this device')`, 'queue survives reload')

    await page.offline(false)
    let synced = false
    for (let i = 0; i < 40 && !synced; i++) {
      const t = await admin.from('tasks').select('id').eq('user_id', userId).eq('title', 'Offline errand')
      const c = await admin.from('tasks').select('status').eq('user_id', userId).eq('title', 'Call mum').single()
      synced = t.data?.length === 1 && c.data?.status === 'completed'
      if (!synced) await sleep(500)
    }
    if (!synced) throw new Error('offline changes did not sync')
    await page.waitFor(`!document.body.innerText.includes('saved on this device') && !document.body.innerText.includes('Syncing')`, 'banner clears')
    const left = await page.eval<number>(`Object.keys(localStorage).filter(k => k.startsWith('taskflow-outbox:')).length`)
    if (left) throw new Error('queue not emptied after sync')
  }

  await step('Task details open and show actions', async () => {
    await page.click(byText('main button', 'Renew car insurance'))
    await page.waitFor(`document.querySelector('[role=dialog]')?.innerText.includes('Reschedule')`, 'details dialog')
    await page.screenshot('05-task-details-mobile')
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await page.waitFor(`!document.querySelector('[role=dialog]')`, 'dialog closes')
  })

  await step('All tasks: search and filters', async () => {
    await page.goto('/tasks?status=overdue')
    await page.waitFor(`document.body.innerText.includes('Send invoice to client')`, 'overdue filter')
    await page.type('input[type=search]', 'insurance')
    await page.waitFor(`document.body.innerText.includes('1 task')`, 'search narrows results')
    await page.screenshot('06-tasks-search-mobile')
  })

  await step('Calendar month / week / day views', async () => {
    await page.goto('/calendar')
    await page.waitFor(`document.querySelector('[role=grid]')`, 'month grid')
    await page.screenshot('07-calendar-month-mobile')
    await page.goto('/calendar?view=week')
    await page.waitFor(`document.body.innerText.includes('Today')`, 'week view')
    await page.screenshot('08-calendar-week-mobile')
    await page.goto('/calendar?view=day')
    await page.waitFor(`document.body.innerText.includes('Completed this day') || document.body.innerText.includes('Nothing scheduled')`, 'day view')
  })

  await step('Progress shows real statistics and chart', async () => {
    await page.goto('/progress')
    await page.waitFor(`document.body.innerText.includes('Completed per week')`, 'chart')
    const body = await page.text('main')
    if (!/Completed\s*\n?\s*[1-9]/.test(body)) throw new Error('completed count not shown')
    // Points and badges card.
    await page.waitFor(`document.querySelector('#rewards-title') && document.body.textContent.includes('Five in a day') && document.body.textContent.includes('Level 1')`, 'rewards card')
    await page.screenshot('09-progress-mobile')
    await page.screenshot('09b-progress-rewards-mobile')
  })

  await step('Settings: profile, notifications, categories', async () => {
    await page.goto('/settings')
    await page.waitFor(`document.querySelector('#fullName')?.value === 'Ada Lovelace'`, 'profile loaded')
    await page.waitFor(`document.body.innerText.includes('Home') && document.body.innerText.includes('tasks')`, 'categories loaded')
    const body = (await page.text('main')).toLowerCase()
    for (const s of ['Reminder notifications', 'Morning summary', 'Your devices', 'Reminder sounds', 'Your songs', 'Calendar', 'Work', 'Home', 'Appearance']) {
      if (!body.includes(s.toLowerCase())) throw new Error(`missing "${s}"`)
    }
    await page.screenshot('10-settings-mobile')
  })

  await step('Dark theme', async () => {
    await page.click(`document.querySelector('[role=radio][aria-checked]') && [...document.querySelectorAll('[role=radio]')].find(b => b.innerText.includes('Dark'))`)
    await page.waitFor(`document.documentElement.classList.contains('dark')`, 'dark class')
    await page.goto('/dashboard')
    await page.waitFor(`document.body.innerText.includes('Overdue')`, 'dashboard')
    await page.screenshot('11-dashboard-dark-mobile')
    await page.eval(`localStorage.setItem('taskflow-theme','light')`)
  })

  await step('Reminder sounds: add a song, preview it, use it on a task, and the reminder rings in the app', async () => {
    // A 1-second test tone as a WAV file, chosen through the real file input.
    const wav = join(profileDir, 'test-chime.wav')
    writeFileSync(wav, makeWav(1, 660))
    await page.goto('/settings')
    await page.waitFor(`document.querySelector('input[type=file][aria-label="Choose a song file"]')`, 'song file input')
    const { root } = await page.send<{ root: { nodeId: number } }>('DOM.getDocument')
    const { nodeId } = await page.send<{ nodeId: number }>('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: 'input[type=file][aria-label="Choose a song file"]',
    })
    await page.send('DOM.setFileInputFiles', { nodeId, files: [wav] })
    await page.waitFor(`document.querySelector('button[aria-label="Play “test-chime”"]')`, 'song listed', 20000)

    // Preview plays (the button flips to Stop) and stops.
    await page.click(`document.querySelector('button[aria-label="Play “test-chime”"]')`)
    await page.waitFor(`document.querySelector('button[aria-label="Stop “test-chime”"]')`, 'song preview playing')
    await page.eval(`document.getElementById('reminder-sounds').scrollIntoView({ block: 'start' })`)
    await page.screenshot('10b-reminder-sounds-mobile')
    await page.click(`document.querySelector('button[aria-label="Stop “test-chime”"]')`)
    await page.waitFor(`document.querySelector('button[aria-label="Play “test-chime”"]')`, 'song preview stopped')

    const songId = await page.eval<string>(`new Promise((resolve, reject) => {
      const req = indexedDB.open('taskflow-sounds');
      req.onsuccess = () => {
        const get = req.result.transaction('songs').objectStore('songs').getAll();
        get.onsuccess = () => resolve(get.result.find((s) => s.name === 'test-chime')?.id ?? '');
        get.onerror = () => reject(get.error);
      };
      req.onerror = () => reject(req.error);
    })`)
    if (!songId) throw new Error('song not stored on the device')

    // A task whose reminder comes due in ~35 seconds, using that song.
    const remindAt = new Date(Date.now() + 35_000)
    const t = await admin
      .from('tasks')
      .insert({ user_id: userId, title: 'Stretch break', due_at: new Date(Date.now() + 10 * 60_000).toISOString(), reminder_sound: `song:${songId}` })
      .select()
      .single()
    if (t.error) throw t.error
    await admin.from('reminders').insert({ user_id: userId, task_id: t.data.id, remind_at: remindAt.toISOString() })

    // The edit form shows the chosen sound.
    await page.goto('/')
    await page.waitFor(byText('main button', 'Stretch break'), 'task listed')
    await page.click(byText('main button', 'Stretch break'))
    await page.click(byText('[role=dialog] button', 'Edit'))
    await page.waitFor(`document.querySelector('#task-sound')?.value === 'song:${songId}'`, 'sound picker shows the song')
    const label = await page.eval<string>(`document.querySelector('#task-sound').selectedOptions[0].innerText`)
    if (label !== 'test-chime') throw new Error(`picker shows "${label}"`)
    await page.eval(`document.querySelector('#task-sound').scrollIntoView({ block: 'center' })`)
    await page.screenshot('10d-task-sound-picker-mobile')
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await page.waitFor(`!document.querySelector('[role=dialog]')`, 'form closes')

    // The reminder screen appears on time and the song is playing.
    await page.waitFor(
      `[...document.querySelectorAll('[role=dialog]')].some(d => d.innerText.includes('Stretch break') && d.innerText.includes('Reminder'))`,
      'reminder screen',
      Math.max(5000, remindAt.getTime() - Date.now() + 15000),
    )
    const lateMs = Date.now() - remindAt.getTime()
    if (lateMs > 5000) throw new Error(`rang ${Math.round(lateMs / 1000)}s late`)
    await page.waitFor(byText('[role=dialog] button', 'Stop sound'), 'sound playing')
    await page.screenshot('10c-reminder-ringing-mobile')

    // Snooze: the screen closes and a reminder is set ~10 minutes ahead.
    await page.click(`document.querySelector('[role=dialog] button[aria-label="Snooze 10 minutes"]')`)
    await page.waitFor(`!document.querySelector('[role=dialog]')`, 'reminder screen closes')
    await page.waitFor(`document.body.innerText.includes('Snoozed for 10 minutes')`, 'snooze toast')
    let ahead = 0
    for (let i = 0; i < 20 && !(ahead > 9 * 60_000); i++) {
      const { data } = await admin.from('reminders').select('remind_at').eq('task_id', t.data.id).is('sent_at', null)
      ahead = Math.max(0, ...(data ?? []).map((r) => new Date(r.remind_at).getTime() - Date.now()))
      if (!(ahead > 9 * 60_000)) await sleep(300)
    }
    if (!(ahead > 9 * 60_000 && ahead <= 10 * 60_000)) throw new Error(`snoozed reminder is ${Math.round(ahead / 1000)}s ahead`)

    // Clean up so later steps see the original sample data.
    await admin.from('tasks').delete().eq('id', t.data.id)
  })

  await step('Calendar: create the private link, then add one task from its details', async () => {
    await page.goto('/settings')
    await page.waitFor(byText('button', 'Create calendar link'), 'create link button')
    await page.click(byText('button', 'Create calendar link'))
    await page.waitFor(`document.querySelector('#calendar-link')?.value.includes('/functions/v1/calendar-feed/')`, 'link shown')
    const link = await page.eval<string>(`document.querySelector('#calendar-link').value`)
    const google = await page.eval<string>(`${byText('a', 'Google Calendar')}?.href ?? ''`)
    const apple = await page.eval<string>(`${byText('a', 'Apple Calendar')}?.href ?? ''`)
    if (!google.startsWith('https://calendar.google.com/calendar/render?cid=webcal')) throw new Error(`google link ${google}`)
    if (!apple.startsWith('webcal://')) throw new Error(`apple link ${apple}`)
    const res = await fetch(link)
    const ics = await res.text()
    if (res.status !== 200 || !ics.includes('SUMMARY:Renew car insurance')) throw new Error(`feed ${res.status}`)
    await page.eval(`document.querySelector('#calendar-link').scrollIntoView({ block: 'center' })`)
    await page.screenshot('10e-settings-calendar-mobile')

    // Turn it off again through the confirm dialog.
    await page.click(byText('button', 'Turn off'))
    await page.waitFor(`document.querySelector('[role=dialog]')?.innerText.includes('Turn off the calendar link?')`, 'confirm')
    await page.click(`[...document.querySelectorAll('[role=dialog] button')].find(b => b.innerText.trim() === 'Turn off')`)
    await page.waitFor(byText('button', 'Create calendar link'), 'link turned off')
    if ((await fetch(link)).status !== 404) throw new Error('old link still works after turning off')

    // One-off event from a task.
    await page.goto('/tasks')
    await page.waitFor(byText('main button', 'Renew car insurance'), 'task list')
    await page.click(byText('main button', 'Renew car insurance'))
    await page.waitFor(byText('[role=dialog] button', 'Add to calendar'), 'add to calendar button')
    await page.eval(`(() => { const b = ${byText('[role=dialog] button', 'Add to calendar')};
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })) })()`)
    await page.waitFor(`document.querySelector('[role=menu]')?.innerText.includes('Apple or other')`, 'calendar menu')
    const g = await page.eval<string>(`[...document.querySelectorAll('[role=menu] a')].find(a => a.innerText.includes('Google'))?.href ?? ''`)
    const params = new URL(g).searchParams
    if (params.get('action') !== 'TEMPLATE' || params.get('text') !== 'Renew car insurance' || !params.get('dates')) {
      throw new Error(`google event link ${g}`)
    }
    await page.screenshot('10f-add-to-calendar-mobile')
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await page.waitFor(`!document.querySelector('[role=menu]')`, 'menu closes')
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await page.waitFor(`!document.querySelector('[role=dialog]')`, 'dialog closes')
  })

  await step('People: invite link, send a task, nudge, and "From …" on a task someone sent you', async () => {
    // A second person, already connected to Ada.
    const { data: g, error } = await admin.auth.admin.createUser({
      email: `taskflow-ui-grace-${Date.now().toString(36)}@example.com`,
      password: `Grace-${Date.now()}-x9`,
      email_confirm: true,
      user_metadata: { full_name: 'Grace Hopper', timezone: 'Africa/Lagos' },
    })
    if (error) throw error
    graceId = g.user.id
    const link = await admin.from('connections').insert([
      { user_id: userId, friend_id: graceId },
      { user_id: graceId, friend_id: userId },
    ])
    if (link.error) throw link.error

    await page.goto('/people')
    await page.waitFor(byText('button', 'Create invite link'), 'people page')
    await page.click(byText('button', 'Create invite link'))
    await page.waitFor(`/\\/invite\\/[0-9a-f]{32}$/.test(document.querySelector('#invite-link')?.value ?? '')`, 'invite link')
    inviteLink = await page.eval<string>(`document.querySelector('#invite-link').value`)
    await page.waitFor(`document.body.innerText.includes('Grace Hopper')`, 'connection listed')
    if (!(await page.text('main')).includes('doesn’t expire')) throw new Error('invite text still mentions expiry')
    await page.screenshot('12a-people-mobile')

    // Send Grace a task.
    await page.click(byText('main button', 'Send a task'))
    await page.waitFor(`document.querySelector('#send-title')`, 'send dialog')
    await page.type('#send-title', 'Pick up the parcel')
    await page.type('#send-time', '18:00')
    await page.screenshot('12b-send-task-mobile')
    await page.click(`[...document.querySelectorAll('[role=dialog] button')].find(b => b.innerText.trim() === 'Send')`)
    await page.waitFor(`document.body.innerText.includes('Sent to Grace Hopper')`, 'sent toast')
    const { data: sentRows } = await admin.from('tasks').select('id, user_id, sent_by').eq('title', 'Pick up the parcel')
    if (sentRows?.length !== 1 || sentRows[0]!.user_id !== graceId || sentRows[0]!.sent_by !== userId) throw new Error('task not on Grace’s list')

    // It shows under "Tasks you sent"; nudge it.
    await page.waitFor(`document.body.textContent.includes('Tasks you sent') && document.body.textContent.includes('To Grace Hopper')`, 'sent list')
    await page.click(byText('main button', 'Nudge'))
    await page.waitFor(`document.body.innerText.includes('Reminded Grace Hopper')`, 'nudge toast')
    await page.waitFor(`document.body.innerText.includes('Nudged')`, 'nudged state')
    await page.screenshot('12c-people-sent-mobile')

    // Grace marks it done: Ada sees it done.
    await admin.from('tasks').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', sentRows[0]!.id)
    await page.goto('/people')
    await page.waitFor(`[...document.querySelectorAll('main li')].some(li => li.innerText.includes('Pick up the parcel') && li.innerText.includes('Done'))`, 'shows done')

    // A task Grace sends Ada shows "From Grace Hopper".
    const fromGrace = await admin
      .from('tasks')
      .insert({ user_id: userId, sent_by: graceId, title: 'Bring the charger', due_at: new Date(Date.now() + 2 * 3_600_000).toISOString() })
    if (fromGrace.error) throw fromGrace.error
    await page.goto('/tasks')
    await page.waitFor(`[...document.querySelectorAll('main li')].some(li => li.innerText.includes('Bring the charger') && li.innerText.includes('From Grace Hopper'))`, 'From label')
    await page.screenshot('12d-from-label-mobile')
  })

  await step('Owner stats: hidden and refused for normal users; shown to an admin', async () => {
    await page.goto('/admin')
    await page.waitFor(`document.body.textContent.includes('This page is for the app owner')`, 'refusal message')
    await page.goto('/settings')
    await page.waitFor(`document.querySelector('#fullName')?.value === 'Ada Lovelace'`, 'settings loaded')
    await sleep(1500)
    if (await page.eval<boolean>(`document.body.textContent.includes('Usage stats')`)) throw new Error('Owner link shown to a non-admin')

    const add = await admin.from('app_admins').insert({ user_id: userId })
    if (add.error) throw add.error
    try {
      await page.goto('/settings')
      await page.waitFor(`document.body.textContent.includes('Usage stats')`, 'owner link')
      await page.click(`document.querySelector('a[href="/admin"]')`)
      await page.waitFor(`document.body.textContent.includes('People signed up') && document.body.textContent.includes('Points & badges') && document.querySelector('[role=list][aria-label*="per day"]')`, 'stats page')
      const text = await page.eval<string>(`document.querySelector('main').textContent`)
      if (text.includes('@')) throw new Error('stats page shows an email')
      await page.screenshot('14a-admin-mobile')
      await page.viewport(1280, 860, false)
      await sleep(300)
      await page.screenshot('14b-admin-desktop')
      await page.viewport(390, 844, true)
    } finally {
      await admin.from('app_admins').delete().eq('user_id', userId)
    }
  })

  await step('Desktop layout (sidebar)', async () => {
    await page.viewport(1280, 860, false)
    await page.goto('/dashboard')
    await page.waitFor(`document.querySelector('aside')?.offsetWidth > 0`, 'sidebar visible')
    await page.screenshot('12-dashboard-desktop')
    await page.goto('/calendar')
    await page.waitFor(`document.querySelector('[role=grid]')`, 'month grid')
    await page.screenshot('13-calendar-desktop')
  })

  await step('PWA: manifest + service worker active', async () => {
    const manifest = await fetch(`${APP}/manifest.webmanifest`).then((r) => r.json() as Promise<{ display: string }>)
    if (manifest.display !== 'standalone') throw new Error('manifest display is not standalone')
    await page.waitFor(`navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true)`, 'service worker')
    const active = await page.eval<boolean>(`navigator.serviceWorker.ready.then(r => !!r.active)`)
    if (!active) throw new Error('service worker not active')
  })

  await step('Logout returns to /login; later visits to "/" skip the landing page', async () => {
    await page.viewport(390, 844, true)
    await page.goto('/settings')
    await page.waitFor(byText('button', 'Log out'), 'logout button')
    await page.click(byText('button', 'Log out'))
    await page.waitFor(`location.pathname === '/login'`, 'back at login')
    const leftovers = await page.eval<string[]>(
      `Object.keys(localStorage).filter(k => k.startsWith('taskflow-cache:') || k.startsWith('taskflow-outbox:') || k === 'taskflow-auth')`,
    )
    if (leftovers.length > 0) throw new Error(`user data left in storage after logout: ${leftovers.map((k) => k.replace(/[0-9a-f-]{36}/, '<id>')).join(', ')}`)
    // Returning visitor on this device: "/" goes to log in, but /welcome still works.
    await page.goto('/')
    await page.waitFor(`location.pathname === '/login'`, '/ -> /login after logout')
    await page.click(byText('a', 'What is Taskflow?'))
    await page.waitFor(`location.pathname === '/welcome' && document.body.innerText.includes('Plan your day')`, '/welcome')
    // Opening an invite link signed out shows who invited you.
    await page.goto(new URL(inviteLink).pathname)
    await page.waitFor(`document.body.innerText.includes('Ada Lovelace invited you to Taskflow')`, 'invite page signed out')
    if ((await page.eval<string>(`localStorage.getItem('taskflow-pending-invite')`)) !== inviteLink.split('/').pop()) throw new Error('invite not remembered for after login')
    await page.screenshot('12e-invite-signed-out-mobile')
  })

  ws.close()
  chrome.kill()
  await sleep(1500)
  try {
    rmSync(profileDir, { recursive: true, force: true })
  } catch {
    // Windows may still hold the folder briefly; it lives in the temp dir anyway.
  }
}

try {
  await main()
} catch (err) {
  steps.push(`FAIL  setup: ${(err as Error).message}`)
} finally {
  if (userId) await admin.auth.admin.deleteUser(userId).catch(() => undefined)
  if (graceId) await admin.auth.admin.deleteUser(graceId).catch(() => undefined)
  for (const p of procs) {
    try {
      if (process.platform === 'win32' && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' })
      else p.kill()
    } catch {
      // ignore
    }
  }
}

for (const s of steps) console.log(s)
const failed = steps.filter((s) => s.startsWith('FAIL')).length
if (problems.length) {
  console.log('\nBrowser console problems:')
  for (const p of [...new Set(problems)]) console.log('  - ' + p)
}
console.log(`\n${steps.length - failed}/${steps.length} steps passed; ${problems.length} console problem(s). Screenshots in ./${OUT}`)
await sleep(500)
process.exit(failed || problems.length ? 1 : 0)
