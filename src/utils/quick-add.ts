// Quick add: turns "Pay rent every month on the 1st at 9am #bills !high"
// into a title plus date, time, repeat, category and priority.
// Pure (relative imports only) so it can be unit-tested with plain Node.
import type { RepeatRule, TaskPriority } from '../types/task.ts'
import { addDays, dayKey, daysInMonth, timeKey, weekdayOf } from './dates.ts'

export type QuickAddPart = 'date' | 'time' | 'repeat' | 'priority' | 'category'

export interface QuickAddResult {
  title: string
  /** 'YYYY-MM-DD' in the user's time zone */
  dueDate: string | null
  /** 'HH:mm', or null for "any time that day" */
  dueTime: string | null
  repeatRule: RepeatRule | null
  priority: TaskPriority | null
  /** category as typed after '#' */
  categoryName: string | null
  /** the words recognised for each part (to show what was understood) */
  found: Partial<Record<QuickAddPart, string>>
}

export interface QuickAddOptions {
  now: Date
  tz: string
  /** parts to leave in the title instead of interpreting them */
  ignore?: ReadonlySet<QuickAddPart>
}

// Word boundaries that also work for accented letters.
const B = '(?<![\\p{L}\\p{N}_])'
const E = '(?![\\p{L}\\p{N}_])'
const re = (src: string) => new RegExp(B + src + E, 'iu')

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tues: 2, tue: 2,
  wednesday: 3, weds: 3, wed: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
}
const FULL_WEEKDAY = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday'
const ANY_WEEKDAY = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|tues|thurs|thur|weds|sun|mon|tue|wed|thu|fri|sat'

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5,
  june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9,
  october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
}
const MONTH = 'january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec'

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
}

const PART_OF_DAY: Record<string, string> = { morning: '09:00', afternoon: '14:00', evening: '18:00', night: '20:00' }

const pad = (n: number) => String(n).padStart(2, '0')
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

/** Soonest day with this weekday, today included unless `strictlyAfter`. */
function nextWeekday(today: string, weekday: number, strictlyAfter = false): string {
  let diff = (weekday - weekdayOf(today) + 7) % 7
  if (diff === 0 && strictlyAfter) diff = 7
  return addDays(today, diff)
}

/** Next day-of-month on or after today (skips months that are too short). */
function nextDayOfMonth(today: string, day: number): string | null {
  if (day < 1 || day > 31) return null
  let [y, m] = today.split('-').map(Number) as [number, number]
  for (let i = 0; i < 13; i++) {
    const candidate = keyOf(y, m, Math.min(day, 31))
    if (day <= daysInMonth(keyOf(y, m, 1)) && candidate >= today) return candidate
    m++
    if (m > 12) {
      m = 1
      y++
    }
  }
  return null
}

/** Next occurrence of a month + day (this year, or next year if passed). */
function nextMonthDay(today: string, month: number, day: number, year?: number): string | null {
  const thisYear = Number(today.slice(0, 4))
  for (const y of year ? [year] : [thisYear, thisYear + 1]) {
    if (day < 1 || day > daysInMonth(keyOf(y, month, 1))) continue
    const k = keyOf(y, month, day)
    if (year || k >= today) return k
  }
  return null
}

function addMonthsKeepDay(key: string, months: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number]
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return keyOf(ny, nm, Math.min(d, daysInMonth(keyOf(ny, nm, 1))))
}

function to24h(hour: number, minute: number, meridiem: string | undefined): string | null {
  if (minute > 59) return null
  if (meridiem) {
    if (hour < 1 || hour > 12) return null
    const pm = meridiem.toLowerCase().startsWith('p')
    hour = (hour % 12) + (pm ? 12 : 0)
  } else if (hour > 23) {
    return null
  }
  return `${pad(hour)}:${pad(minute)}`
}

const PRIORITY_WORDS: Record<string, TaskPriority> = {
  urgent: 'urgent', p1: 'urgent', '1': 'urgent',
  high: 'high', p2: 'high', '2': 'high',
  medium: 'medium', med: 'medium', p3: 'medium', '3': 'medium',
  low: 'low', p4: 'low', '4': 'low',
}

