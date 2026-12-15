// Builds iCalendar (.ics) text for tasks (RFC 5545).
//
// Shared by:
// - the calendar-feed Edge Function (the "subscribe" link), and
// - the app's "Add to calendar" button (one-off event file / links).
//
// Pure, no imports: runs in Deno, the browser and Node tests.
//
// Conventions match the app (src/utils/dates.ts): a task with a date but no
// time is stored at 23:59 in the user's time zone, so it becomes an all-day
// event. Timed tasks become a 30-minute event starting at the due time.
// No alarms are added: Taskflow sends its own reminders, and calendar alarms
// would make every reminder ring twice.

export interface IcsTask {
  id: string
  title: string
  description?: string | null
  due_at: string
  status: string
  priority?: string | null
  category?: string | null
  repeat_rule?: string | null
  updated_at?: string | null
}

export const EVENT_MINUTES = 30
const ALL_DAY_TIME = '23:59'
const PRODID = '-//Taskflow//Tasks//EN'

const pad = (n: number) => String(n).padStart(2, '0')

const formatters = new Map<string, Intl.DateTimeFormat>()
function localParts(date: Date, tz: string): { y: number; m: number; d: number; time: string } {
  let f = formatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    formatters.set(tz, f)
  }
  const p: Record<string, string> = {}
  for (const part of f.formatToParts(date)) p[part.type] = part.value
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), time: `${pad(Number(p.hour) % 24)}:${p.minute}` }
}

/** A time zone the runtime knows, falling back to UTC. */
export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz) return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return tz
  } catch {
    return 'UTC'
  }
}

/** 20261215T083000Z */
export function icsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

