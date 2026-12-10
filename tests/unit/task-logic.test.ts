import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { zonedToUtc } from '../../src/utils/dates.ts'
import { describeOffset, minutesBefore, reminderTime } from '../../src/utils/reminders.ts'
import {
  completionStreak,
  completionsPerDay,
  DEFAULT_QUERY,
  groupForDashboard,
  periodBounds,
  queryTasks,
  statsForRange,
  tasksByDueDay,
} from '../../src/utils/task-logic.ts'

const TZ = 'Africa/Lagos'
const NOW = zonedToUtc('2026-12-10', '12:00', TZ) // Thu 10 Dec, noon in Lagos
const at = (day: string, time = '23:59') => zonedToUtc(day, time, TZ).toISOString()

let n = 0
function task(over: Partial<Parameters<typeof queryTasks>[0][number]> = {}) {
  n++
  return {
    id: `t${n}`,
    title: `Task ${n}`,
    description: null,
    status: 'pending' as const,
    priority: 'medium' as const,
    due_at: null as string | null,
    completed_at: null as string | null,
    created_at: `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`,
    category_id: null as string | null,
    ...over,
  }
}

describe('dashboard grouping', () => {
  const tasks = [
    task({ title: 'late', due_at: at('2026-12-09') }),
    task({ title: 'this morning', due_at: at('2026-12-10', '08:00') }), // earlier today -> overdue
    task({ title: 'today all day', due_at: at('2026-12-10') }),
    task({ title: 'today urgent', due_at: at('2026-12-10'), priority: 'urgent' }),
    task({ title: 'in 3 days', due_at: at('2026-12-13') }),
    task({ title: 'next month', due_at: at('2027-01-20') }),
    task({ title: 'someday' }),
    task({ title: 'done today', status: 'completed', completed_at: at('2026-12-10', '10:00') }),
    task({ title: 'done yesterday', status: 'completed', completed_at: at('2026-12-09', '10:00') }),
    task({ title: 'archived', status: 'archived', due_at: at('2026-12-10') }),
  ]
  const g = groupForDashboard(tasks, NOW, TZ)
  it('puts each task in the right group', () => {
    assert.deepEqual(g.overdue.map((t) => t.title), ['late', 'this morning'])
    assert.deepEqual(g.today.map((t) => t.title), ['today urgent', 'today all day'])
    assert.deepEqual(g.upcoming.map((t) => t.title), ['in 3 days'])
    assert.deepEqual(g.later.map((t) => t.title), ['next month'])
    assert.deepEqual(g.noDate.map((t) => t.title), ['someday'])
    assert.deepEqual(g.completedToday.map((t) => t.title), ['done today'])
  })
})

describe('search, filter, sort', () => {
  const work = 'cat-work'
  const tasks = [
    task({ title: 'Write report', description: 'quarterly numbers', category_id: work, priority: 'high', due_at: at('2026-12-12') }),
    task({ title: 'Buy milk', priority: 'low', due_at: at('2026-12-10') }),
    task({ title: 'Call bank', priority: 'urgent', due_at: at('2026-12-08') }),
    task({ title: 'Old report', status: 'completed', completed_at: at('2026-12-01'), category_id: work }),
    task({ title: 'Hidden', status: 'archived' }),
  ]
  const q = (over: Partial<typeof DEFAULT_QUERY>) =>
    queryTasks(tasks, { ...DEFAULT_QUERY, ...over }, NOW, TZ).map((t) => t.title)

  it('searches title and description, case-insensitively', () => {
    assert.deepEqual(q({ search: 'REPORT' }), ['Write report'])
    assert.deepEqual(q({ search: 'quarterly' }), ['Write report'])
    assert.deepEqual(q({ search: 'report', status: 'all' }).sort(), ['Old report', 'Write report'])
  })
  it('filters by status', () => {
    assert.deepEqual(q({ status: 'overdue' }), ['Call bank'])
    assert.deepEqual(q({ status: 'today' }), ['Buy milk'])
    assert.deepEqual(q({ status: 'upcoming' }), ['Write report'])
    assert.deepEqual(q({ status: 'completed' }), ['Old report'])
    assert.deepEqual(q({ status: 'archived' }), ['Hidden'])
  })
  it('filters by category and priority', () => {
    assert.deepEqual(q({ categoryId: work }), ['Write report'])
    assert.deepEqual(q({ categoryId: 'none' }), ['Call bank', 'Buy milk'])
    assert.deepEqual(q({ priority: 'low' }), ['Buy milk'])
  })
  it('sorts', () => {
    assert.deepEqual(q({ sort: 'due' }), ['Call bank', 'Buy milk', 'Write report'])
    assert.deepEqual(q({ sort: 'priority' }), ['Call bank', 'Write report', 'Buy milk'])
    assert.deepEqual(q({ sort: 'title' }), ['Buy milk', 'Call bank', 'Write report'])
  })
})

describe('calendar buckets', () => {
  it('groups by local due day and skips archived', () => {
    const map = tasksByDueDay(
      [
        task({ due_at: zonedToUtc('2026-12-10', '00:30', TZ).toISOString() }), // 23:30 UTC the day before
        task({ due_at: at('2026-12-10'), status: 'completed', completed_at: at('2026-12-10') }),
        task({ due_at: at('2026-12-10'), status: 'archived' }),
      ],
      TZ,
    )
    assert.equal(map.get('2026-12-10')?.length, 2)
    assert.equal(map.has('2026-12-09'), false)
  })
})

describe('statistics', () => {
  const tasks = [
    task({ due_at: at('2026-12-08'), status: 'completed', completed_at: at('2026-12-08', '09:00') }),
    task({ due_at: at('2026-12-09'), status: 'completed', completed_at: at('2026-12-10', '09:00') }),
    task({ due_at: at('2026-12-09') }), // overdue
    task({ due_at: at('2026-12-11') }), // due later this week
    task({ status: 'completed', completed_at: at('2026-12-09', '09:00') }), // no due date
    task({ due_at: at('2026-12-09'), status: 'archived' }),
  ]
  it('computes a week', () => {
    const { from, to } = periodBounds('week', '2026-12-10')
    assert.deepEqual({ from, to }, { from: '2026-12-07', to: '2026-12-13' })
    const s = statsForRange(tasks, from, to, NOW, TZ)
    assert.deepEqual(s, { completed: 3, due: 4, dueCompleted: 2, completionRate: 50, overdue: 1 })
  })
  it('returns null completion rate when nothing was due', () => {
    assert.equal(statsForRange(tasks, '2026-11-01', '2026-11-30', NOW, TZ).completionRate, null)
  })
  it('knows month bounds', () => {
    assert.deepEqual(periodBounds('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' })
  })
  it('counts completions per day and streaks', () => {
    assert.deepEqual(
      completionsPerDay(tasks, '2026-12-08', '2026-12-10', TZ).map((d) => d.count),
      [1, 1, 1],
    )
    assert.equal(completionStreak(tasks, NOW, TZ), 3)
  })
})

describe('reminders', () => {
  it('computes reminder times and describes offsets', () => {
    const due = '2026-12-10T12:00:00.000Z'
    assert.equal(reminderTime(due, 60).toISOString(), '2026-12-10T11:00:00.000Z')
    assert.equal(minutesBefore(due, '2026-12-09T12:00:00.000Z'), 1440)
    assert.equal(describeOffset(0), 'At time of task')
    assert.equal(describeOffset(90), '90 minutes before')
    assert.equal(describeOffset(120), '2 hours before')
    assert.equal(describeOffset(1440), '1 day before')
  })
})