export function parseQuickAdd(input: string, { now, tz, ignore }: QuickAddOptions): QuickAddResult {
  const today = dayKey(now, tz)
  const nowTime = timeKey(now, tz)
  const skip = (p: QuickAddPart) => ignore?.has(p) ?? false
  const found: QuickAddResult['found'] = {}
  let text = ` ${input} `

  /** Remove the first match of `pattern` (that `accept` agrees to) and return it. */
  const take = (pattern: RegExp, accept?: (m: RegExpExecArray) => boolean): RegExpExecArray | null => {
    const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g')
    for (const m of text.matchAll(global)) {
      const match = m as RegExpExecArray
      if (accept && !accept(match)) continue
      text = text.slice(0, match.index) + ' ' + text.slice(match.index + match[0].length)
      return match
    }
    return null
  }

  /** Like take, but also converts the match; matches that convert to null are skipped. */
  const takeValue = (
    pattern: RegExp,
    convert: (m: RegExpExecArray) => string | null,
    accept?: (m: RegExpExecArray) => boolean,
  ): { match: RegExpExecArray; value: string } | null => {
    let value: string | null = null
    const match = take(pattern, (m) => (!accept || accept(m)) && (value = convert(m)) !== null)
    return match && value !== null ? { match, value: value as string } : null
  }

  let categoryName: string | null = null
  let priority: TaskPriority | null = null
  let repeatRule: RepeatRule | null = null
  let dueDate: string | null = null
  let dueTime: string | null = null
  let repeatDate: string | null = null
  let timeHint: string | null = null

  // ---------------- category: #name
  if (!skip('category')) {
    const m = take(/(?<=\s)#([\p{L}\p{N}_-]{1,50})(?=\s)/u)
    if (m) {
      categoryName = m[1]!
      found.category = m[0].trim()
    }
  }

  // ---------------- priority: !high, !!!, !p1
  if (!skip('priority')) {
    const m = take(/(?<=\s)(!!!|!!|!(urgent|high|medium|med|low|p[1-4]|[1-4]))(?=\s)/iu)
    if (m) {
      priority = m[1] === '!!!' ? 'urgent' : m[1] === '!!' ? 'high' : PRIORITY_WORDS[m[2]!.toLowerCase()]!
      found.priority = m[0].trim()
    }
  }

  // ---------------- repeat
  if (!skip('repeat')) {
    const rules: [RegExp, (m: RegExpExecArray) => void][] = [
      [re('(?:every\\s+(?:weekday|work\\s?day)s?|(?:on\\s+)?weekdays)'), () => (repeatRule = 'weekdays')],
      [
        re(`every\\s+(${ANY_WEEKDAY})s?`),
        (m) => {
          repeatRule = 'weekly'
          repeatDate = nextWeekday(today, WEEKDAYS[m[1]!.toLowerCase()]!)
        },
      ],
      [
        re('(?:every\\s+month|monthly)(?:\\s+on)?(?:\\s+the)?\\s+(\\d{1,2})(?:st|nd|rd|th)'),
        (m) => {
          repeatRule = 'monthly'
          repeatDate = nextDayOfMonth(today, Number(m[1]))
        },
      ],
      [
        re('every\\s+(\\d{1,2})(?:st|nd|rd|th)(?:\\s+of\\s+(?:the|each|every)\\s+month)?'),
        (m) => {
          repeatRule = 'monthly'
          repeatDate = nextDayOfMonth(today, Number(m[1]))
        },
      ],
      [re('(?:every\\s+(?:day|morning|evening|night)|everyday|daily)'), () => (repeatRule = 'daily')],
      [re('(?:every\\s+week|weekly)'), () => (repeatRule = 'weekly')],
      [re('(?:every\\s+month|monthly)'), () => (repeatRule = 'monthly')],
      [re('(?:every\\s+year|yearly|annually)'), () => (repeatRule = 'yearly')],
    ]
    for (const [pattern, apply] of rules) {
      const m = take(pattern)
      if (m) {
        apply(m)
        found.repeat = m[0].trim()
        break
      }
    }
  }

  // ---------------- time
  if (!skip('time')) {
    const rules: [RegExp, (m: RegExpExecArray) => string | null][] = [
      // 9am, 9:30 pm, at 9pm
      [
        re('(?:(?:at|@)\\s*)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*([ap])\\.?m\\.?'),
        (m) => to24h(Number(m[1]), Number(m[2] ?? 0), m[3]),
      ],
      // at 14:30, at 9 (1-6 without am/pm are read as afternoon: "at 5" = 17:00)
      [
        re('(?:at|@)\\s*(\\d{1,2})(?:[:.](\\d{2}))?'),
        (m) => {
          let h = Number(m[1])
          if (h >= 1 && h <= 6) h += 12
          return to24h(h, Number(m[2] ?? 0), undefined)
        },
      ],
      // 14:30
      [re('(\\d{1,2}):(\\d{2})'), (m) => to24h(Number(m[1]), Number(m[2]), undefined)],
      [re('(?:at\\s+)?(?:noon|midday)'), () => '12:00'],
    ]
    for (const [pattern, toTime] of rules) {
      const hit = takeValue(pattern, toTime)
      if (hit) {
        dueTime = hit.value
        found.time = hit.match[0].trim()
        break
      }
    }
  }

  // ---------------- date
  if (!skip('date')) {
    const prefix = '(?:(?:on|by|due)\\s+)?'
    const rules: [RegExp, (m: RegExpExecArray) => string | null, ((m: RegExpExecArray) => boolean)?][] = [
      [
        re('(\\d{4})-(\\d{2})-(\\d{2})'),
        (m) => {
          const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
          return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(keyOf(y, mo, 1)) ? keyOf(y, mo, d) : null
        },
      ],
      [re(prefix + '(?:the\\s+)?day\\s+after\\s+tomorrow'), () => addDays(today, 2)],
      [
        re(prefix + '(today|tod|tonight|tomorrow|tomorow|tmrw|tmr)(?:\\s+(morning|afternoon|evening|night))?'),
        (m) => {
          const word = m[1]!.toLowerCase()
          if (word === 'tonight') timeHint = '20:00'
          if (m[2]) timeHint = PART_OF_DAY[m[2].toLowerCase()]!
          return word.startsWith('to') && word !== 'tomorrow' && word !== 'tomorow' ? today : addDays(today, 1)
        },
      ],
      [
        re(`(?:(on|by|due)\\s+)?(?:(next|this)\\s+)?(${ANY_WEEKDAY})`),
        (m) => nextWeekday(today, WEEKDAYS[m[3]!.toLowerCase()]!, m[2]?.toLowerCase() === 'next'),
        // Short forms ("sat", "mon") only count with a lead-in word, so
        // "Sat exam prep" keeps its title.
        (m) => new RegExp(`^(?:${FULL_WEEKDAY})$`, 'i').test(m[3]!) || !!m[1] || !!m[2],
      ],
      [
        re('in\\s+(\\d{1,3}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(days?|weeks?|months?|years?)'),
        (m) => {
          const n = /^\d+$/.test(m[1]!) ? Number(m[1]) : NUMBER_WORDS[m[1]!.toLowerCase()]!
          const unit = m[2]!.toLowerCase()
          if (unit.startsWith('day')) return addDays(today, n)
          if (unit.startsWith('week')) return addDays(today, n * 7)
          if (unit.startsWith('month')) return addMonthsKeepDay(today, n)
          return addMonthsKeepDay(today, n * 12)
        },
      ],
      [
        re('next\\s+(week|month|year)'),
        (m) => {
          const unit = m[1]!.toLowerCase()
          if (unit === 'week') return nextWeekday(today, 1, true)
          if (unit === 'month') return addMonthsKeepDay(today.slice(0, 8) + '01', 1)
          return `${Number(today.slice(0, 4)) + 1}-01-01`
        },
      ],
      [
        re('(?:this\\s+|on\\s+the\\s+|at\\s+the\\s+)?weekend'),
        () => {
          const wd = weekdayOf(today)
          return wd === 0 || wd === 6 ? today : nextWeekday(today, 6)
        },
      ],
      [
        re(`${prefix}(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})(?:,?\\s+(\\d{4}))?`),
        (m) => nextMonthDay(today, MONTHS[m[2]!.toLowerCase()]!, Number(m[1]), m[3] ? Number(m[3]) : undefined),
      ],
      [
        re(`${prefix}(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`),
        (m) => nextMonthDay(today, MONTHS[m[1]!.toLowerCase()]!, Number(m[2]), m[3] ? Number(m[3]) : undefined),
      ],
      [re(`${prefix}(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)`), (m) => nextDayOfMonth(today, Number(m[1]))],
    ]
    for (const [pattern, toDate, accept] of rules) {
      const hit = takeValue(pattern, toDate, accept)
      if (hit) {
        dueDate = hit.value
        found.date = hit.match[0].trim()
        break
      }
    }
  }

  if (!dueTime && timeHint) dueTime = timeHint
  if (!dueDate && repeatDate) dueDate = repeatDate
  if (!dueDate && (dueTime || repeatRule)) {
    // A time alone means the next time it comes round; a repeat alone starts today.
    dueDate = dueTime && dueTime <= nowTime ? addDays(today, 1) : today
    if (repeatRule === 'weekdays') {
      while ([0, 6].includes(weekdayOf(dueDate))) dueDate = addDays(dueDate, 1)
    }
  }

  const title = text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim()
    .replace(/^[,;:\-–]+\s*|\s*[,;:\-–]+$/g, '')
    .trim()

  return { title, dueDate, dueTime, repeatRule, priority, categoryName, found }
}

/** Compare category names loosely: "#side-projects" matches "Side projects". */
export function categoryKey(name: string): string {
  return name.toLowerCase().replace(/[\s_-]+/g, '')
}
