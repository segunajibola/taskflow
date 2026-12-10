import type { DisplayStatus, Task } from '@/types/task'

/** A task is overdue when it is still pending and its deadline has passed. */
export function isOverdue(task: Pick<Task, 'status' | 'due_at'>, now: Date = new Date()): boolean {
  if (task.status !== 'pending' || !task.due_at) return false
  return new Date(task.due_at).getTime() < now.getTime()
}

/** The status to show in the UI, including the computed "overdue" state. */
export function getDisplayStatus(
  task: Pick<Task, 'status' | 'due_at'>,
  now: Date = new Date(),
): DisplayStatus {
  if (task.status === 'pending' && isOverdue(task, now)) return 'overdue'
  return task.status
}
