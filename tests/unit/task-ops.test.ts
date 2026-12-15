import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { applyCategoryOps, applyOp, applyOps, normaliseTask, type QueuedOp, type TaskOp } from '../../src/lib/task-ops.ts'
import type { TaskWithReminders } from '../../src/types/task.ts'

const U = 'user-1'
let n = 0
const q = (op: TaskOp, at = '2026-12-10T10:00:00.000Z'): QueuedOp => ({ ...op, opId: `op${++n}`, userId: U, at })

const base: TaskWithReminders = {
  id: 't1',
  user_id: U,
  title: 'Existing',
  description: null,
  priority: 'medium',
  status: 'pending',
  category_id: null,
  due_at: '2026-12-11T09:00:00.000Z',
  completed_at: null,
  repeat_rule: null,
  reminder_sound: null,
  sent_by: null,
  next_task_id: null,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
  reminders: [
    { id: 'r-sent', task_id: 't1', user_id: U, remind_at: '2026-12-09T09:00:00.000Z', is_active: true, sent_at: '2026-12-09T09:00:05.000Z', attempts: 0, created_at: '2026-12-01T00:00:00.000Z' },
    { id: 'r-up', task_id: 't1', user_id: U, remind_at: '2026-12-11T08:00:00.000Z', is_active: true, sent_at: null, attempts: 0, created_at: '2026-12-01T00:00:00.000Z' },
  ],
  subtasks: [],
}

describe('applyOp', () => {
  it('creates a task with reminders and checklist, once', () => {
    const op = q({
      kind: 'task.create',
      task: { id: 't2', title: 'New', description: null, priority: 'high', category_id: null, due_at: null, repeat_rule: null },
      reminderTimes: ['2026-12-12T09:00:00Z'],
      subtasks: [{ id: 's1', title: 'Step', position: 0 }],
    })
    const once = applyOp([base], op)
    assert.equal(once.length, 2)
    assert.equal(once[0]!.id, 't2')
    assert.equal(once[0]!.status, 'pending')
    assert.equal(once[0]!.reminders.length, 1)
    assert.equal(once[0]!.reminders[0]!.remind_at, '2026-12-12T09:00:00.000Z')
    assert.equal(once[0]!.subtasks[0]!.task_id, 't2')
    // Idempotent: re-applying on top of data that already has it changes nothing.
    assert.equal(applyOp(once, op), once)
  })

  it('updates fields and replaces only upcoming reminders', () => {
    const op = q({ kind: 'task.update', id: 't1', fields: { title: 'Renamed' }, reminderTimes: ['2026-12-11T08:30:00Z'] })
    const [t] = applyOp([base], op)
    assert.equal(t!.title, 'Renamed')
    assert.deepEqual(t!.reminders.map((r) => r.id), ['r-sent', 'local:t1:2026-12-11T08:30:00.000Z'])
  })

  it('keeps existing reminder rows when the time is unchanged', () => {
    const op = q({ kind: 'task.update', id: 't1', fields: {}, reminderTimes: ['2026-12-11T08:00:00Z'] })
    assert.deepEqual(applyOp([base], op)[0]!.reminders.map((r) => r.id), ['r-sent', 'r-up'])
  })

  it('completes and reopens', () => {
    const done = applyOp([base], q({ kind: 'task.status', id: 't1', status: 'completed' }, '2026-12-10T11:00:00.000Z'))
    assert.equal(done[0]!.status, 'completed')
    assert.equal(done[0]!.completed_at, '2026-12-10T11:00:00.000Z')
    const reopened = applyOp(done, q({ kind: 'task.status', id: 't1', status: 'pending' }))
    assert.equal(reopened[0]!.completed_at, null)
  })

  it('deletes and restores', () => {
    const gone = applyOp([base], q({ kind: 'task.delete', id: 't1' }))
    assert.equal(gone.length, 0)
    const back = applyOp(gone, q({ kind: 'task.restore', task: base }))
    assert.deepEqual(back, [base])
  })

  it('manages checklist items', () => {
    let list = applyOp([base], q({ kind: 'subtask.create', subtask: { id: 's2', task_id: 't1', title: 'B', position: 1 } }))
    list = applyOp(list, q({ kind: 'subtask.create', subtask: { id: 's1', task_id: 't1', title: 'A', position: 0 } }))
    assert.deepEqual(list[0]!.subtasks.map((s) => s.title), ['A', 'B'])
    list = applyOp(list, q({ kind: 'subtask.update', id: 's1', task_id: 't1', patch: { is_done: true } }))
    assert.equal(list[0]!.subtasks[0]!.is_done, true)
    list = applyOp(list, q({ kind: 'subtask.delete', id: 's2', task_id: 't1' }))
    assert.deepEqual(list[0]!.subtasks.map((s) => s.id), ['s1'])
  })

  it('ignores changes to tasks that no longer exist', () => {
    const list = [base]
    assert.equal(applyOp(list, q({ kind: 'task.status', id: 'missing', status: 'completed' })), list)
    assert.equal(applyOp(list, q({ kind: 'subtask.delete', id: 'x', task_id: 'missing' })), list)
  })

  it('replays a queue in order', () => {
    const ops = [
      q({ kind: 'task.update', id: 't1', fields: { title: 'One' } }),
      q({ kind: 'task.update', id: 't1', fields: { title: 'Two' } }),
    ]
    assert.equal(applyOps([base], ops)[0]!.title, 'Two')
  })
})

describe('applyCategoryOps', () => {
  it('adds unsynced categories, sorted, once', () => {
    const ops = [q({ kind: 'category.create', category: { id: 'c2', name: 'alpha' } })]
    const existing = [{ id: 'c1', name: 'Work', user_id: U, created_at: 'x' }]
    const out = applyCategoryOps(existing, ops)
    assert.deepEqual(out.map((c) => c.name), ['alpha', 'Work'])
    assert.equal(applyCategoryOps(out, ops), out)
  })
})

describe('normaliseTask', () => {
  it('fills in a missing checklist and sorts it', () => {
    const { subtasks, ...rest } = base
    assert.deepEqual(normaliseTask(rest).subtasks, [])
    const sorted = normaliseTask({
      ...rest,
      subtasks: [
        { id: 'b', task_id: 't1', user_id: U, title: 'B', position: 2, is_done: false, created_at: 'x' },
        { id: 'a', task_id: 't1', user_id: U, title: 'A', position: 1, is_done: false, created_at: 'x' },
      ],
    })
    assert.deepEqual(sorted.subtasks.map((s) => s.id), ['a', 'b'])
    void subtasks
  })
})
