import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { outbox } from '@/lib/outbox'
import { applyOp, applyOps, type EditableTaskFields, type QueuedOp, type TaskOp } from '@/lib/task-ops'
import { tasksService } from '@/services/tasks.service'
import type { TaskPriority, TaskStatus, TaskWithReminders } from '@/types/task'
import { friendlyMessage } from '@/utils/auth-errors'
import { useAuth } from './useAuth'
import { useToast } from './useToast'

export const taskKeys = {
  list: (userId: string) => ['tasks', userId] as const,
}

/**
 * Every task the user has (with reminders and checklists). Dashboard,
 * calendar, search and progress all derive from this one cached list, so a
 * change anywhere shows up everywhere at once. Changes that haven't reached
 * the server yet are laid on top of the server's copy.
 */
export function useTasks() {
  const { user } = useAuth()
  return useQuery({
    queryKey: taskKeys.list(user?.id ?? 'anonymous'),
    queryFn: async () => applyOps(await tasksService.listAll(), outbox.pending()),
    enabled: !!user,
  })
}

/** How many changes are waiting to be synced. */
export function usePendingChanges(): number {
  return useSyncExternalStore(outbox.subscribe, outbox.size, () => 0)
}

// ------------------------------------------------------------ helpers
function useErrorToast() {
  const { toast } = useToast()
  return (title: string, err: unknown) =>
    toast({ title, description: friendlyMessage(err), variant: 'error', duration: 6000 })
}

/**
 * Shared shape of every task change: show it on screen at once, then send it
 * (or queue it when offline). If the server refuses it, undo it on screen.
 */
function useTaskOp<V>(toOp: (vars: V) => TaskOp, errorTitle: string) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const key = taskKeys.list(user?.id ?? 'anonymous')
  const showError = useErrorToast()

  return useMutation({
    // Offline changes are handled by the outbox, not paused by TanStack Query.
    networkMode: 'always',
    mutationFn: async (vars: V): Promise<{ op: QueuedOp; result: 'synced' | 'queued' }> => {
      const op = outbox.make(toOp(vars))
      await qc.cancelQueries({ queryKey: key })
      const previous = qc.getQueryData<TaskWithReminders[]>(key)
      qc.setQueryData<TaskWithReminders[]>(key, (list) => applyOp(list ?? [], op))
      try {
        return { op, result: await outbox.run(op) }
      } catch (err) {
        qc.setQueryData(key, previous)
        throw err
      }
    },
    onError: (err) => showError(errorTitle, err),
    onSettled: (data) => {
      // Re-sync with the server (also picks up repeating tasks' next occurrence).
      if (data?.result !== 'queued') void qc.invalidateQueries({ queryKey: key })
    },
  })
}

// ------------------------------------------------------------ create
export interface CreateTaskInput {
  fields: {
    title: string
    description: string | null
    priority: TaskPriority
    category_id: string | null
    due_at: string | null
    repeat_rule: string | null
    /** null = default sound */
    reminder_sound?: string | null
  }
  reminderTimes: string[]
  /** checklist item titles, in order */
  subtasks?: string[]
}

export function useCreateTask() {
  return useTaskOp(
    ({ fields, reminderTimes, subtasks = [] }: CreateTaskInput): TaskOp => ({
      kind: 'task.create',
      task: { id: crypto.randomUUID(), ...fields },
      reminderTimes,
      subtasks: subtasks.map((title, i) => ({ id: crypto.randomUUID(), title, position: i })),
    }),
    "Couldn't add the task",
  )
}

// ------------------------------------------------------------ update (edit / reschedule)
export interface UpdateTaskInput {
  id: string
  fields: EditableTaskFields
  /** when given, replaces the task's upcoming reminders */
  reminderTimes?: string[]
}

export function useUpdateTask() {
  return useTaskOp(
    ({ id, fields, reminderTimes }: UpdateTaskInput): TaskOp => ({ kind: 'task.update', id, fields, reminderTimes }),
    "Couldn't save your changes",
  )
}

/** Move a task to a new deadline; upcoming reminders move with it. */
export function useRescheduleTask() {
  const update = useUpdateTask()
  return {
    ...update,
    reschedule: (task: TaskWithReminders, dueAt: string | null) => {
      let reminderTimes: string[] | undefined
      if (task.due_at && dueAt) {
        const shift = new Date(dueAt).getTime() - new Date(task.due_at).getTime()
        reminderTimes = task.reminders
          .filter((r) => r.is_active && !r.sent_at)
          .map((r) => new Date(new Date(r.remind_at).getTime() + shift).toISOString())
          .filter((t) => new Date(t).getTime() > Date.now())
      }
      return update.mutateAsync({ id: task.id, fields: { due_at: dueAt }, reminderTimes })
    },
  }
}

// ------------------------------------------------------------ status (complete / reopen / archive)
export function useSetTaskStatus() {
  return useTaskOp(
    ({ id, status }: { id: string; status: TaskStatus }): TaskOp => ({ kind: 'task.status', id, status }),
    "Couldn't update the task",
  )
}

// ------------------------------------------------------------ delete (+ undo)
export function useDeleteTask() {
  const { toast } = useToast()
  const restore = useTaskOp((task: TaskWithReminders): TaskOp => ({ kind: 'task.restore', task }), "Couldn't restore the task")
  const remove = useTaskOp((task: TaskWithReminders): TaskOp => ({ kind: 'task.delete', id: task.id }), "Couldn't delete the task")

  return {
    ...remove,
    mutate: (task: TaskWithReminders, opts?: { onSuccess?: () => void }) =>
      remove.mutate(task, {
        onSuccess: () => {
          opts?.onSuccess?.()
          toast({
            title: 'Task deleted',
            action: { label: 'Undo', onClick: () => restore.mutate(task) },
            duration: 6000,
          })
        },
      }),
  }
}

// ------------------------------------------------------------ checklist
export function useAddSubtask() {
  return useTaskOp(
    ({ taskId, title, position }: { taskId: string; title: string; position: number }): TaskOp => ({
      kind: 'subtask.create',
      subtask: { id: crypto.randomUUID(), task_id: taskId, title, position },
    }),
    "Couldn't add the checklist item",
  )
}

export function useUpdateSubtask() {
  return useTaskOp(
    ({ id, taskId, patch }: { id: string; taskId: string; patch: { title?: string; is_done?: boolean } }): TaskOp => ({
      kind: 'subtask.update',
      id,
      task_id: taskId,
      patch,
    }),
    "Couldn't update the checklist item",
  )
}

export function useDeleteSubtask() {
  return useTaskOp(
    ({ id, taskId }: { id: string; taskId: string }): TaskOp => ({ kind: 'subtask.delete', id, task_id: taskId }),
    "Couldn't remove the checklist item",
  )
}