function icsDate(y: number, m: number, d: number): string {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}`
}

export type EventTiming =
  | { allDay: true; start: string; end: string } // YYYYMMDD, end exclusive
  | { allDay: false; start: Date; end: Date }

/** When the calendar event for a task starts and ends. */
export function eventTiming(dueIso: string, tz: string): EventTiming {
  const due = new Date(dueIso)
  const p = localParts(due, tz)
  if (p.time === ALL_DAY_TIME) {
    return { allDay: true, start: icsDate(p.y, p.m, p.d), end: icsDate(p.y, p.m, p.d + 1) }
  }
  return { allDay: false, start: due, end: new Date(due.getTime() + EVENT_MINUTES * 60_000) }
}

/** Escapes TEXT values (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
}

const encoder = new TextEncoder()

/** Folds a content line to at most 75 octets per line, never splitting a character or an escape like \n. */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const ch of line.match(/\\.|[\s\S]/gu) ?? []) {
    const size = encoder.encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // continuation lines start with a space
    if (bytes + size > limit) {
      out.push(current)
      current = ''
      bytes = 0
    }
    current += ch
    bytes += size
  }
  out.push(current)
  return out.join('\r\n ')
}

const PRIORITY_LABEL: Record<string, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }
const ICS_PRIORITY: Record<string, number> = { urgent: 1, high: 3, medium: 5, low: 9 }
const REPEAT_LABEL: Record<string, string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
}

/** The event's notes: the task description plus its details. */
export function eventNotes(task: IcsTask): string {
  const lines: string[] = []
  if (task.description?.trim()) lines.push(task.description.trim(), '')
  if (task.priority && PRIORITY_LABEL[task.priority]) lines.push(`Priority: ${PRIORITY_LABEL[task.priority]}`)
  if (task.category) lines.push(`Category: ${task.category}`)
  if (task.repeat_rule && REPEAT_LABEL[task.repeat_rule]) lines.push(`Repeats: ${REPEAT_LABEL[task.repeat_rule]}`)
  if (task.status === 'completed') lines.push('Completed in Taskflow')
  lines.push('From Taskflow')
  return lines.join('\n')
}

/** Calendar title: completed tasks get a tick so they stand out as done. */
export function eventTitle(task: IcsTask): string {
  return task.status === 'completed' ? `✓ ${task.title}` : task.title
}

function eventLines(task: IcsTask, tz: string, stamp: Date): string[] {
  const t = eventTiming(task.due_at, tz)
  const updated = task.updated_at ? new Date(task.updated_at) : stamp
  const lines = [
    'BEGIN:VEVENT',
    `UID:task-${task.id}@taskflow`,
    `DTSTAMP:${icsUtc(stamp)}`,
    `LAST-MODIFIED:${icsUtc(updated)}`,
    // Grows with every edit, so calendars that cache events notice changes.
    `SEQUENCE:${Math.max(0, Math.floor(updated.getTime() / 1000) - 1_700_000_000)}`,
  ]
  if (t.allDay) lines.push(`DTSTART;VALUE=DATE:${t.start}`, `DTEND;VALUE=DATE:${t.end}`)
  else lines.push(`DTSTART:${icsUtc(t.start)}`, `DTEND:${icsUtc(t.end)}`)
  lines.push(
    `SUMMARY:${escapeText(eventTitle(task))}`,
    `DESCRIPTION:${escapeText(eventNotes(task))}`,
    // Shows as "free" so tasks don't block time in scheduling tools.
    'TRANSP:TRANSPARENT',
    'STATUS:CONFIRMED',
  )
  if (task.category) lines.push(`CATEGORIES:${escapeText(task.category)}`)
  if (task.priority && ICS_PRIORITY[task.priority]) lines.push(`PRIORITY:${ICS_PRIORITY[task.priority]}`)
  lines.push('END:VEVENT')
  return lines
}

export interface CalendarOptions {
  tz: string
  /** For a subscribed calendar: its name and how often apps should refresh. */
  name?: string
  refreshMinutes?: number
  now?: Date
}

/** A complete .ics file. Tasks without a due date are skipped. */
export function buildCalendar(tasks: readonly IcsTask[], opts: CalendarOptions): string {
  const tz = safeTimeZone(opts.tz)
  const stamp = opts.now ?? new Date()
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${PRODID}`, 'CALSCALE:GREGORIAN']
  if (opts.name) {
    lines.push('METHOD:PUBLISH', `X-WR-CALNAME:${escapeText(opts.name)}`, `NAME:${escapeText(opts.name)}`)
    lines.push(`X-WR-TIMEZONE:${tz}`)
  }
  if (opts.refreshMinutes) {
    lines.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${opts.refreshMinutes}M`, `X-PUBLISHED-TTL:PT${opts.refreshMinutes}M`)
  }
  for (const task of tasks) {
    if (!task.due_at || Number.isNaN(new Date(task.due_at).getTime())) continue
    lines.push(...eventLines(task, tz, stamp))
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

// ------------------------------------------------- "Add to calendar" links

/** Google Calendar "new event" page, filled in with the task. */
export function googleCalendarUrl(task: IcsTask, tz: string): string {
  const t = eventTiming(task.due_at, safeTimeZone(tz))
  const dates = t.allDay ? `${t.start}/${t.end}` : `${icsUtc(t.start)}/${icsUtc(t.end)}`
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: eventTitle(task),
    dates,
    details: eventNotes(task),
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** Outlook.com "new event" page, filled in with the task. */
export function outlookCalendarUrl(task: IcsTask, tz: string): string {
  const t = eventTiming(task.due_at, safeTimeZone(tz))
  const isoDay = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: eventTitle(task),
    body: eventNotes(task),
  })
  if (t.allDay) {
    params.set('startdt', isoDay(t.start))
    params.set('enddt', isoDay(t.end))
    params.set('allday', 'true')
  } else {
    params.set('startdt', t.start.toISOString())
    params.set('enddt', t.end.toISOString())
  }
  return `https://outlook.live.com/calendar/0/action/compose?${params.toString()}`
}

/** A safe file name for the downloaded event. */
export function icsFileName(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60)
  return `${base || 'task'}.ics`
}
