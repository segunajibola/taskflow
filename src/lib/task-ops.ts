// Every change to tasks, checklists and categories is described as a plain
// "operation". The same operation is (1) applied to the on-screen list
// straight away and (2) sent to the server, either now or, when offline,
// later from the outbox (src/lib/outbox.ts).
//
// applyOp is pure and idempotent: applying an operation that the server
// list already contains changes nothing. That lets the app re-apply any
// still-unsynced operations on top of fresh server data.
// Relative imports so it can be unit-tested with plain Node.
import type { Database } from '../types/database.ts'
import type { Category, Reminder, Subtask, TaskStatus, TaskWithReminders } from '../types/task.ts'

type TaskUpdate = Database['public']['Tables']['tasks']['Update']

export interface NewTaskFields {
  id: string
  title: string
  description: string | null
  priority: TaskWithReminders['priority']
  category_id: string | null
  due_at: string | null
  repeat_rule: string | null
  /** null = the device's default sound (see src/lib/sounds/catalog.ts) */
  reminder_sound?: string | null
}

export interface NewSubtask {
  id: string
  task_id: string
  title: string
  position: number
}

/** Fields an edit may change (never ids, owner or timestamps). */
export type EditableTaskFields = Pick<
  TaskUpdate,
  'title' | 'description' | 'priority' | 'category_id' | 'due_at' | 'repeat_rule' | 'reminder_sound'
>

export type TaskOp =
  | {
      kind: 'task.create'
      task: NewTaskFields
      reminderTimes: string[]
      subtasks: Omit<NewSubtask, 'task_id'>[]
    }
  | { kind: 'task.update'; id: string; fields: EditableTaskFields; reminderTimes?: string[] }
  | { kind: 'task.status'; id: string; status: TaskStatus }
  | { kind: 'task.delete'; id: string }
  | { kind: 'task.restore'; task: TaskWithReminders }
  | { kind: 'subtask.create'; subtask: NewSubtask }
  | { kind: 'subtask.update'; id: string; task_id: string; patch: { title?: string; is_done?: boolean } }
  | { kind: 'subtask.delete'; id: string; task_id: string }
  | { kind: 'category.create'; category: { id: string; name: string } }

/** An operation with the bookkeeping needed to queue it. */
export type QueuedOp = TaskOp & {
  opId: string
  userId: string
  /** when the user made the change (ISO) */
  at: string
}

const EDITABLE: readonly (keyof EditableTaskFields)[] = [
  'title',
  'description',
  'priority',
  'category_id',
  'due_at',
  'repeat_rule',
  'reminder_sound',
]

function localReminder(taskId: string, userId: string, remindAt: string, at: string): Reminder {
  return {
    id: `local:${taskId}:${remindAt}`,
    task_id: taskId,
    user_id: userId,
    remind_at: remindAt,
    is_active: true,
    sent_at: null,
    attempts: 0,
    created_at: at,
  }
}

function localSubtask(s: NewSubtask, userId: string, at: string): Subtask {
  return { id: s.id, task_id: s.task_id, user_id: userId, title: s.title, position: s.position, is_done: false, created_at: at }
}

export function sortSubtasks(list: Subtask[]): Subtask[] {
  return [...list].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
}

/** Upcoming reminders become exactly `times`; reminders already sent stay as history. */
function withReminders(task: TaskWithReminders, times: string[], userId: string, at: string): Reminder[] {
  const unique = [...new Set(times.map((t) => new Date(t).toISOString()))]
  const sent = task.reminders.filter((r) => r.sent_at)
  const kept = unique.map(
    (t) => task.reminders.find((r) => !r.sent_at && new Date(r.remind_at).toISOString() === t) ?? localReminder(task.id, userId, t, at),
  )
  return [...sent, ...kept]
}

