import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { taskFormSchema } from '../../src/lib/validation/task-schemas.ts'
import { dayKey, timeKey, zonedToUtc } from '../../src/utils/dates.ts'
import { presetDay, rescheduledDue } from '../../src/utils/reschedule.ts'

const base = {
  title: 'Pay rent',
  description: '',
  priority: 'medium' as const,
  categoryId: '',
  newCategoryName: '',
  dueDate: '' as const,
  dueTime: '' as const,
  repeatRule: '' as const,
  reminders: [],
}

describe('task form', () => {
  it('accepts a minimal task', () => {
    assert.equal(taskFormSchema.safeParse(base).success, true)
  })
  it('requires a title', () => {
    const r = taskFormSchema.safeParse({ ...base, title: '   ' })
    assert.equal(r.error?.issues[0]?.message, 'Give the task a title')
  })
  it('requires a due date for repeating tasks and relative reminders', () => {
    const repeat = taskFormSchema.safeParse({ ...base, repeatRule: 'weekly' })
    assert.equal(repeat.error?.issues[0]?.message, 'Repeating tasks need a due date')
    const rem = taskFormSchema.safeParse({ ...base, reminders: [{ type: 'offset', minutes: 10 }] })
    assert.equal(rem.success, false)
  })
  it('allows absolute reminders without a due date', () => {
    const r = taskFormSchema.safeParse({
      ...base,
      reminders: [{ type: 'absolute', date: '2026-12-11', time: '09:00' }],
    })
    assert.equal(r.success, true)
  })
  it('requires a name for a new category', () => {
    const r = taskFormSchema.safeParse({ ...base, categoryId: '__new' })
    assert.equal(r.error?.issues[0]?.path[0], 'newCategoryName')
  })
  it('rejects a time without a date', () => {
    assert.equal(taskFormSchema.safeParse({ ...base, dueTime: '09:00' }).success, false)
  })
})

describe('quick reschedule', () => {
  const tz = 'Africa/Lagos'
  const thursday = zonedToUtc('2026-12-10', '12:00', tz)
  it('finds the target day', () => {
    assert.equal(presetDay('today', thursday, tz), '2026-12-10')
    assert.equal(presetDay('tomorrow', thursday, tz), '2026-12-11')
    assert.equal(presetDay('next_week', thursday, tz), '2026-12-14')
    assert.equal(presetDay('weekend', thursday, tz), '2026-12-12')
    assert.equal(presetDay('none', thursday, tz), null)
    const monday = zonedToUtc('2026-12-14', '08:00', tz)
    assert.equal(presetDay('next_week', monday, tz), '2026-12-21')
  })
  it('keeps the time of day, or makes it all-day', () => {
    const timed = zonedToUtc('2026-12-08', '15:30', tz).toISOString()
    const moved = rescheduledDue(timed, '2026-12-11', tz)!
    assert.equal(dayKey(new Date(moved), tz), '2026-12-11')
    assert.equal(timeKey(new Date(moved), tz), '15:30')
    assert.equal(timeKey(new Date(rescheduledDue(null, '2026-12-11', tz)!), tz), '23:59')
    assert.equal(rescheduledDue(timed, null, tz), null)
  })
})
