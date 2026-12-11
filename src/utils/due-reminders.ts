// Which reminders should ring in the app right now. Pure.
// Relative imports so it can be unit-tested with plain Node.
import type { TaskWithReminders } from '../types/task.ts'

/** A reminder that fired at most this long ago still rings when the app is opened. */
export const ALARM_GRACE_MS = 2 * 60_000

export interface DueReminder {
  /** stable id of this ring: task + reminder time */
  key: string
  taskId: string
  remindAt: string
}

export function reminderKey(taskId: string, remindAt: string): string {
  return `${taskId}|${new Date(remindAt).toISOString()}`
}

function activeReminders(tasks: readonly TaskWithReminders[]) {
  const out: { taskId: string; remindAt: string; time: number }[] = []
  for (const task of tasks) {
    if (task.status !== 'pending') continue
    for (const r of task.reminders) {
      if (!r.is_active) continue
      const time = new Date(r.remind_at).getTime()
      if (Number.isFinite(time)) out.push({ taskId: task.id, remindAt: r.remind_at, time })
    }
  }
  return out
}

/**
 * Reminders whose time has come (within the grace period) and that haven't
 * rung on this device yet, oldest first. Whether the server already sent the
 * push doesn't matter: the push and the in-app sound are separate.
 */
export function dueReminders(
  tasks: readonly TaskWithReminders[],
  now: number,
  played: ReadonlySet<string>,
  graceMs = ALARM_GRACE_MS,
): DueReminder[] {
  const seen = new Set<string>()
  return activeReminders(tasks)
    .filter((r) => r.time <= now && r.time > now - graceMs)
    .sort((a, b) => a.time - b.time)
    .map((r) => ({ key: reminderKey(r.taskId, r.remindAt), taskId: r.taskId, remindAt: r.remindAt }))
    .filter((r) => !played.has(r.key) && !seen.has(r.key) && seen.add(r.key))
}

/** Milliseconds until the next reminder of a pending task, or null if there is none. */
export function msUntilNextReminder(tasks: readonly TaskWithReminders[], now: number): number | null {
  let next: number | null = null
  for (const r of activeReminders(tasks)) {
    if (r.time > now && (next === null || r.time < next)) next = r.time
  }
  return next === null ? null : next - now
}

/**
 * Reminder times after a snooze: the task's other upcoming reminders, plus
 * one `minutes` from now.
 */
export function snoozedReminderTimes(task: TaskWithReminders, now: number, minutes: number): string[] {
  const upcoming = task.reminders
    .filter((r) => r.is_active && !r.sent_at && new Date(r.remind_at).getTime() > now)
    .map((r) => new Date(r.remind_at).toISOString())
  const snooze = new Date(Math.ceil((now + minutes * 60_000) / 1000) * 1000).toISOString()
  return [...new Set([...upcoming, snooze])].sort()
}