function mapTask(
  list: TaskWithReminders[],
  id: string,
  fn: (t: TaskWithReminders) => TaskWithReminders,
): TaskWithReminders[] {
  let changed = false
  const out = list.map((t) => {
    if (t.id !== id) return t
    changed = true
    return fn(t)
  })
  return changed ? out : list
}

export function applyOp(list: TaskWithReminders[], op: QueuedOp): TaskWithReminders[] {
  switch (op.kind) {
    case 'task.create': {
      if (list.some((t) => t.id === op.task.id)) return list
      const created: TaskWithReminders = {
        ...op.task,
        // Ops queued by an older version of the app have no sound field.
        reminder_sound: op.task.reminder_sound ?? null,
        // Tasks made on this device are never 'sent by' someone else.
        sent_by: null,
        user_id: op.userId,
        status: 'pending',
        completed_at: null,
        next_task_id: null,
        created_at: op.at,
        updated_at: op.at,
        reminders: [],
        subtasks: op.subtasks.map((s) => localSubtask({ ...s, task_id: op.task.id }, op.userId, op.at)),
      }
      created.reminders = withReminders(created, op.reminderTimes, op.userId, op.at)
      return [created, ...list]
    }
    case 'task.update':
      return mapTask(list, op.id, (t) => {
        const next: TaskWithReminders = { ...t }
        for (const k of EDITABLE) {
          if (op.fields[k] !== undefined) (next as Record<string, unknown>)[k] = op.fields[k]
        }
        if (op.reminderTimes) next.reminders = withReminders(t, op.reminderTimes, op.userId, op.at)
        return next
      })
    case 'task.status':
      return mapTask(list, op.id, (t) => {
        if (t.status === op.status) return t
        const completed_at =
          op.status === 'completed' ? (t.completed_at ?? op.at) : op.status === 'pending' ? null : t.completed_at
        return { ...t, status: op.status, completed_at }
      })
    case 'task.delete':
      return list.some((t) => t.id === op.id) ? list.filter((t) => t.id !== op.id) : list
    case 'task.restore':
      return list.some((t) => t.id === op.task.id) ? list : [op.task, ...list]
    case 'subtask.create':
      return mapTask(list, op.subtask.task_id, (t) =>
        t.subtasks.some((s) => s.id === op.subtask.id)
          ? t
          : { ...t, subtasks: sortSubtasks([...t.subtasks, localSubtask(op.subtask, op.userId, op.at)]) },
      )
    case 'subtask.update':
      return mapTask(list, op.task_id, (t) => ({
        ...t,
        subtasks: t.subtasks.map((s) => (s.id === op.id ? { ...s, ...op.patch } : s)),
      }))
    case 'subtask.delete':
      return mapTask(list, op.task_id, (t) =>
        t.subtasks.some((s) => s.id === op.id) ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== op.id) } : t,
      )
    case 'category.create':
      return list
  }
}

export function applyOps(list: TaskWithReminders[], ops: readonly QueuedOp[]): TaskWithReminders[] {
  return ops.reduce(applyOp, list)
}

export function applyCategoryOps(list: Category[], ops: readonly QueuedOp[]): Category[] {
  let out = list
  for (const op of ops) {
    if (op.kind !== 'category.create' || out.some((c) => c.id === op.category.id)) continue
    out = [...out, { id: op.category.id, name: op.category.name, user_id: op.userId, created_at: op.at }]
  }
  return out === list ? list : [...out].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

/** Normalise rows loaded from the server or an older offline copy. */
export function normaliseTask(t: Omit<TaskWithReminders, 'subtasks'> & { subtasks?: Subtask[] | null }): TaskWithReminders {
  return {
    ...t,
    // Offline copies saved before reminder sounds existed have no such field.
    reminder_sound: t.reminder_sound ?? null,
    // Offline copies saved before People existed have no sent_by.
    sent_by: t.sent_by ?? null,
    reminders: t.reminders ?? [],
    subtasks: sortSubtasks(t.subtasks ?? []),
  }
}
