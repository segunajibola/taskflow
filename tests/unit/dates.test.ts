import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  addDays,
  addMonths,
  dayKey,
  daysInMonth,
  diffDays,
  formatDue,
  isAllDay,
  relativeDayLabel,
  startOfWeek,
  timeKey,
  weekdayOf,
  zonedToUtc,
} from '../../src/utils/dates.ts'

describe('day keys in a time zone', () => {
  const instant = new Date('2026-12-10T23:30:00Z')
  it('is the next day in Lagos (UTC+1) but the same day in New York', () => {
    assert.equal(dayKey(instant, 'Africa/Lagos'), '2026-12-11')
    assert.equal(dayKey(instant, 'America/New_York'), '2026-12-10')
    assert.equal(timeKey(instant, 'Africa/Lagos'), '00:30')
  })
})

describe('zonedToUtc', () => {
  it('converts Lagos wall-clock time', () => {
    assert.equal(zonedToUtc('2026-12-10', '09:00', 'Africa/Lagos').toISOString(), '2026-12-10T08:00:00.000Z')
  })
  it('handles daylight saving (New York summer vs winter)', () => {
    assert.equal(zonedToUtc('2026-07-01', '09:00', 'America/New_York').toISOString(), '2026-07-01T13:00:00.000Z')
    assert.equal(zonedToUtc('2026-01-15', '09:00', 'America/New_York').toISOString(), '2026-01-15T14:00:00.000Z')
  })
  it('handles the day the clocks change', () => {
    // US clocks go forward at 2am on 8 Mar 2026; 12:00 is EDT (UTC-4).
    assert.equal(zonedToUtc('2026-03-08', '12:00', 'America/New_York').toISOString(), '2026-03-08T16:00:00.000Z')
  })
  it('round-trips with dayKey/timeKey', () => {
    for (const tz of ['UTC', 'Africa/Lagos', 'Asia/Kolkata', 'Pacific/Auckland', 'America/Los_Angeles']) {
      const d = zonedToUtc('2026-10-05', '23:59', tz)
      assert.equal(dayKey(d, tz), '2026-10-05', tz)
      assert.equal(timeKey(d, tz), '23:59', tz)
      assert.equal(isAllDay(d, tz), true, tz)
    }
  })
})

describe('calendar maths', () => {
  it('adds days across months and years', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01')
    assert.equal(addDays('2026-03-01', -1), '2026-02-28')
  })
  it('adds months', () => {
    assert.equal(addMonths('2026-12-10', 1), '2027-01-01')
    assert.equal(addMonths('2026-01-31', -1), '2025-12-01')
  })
  it('knows weekdays and Monday week starts', () => {
    assert.equal(weekdayOf('2026-12-10'), 4) // Thursday
    assert.equal(startOfWeek('2026-12-10'), '2026-12-07')
    assert.equal(startOfWeek('2026-12-13'), '2026-12-07') // Sunday belongs to the week before
  })
  it('counts days', () => {
    assert.equal(daysInMonth('2028-02-10'), 29)
    assert.equal(diffDays('2026-12-10', '2026-12-17'), 7)
  })
})

describe('labels', () => {
  it('uses Today / Tomorrow / Yesterday', () => {
    assert.equal(relativeDayLabel('2026-12-10', '2026-12-10'), 'Today')
    assert.equal(relativeDayLabel('2026-12-11', '2026-12-10'), 'Tomorrow')
    assert.equal(relativeDayLabel('2026-12-09', '2026-12-10'), 'Yesterday')
  })
  it('hides the time for all-day tasks', () => {
    const now = new Date('2026-12-10T10:00:00Z')
    const allDay = zonedToUtc('2026-12-10', '23:59', 'Africa/Lagos').toISOString()
    assert.equal(formatDue(allDay, 'Africa/Lagos', now), 'Today')
    const timed = zonedToUtc('2026-12-11', '14:00', 'Africa/Lagos').toISOString()
    assert.match(formatDue(timed, 'Africa/Lagos', now), /^Tomorrow, /)
  })
})
