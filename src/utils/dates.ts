// Time-zone-aware date helpers. Pure (no imports) so they're unit-testable.
//
// Conventions:
// - A "day key" is 'YYYY-MM-DD' in the user's time zone.
// - A task with a date but no specific time is stored at 23:59 local time
//   on that day (so it only becomes overdue once the day is over).

export const ALL_DAY_TIME = '23:59'

export interface ZonedParts {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>()
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    })
    partsFormatters.set(tz, f)
  }
  return f
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

export function zonedParts(date: Date, tz: string): ZonedParts {
  const out: Record<string, string> = {}
  for (const p of partsFormatter(tz).formatToParts(date)) out[p.type] = p.value
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    weekday: WEEKDAYS[out.weekday ?? 'Sun'] ?? 0,
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' for this instant in the given time zone. */
export function dayKey(date: Date, tz: string): string {
  const p = zonedParts(date, tz)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** 'HH:mm' for this instant in the given time zone. */
export function timeKey(date: Date, tz: string): string {
  const p = zonedParts(date, tz)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

function parseDayKey(key: string): [number, number, number] {
  const [y, m, d] = key.split('-').map(Number)
  return [y ?? 1970, m ?? 1, d ?? 1]
}

/** Offset of the time zone from UTC at this instant, in ms. */
function offsetMs(date: Date, tz: string): number {
  const p = zonedParts(date, tz)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
  return asUtc - Math.floor(date.getTime() / 60000) * 60000
}

/** The instant when the wall clock in `tz` shows `key` + `time` ('HH:mm'). */
export function zonedToUtc(key: string, time: string, tz: string): Date {
  const [y, m, d] = parseDayKey(key)
  const [hh, mm] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh ?? 0, mm ?? 0)
  let result = guess - offsetMs(new Date(guess), tz)
  // Second pass handles days when the clocks change.
  const corrected = guess - offsetMs(new Date(result), tz)
  if (corrected !== result) result = corrected
  return new Date(result)
}

/** Add whole days to a day key (calendar maths, no time zone issues). */
export function addDays(key: string, days: number): string {
  const [y, m, d] = parseDayKey(key)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export function addMonths(key: string, months: number): string {
  const [y, m] = parseDayKey(key)
  const dt = new Date(Date.UTC(y, m - 1 + months, 1))
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-01`
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(key: string): number {
  const [y, m, d] = parseDayKey(key)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Monday-based week start. */
export function startOfWeek(key: string): string {
  const wd = weekdayOf(key)
  return addDays(key, -((wd + 6) % 7))
}

export function startOfMonth(key: string): string {
  return key.slice(0, 8) + '01'
}

export function daysInMonth(key: string): number {
  const [y, m] = parseDayKey(key)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Inclusive list of day keys. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let k = from; k <= to && out.length < 1000; k = addDays(k, 1)) out.push(k)
  return out
}

export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = parseDayKey(a)
  const [by, bm, bd] = parseDayKey(b)
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000)
}

/** true when a stored due time means "any time that day". */
export function isAllDay(date: Date, tz: string): boolean {
  return timeKey(date, tz) === ALL_DAY_TIME
}

// ------------------------------------------------------------ formatting
const labelFormatters = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = tz + JSON.stringify(opts)
  let f = labelFormatters.get(k)
  if (!f) {
    f = new Intl.DateTimeFormat(undefined, { timeZone: tz, ...opts })
    labelFormatters.set(k, f)
  }
  return f
}

/** Day key -> "Mon 12 Jan" (or with year when not this year). */
export function formatDayKey(key: string, todayKey: string, opts?: { long?: boolean }): string {
  const [y, m, d] = parseDayKey(key)
  const date = new Date(Date.UTC(y, m - 1, d, 12))
  const sameYear = key.slice(0, 4) === todayKey.slice(0, 4)
  return fmt('UTC', {
    weekday: opts?.long ? 'long' : 'short',
    day: 'numeric',
    month: opts?.long ? 'long' : 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date)
}

export function formatTime(date: Date, tz: string): string {
  return fmt(tz, { hour: 'numeric', minute: '2-digit' }).format(date)
}

/** "Today", "Tomorrow", "Yesterday", weekday within a week, else "Mon 12 Jan". */
export function relativeDayLabel(key: string, todayKey: string): string {
  const diff = diffDays(todayKey, key)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff > 1 && diff < 7) {
    const [y, m, d] = parseDayKey(key)
    return fmt('UTC', { weekday: 'long' }).format(new Date(Date.UTC(y, m - 1, d, 12)))
  }
  return formatDayKey(key, todayKey)
}

/** Due label for a task: "Today", "Tomorrow 14:00", "Mon 12 Jan", ... */
export function formatDue(dueIso: string, tz: string, now: Date): string {
  const due = new Date(dueIso)
  const label = relativeDayLabel(dayKey(due, tz), dayKey(now, tz))
  return isAllDay(due, tz) ? label : `${label}, ${formatTime(due, tz)}`
}

export function monthLabel(key: string): string {
  const [y, m] = parseDayKey(key)
  return fmt('UTC', { month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, 15)))
}
