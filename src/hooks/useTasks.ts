import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { tasksService, type TaskFields } from '@/services/tasks.service'
import type { Database } from '@/types/database'
import type { TaskStatus, TaskWithReminders } from '@/types/task'
import { friendlyMessage } from '@/utils/auth-errors'
import { useAuth } from './useAuth'
import { useToast } from './useToast'

type TaskUpdate = Database['public']['Tables']['tasks']['Update']

export const taskKeys = {
  list: (userId: string) => ['tasks', userId] as const,
}

/**
 * Every task the user has (with reminders). Dashboard, calendar, search and
 * progress all derive from this one cached list, so a change anywhere shows
 * up everywhere at once.
 */
export function useTasks() {
  const { user } = useAuth()
  return useQuery({
    queryKey: taskKeys.list(user?.id ?? 'anonymous'),
    queryFn: tasksService.listAll,
    enabled: !!user,
  })
}

// ------------------------------------------------------------ helpers
function useTaskCache() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const key = taskKeys.list(user?.id ?? 'anonymous')
  return { qc, key }
}

async function snapshot(qc: QueryClient, key: readonly unknown[]) {
  await qc.cancelQueries({ queryKey: key })
  return qc.getQueryData<TaskWithReminders[]>(key)
}

function patchTask(list: TaskWithReminders[] | undefined, id: string, patch: Partial<TaskWithReminders>) {
  return list?.map((t) => (t.id === id ? { ...t, ...patch, updated_at: new Date().toISOString() } : t))
}

function useErrorToast() {
  const { toast } = useToast()
  return (title: string, err: unknown) =>
    toast({ title, description: friendlyMessage(err), variant: 'error', duration: 6000 })
}

// ------------------------------------------------------------ create
export interface CreateTaskInput {
  fields: TaskFields
  reminderTimes: string[]
}

export function useCreateTask() {
  const { qc, key } = useTaskCache()
  const showError = useErrorToast()
  return useMutation({
    mutationFn: ({ fields, reminderTimes }: CreateTaskInput) => tasksService.create(fields, reminderTimes),
    onSuccess: (created) => {
      qc.setQueryData<TaskWithReminders[]>(key, (list) => (list ? [created, ...list] : [created]))
    },
    onError: (err) => showError("Couldn't add the task", err),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

// ------------------------------------------------------------ update (edit / reschedule)
export interface UpdateTaskInput {
  id: string
  fields: TaskUpdate
  /** when given, replaces the task's upcoming reminders */
  reminderTimes?: string[]
}

export function useUpdateTask() {
  const { qc, key } = useTaskCache()
  const showError = useErrorToast()
  return useMutation({
    mutationFn: ({ id, fields, reminderTimes }: UpdateTaskInput) =>
      tasksService.update(id, fields, reminderTimes),
    onMutate: async ({ id, fields }) => {
      const previous = await snapshot(qc, key)
      qc.setQueryData(key, patchTask(previous, id, fields as Partial<TaskWithReminders>))
      return { previous }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous)
      showError("Couldn't save your changes", err)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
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
  const { qc, key } = useTaskCache()
  const showError = useErrorToast()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) => tasksService.setStatus(id, status),
    onMutate: async ({ id, status }) => {
      const previous = await snapshot(qc, key)
      const completed_at =
        status === 'completed' ? new Date().toISOString() : status === 'pending' ? null : undefined
      qc.setQueryData(
        key,
        patchTask(previous, id, completed_at === undefined ? { status } : { status, completed_at }),
      )
      return { previous }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous)
      showError("Couldn't update the task", err)
    },
    // Also picks up the next occurrence the database creates for repeating tasks.
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

// ------------------------------------------------------------ delete (+ undo)
export function useDeleteTask() {
  const { qc, key } = useTaskCache()
  const showError = useErrorToast()
  const { toast } = useToast()

  const restore = useMutation({
    mutationFn: (task: TaskWithReminders) => tasksService.restore(task),
    onError: (err) => showError("Couldn't restore the task", err),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })

  return useMutation({
    mutationFn: (task: TaskWithReminders) => tasksService.remove(task.id),
    onMutate: async (task) => {
      const previous = await snapshot(qc, key)
      qc.setQueryData(key, previous?.filter((t) => t.id !== task.id))
      return { previous }
    },
    onSuccess: (_data, task) => {
      toast({
        title: 'Task deleted',
        action: { label: 'Undo', onClick: () => restore.mutate(task) },
        duration: 6000,
      })
    },
    onError: (err, _task, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous)
      showError("Couldn't delete the task", err)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}
