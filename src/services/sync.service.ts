import type { QueuedOp } from '@/lib/task-ops'
import { isNetworkFailure, isSessionError } from '@/utils/auth-errors'
import { categoriesService } from './categories.service'
import { subtasksService, tasksService } from './tasks.service'

/** Sends one queued change to the server. */
export async function executeOp(op: QueuedOp): Promise<void> {
  switch (op.kind) {
    case 'task.create':
      return tasksService.create(op.task, op.reminderTimes, op.subtasks)
    case 'task.update':
      return tasksService.update(op.id, op.fields, op.reminderTimes)
    case 'task.status':
      return tasksService.setStatus(op.id, op.status)
    case 'task.delete':
      return tasksService.remove(op.id)
    case 'task.restore':
      return tasksService.restore(op.task)
    case 'subtask.create':
      return subtasksService.create(op.subtask)
    case 'subtask.update':
      return subtasksService.update(op.id, op.patch)
    case 'subtask.delete':
      return subtasksService.remove(op.id)
    case 'category.create':
      return categoriesService.create(op.category.id, op.category.name)
  }
}

/** Temporary problems: keep the change and try again later. */
export function isRetryableSyncError(error: unknown): boolean {
  if (isNetworkFailure(error) || isSessionError(error)) return true
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' && status >= 500
}
