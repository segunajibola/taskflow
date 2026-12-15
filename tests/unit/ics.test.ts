import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildCalendar,
  escapeText,
  eventTiming,
  foldLine,
  googleCalendarUrl,
  icsFileName,
  outlookCalendarUrl,
  safeTimeZone,
  type IcsTask,
} from '../../supabase/functions/_shared/ics.ts'

const LAGOS = 'Africa/Lagos' // UTC+1, no daylight saving
const NOW = new Date('2026-12-15T10:00:00Z')

const timed: IcsTask = {
  id: '11111111-2222-4333-8444-555555555555',
  title: 'Team meeting',
  description: 'Bring notes; agenda, slides',
  due_at: '2026-12-16T08:00:00Z', // 09:00 in Lagos
  status: 'pending',
  priority: 'high',
  category: 'Work',
  repeat_rule: 'weekly',
  updated_at: '2026-12-15T09:00:00Z',
}
/** Undo line folding, as calendar apps do. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '')

const allDay: IcsTask = { ...timed, id: '66666666-7777-4888-9999-aaaaaaaaaaaa', title: 'Pay rent', due_at: '2026-12-31T22:59:00Z', repeat_rule: null }

describe('calendar events (.ics)', () => {
  it('turns a timed task into a 30-minute event at the due time', () => {
    const t = eventTiming(timed.due_at, LAGOS)
    assert.equal(t.allDay, false)
    if (!t.allDay) {
      assert.equal(t.start.toISOString(), '2026-12-16T08:00:00.000Z')
      assert.equal(t.end.toISOString(), '2026-12-16T08:30:00.000Z')
    }
  })

  it('turns a no-time task (23:59 local) into an all-day event on the right day', () => {
    // 22:59 UTC = 23:59 in Lagos on 31 Dec; the next day crosses into the new year.
    assert.deepEqual(eventTiming(allDay.due_at, LAGOS), { allDay: true, start: '20261231', end: '20270101' })
    // The same instant in UTC is 22:59, a normal timed task.
    assert.equal(eventTiming(allDay.due_at, 'UTC').allDay, false)
  })

  it('builds a valid calendar with CRLF lines, stable UIDs and no alarms', () => {
    const ics = unfold(buildCalendar([timed, allDay], { tz: LAGOS, name: 'Taskflow', refreshMinutes: 60, now: NOW }))
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'))
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'))
    assert.equal(ics.split('\n').every((l) => l === '' || l.endsWith('\r')), true)
    assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 2)
    assert.ok(ics.includes(`UID:task-${timed.id}@taskflow`))
    assert.ok(ics.includes('DTSTART:20261216T080000Z'))
    assert.ok(ics.includes('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101'))
    assert.ok(ics.includes('SUMMARY:Team meeting'))
    assert.ok(ics.includes('DESCRIPTION:Bring notes\\; agenda\\, slides\\n\\nPriority: High\\nCategory: Work\\nRepeats: Every week'))
    assert.ok(ics.includes('X-WR-CALNAME:Taskflow'))
    assert.ok(ics.includes('REFRESH-INTERVAL;VALUE=DURATION:PT60M'))
    assert.ok(!ics.includes('VALARM'))
  })

  it('marks completed tasks and skips tasks without a date', () => {
    const ics = buildCalendar(
      [{ ...timed, status: 'completed' }, { ...timed, id: 'x', due_at: '' }],
      { tz: LAGOS, now: NOW },
    )
    assert.ok(ics.includes('SUMMARY:✓ Team meeting'))
    assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1)
  })

  it('escapes text and folds long lines without splitting characters', () => {
    assert.equal(escapeText('a\\b;c,d\r\ne'), 'a\\\\b\\;c\\,d\\ne')
    const long = 'SUMMARY:' + 'é'.repeat(100)
    const folded = foldLine(long)
    const enc = new TextEncoder()
    for (const line of folded.split('\r\n')) assert.ok(enc.encode(line).length <= 75)
    assert.equal(folded.replace(/\r\n /g, ''), long)
    assert.equal(foldLine('SHORT:x'), 'SHORT:x')
    // An escape such as \\n is never split across lines.
    for (let n = 60; n < 80; n++) {
      for (const line of foldLine('DESCRIPTION:' + 'a'.repeat(n) + '\\n'.repeat(10)).split('\r\n')) {
        assert.ok(!/(^|[^\\])(\\\\)*\\$/.test(line), line)
      }
    }
  })

  it('falls back to UTC for an unknown time zone', () => {
    assert.equal(safeTimeZone('Not/AZone'), 'UTC')
    assert.equal(safeTimeZone(null), 'UTC')
    assert.equal(safeTimeZone(LAGOS), LAGOS)
  })

  it('makes Google and Outlook "add event" links', () => {
    const g = new URL(googleCalendarUrl(timed, LAGOS))
    assert.equal(g.hostname, 'calendar.google.com')
    assert.equal(g.searchParams.get('action'), 'TEMPLATE')
    assert.equal(g.searchParams.get('text'), 'Team meeting')
    assert.equal(g.searchParams.get('dates'), '20261216T080000Z/20261216T083000Z')
    assert.equal(new URL(googleCalendarUrl(allDay, LAGOS)).searchParams.get('dates'), '20261231/20270101')

    const o = new URL(outlookCalendarUrl(allDay, LAGOS))
    assert.equal(o.hostname, 'outlook.live.com')
    assert.equal(o.searchParams.get('startdt'), '2026-12-31')
    assert.equal(o.searchParams.get('allday'), 'true')
    assert.equal(new URL(outlookCalendarUrl(timed, LAGOS)).searchParams.get('startdt'), '2026-12-16T08:00:00.000Z')
  })

  it('makes safe file names', () => {
    assert.equal(icsFileName('Call mum / dad: 5pm!'), 'Call-mum-dad-5pm.ics')
    assert.equal(icsFileName('🎉'), 'task.ics')
  })
})
