import { getSupabase } from '@/lib/supabase'
import { normaliseTask, type EditableTaskFields, type NewSubtask, type NewTaskFields } from '@/lib/task-ops'
import type { TaskStatus, TaskWithReminders } from '@/types/task'

/** Personal-scale cap; the app loads all of a user's tasks and derives views locally. */
const MAX_TASKS = 5000

/** The row already exists (an earlier attempt succeeded but its reply was lost). */
export const isDuplicateId = (error: { code?: string; message?: string } | null) =>
  error?.code === '23505' && !!error.message?.includes('_pkey')
const isMissingReference = (error: { code?: string } | null) => error?.code === '23503'

/** Reminders that are still in the future (a change synced late must not fire stale reminders). */
const futureOnly = (times: string[]) => times.filter((t) => new Date(t).getTime() > Date.now())

export const tasksService = {
  /** All of the signed-in user's tasks with reminders and checklists (RLS limits rows to theirs). */
  async listAll(): Promise<TaskWithReminders[]> {
    const { data, error } = await getSupabase()
      .from('tasks')
      .select('*, reminders(*), subtasks(*)')
      .order('created_at', { ascending: false })
      .limit(MAX_TASKS)
    if (error) throw error
    return data.map(normaliseTask)
  },

  /**
   * Create a task with a client-made id. Safe to repeat: if an earlier
   * attempt already created it (the reply was lost), that's treated as done.
   * user_id is filled in by the database from the session.
   */
  async create(task: NewTaskFields, reminderTimes: string[], subtasks: Omit<NewSubtask, 'task_id'>[]): Promise<void> {
    const supabase = getSupabase()
    let { error } = await supabase.from('tasks').insert(task)
    // Its category was deleted (or never synced): keep the task, uncategorised.
    if (isMissingReference(error) && task.category_id) {
      ;({ error } = await supabase.from('tasks').insert({ ...task, category_id: null }))
    }
    if (error && !isDuplicateId(error)) throw error
    await this.replaceReminders(task.id, futureOnly(reminderTimes))
    if (subtasks.length) {
      const { error: subError } = await supabase
        .from('subtasks')
        .upsert(subtasks.map((s) => ({ ...s, task_id: task.id })), { onConflict: 'id', ignoreDuplicates: true })
      if (subError) throw subError
    }
  },

  /** Re-create a deleted task exactly (used by "Undo"). */
  async restore(task: TaskWithReminders): Promise<void> {
    const { reminders, subtasks, ...row } = task
    const supabase = getSupabase()
    const { error } = await supabase.from('tasks').insert(row)
    if (error && !isDuplicateId(error)) throw error
    const future = reminders.filter((r) => r.is_active && !r.sent_at)
    await this.replaceReminders(task.id, futureOnly(future.map((r) => r.remind_at)))
    if (subtasks.length) {
      const { error: subError } = await supabase
        .from('subtasks')
        .upsert(
          subtasks.map(({ id, task_id, title, position, is_done }) => ({ id, task_id, title, position, is_done })),
          { onConflict: 'id', ignoreDuplicates: true },
        )
      if (subError) throw subError
    }
  },

  async update(id: string, fields: EditableTaskFields, reminderTimes?: string[]): Promise<void> {
    const supabase = getSupabase()
    // A snooze changes only the reminders: no row update needed.
    if (Object.values(fields).some((v) => v !== undefined)) {
      let { error } = await supabase.from('tasks').update(fields).eq('id', id)
      if (isMissingReference(error) && fields.category_id) {
        ;({ error } = await supabase.from('tasks').update({ ...fields, category_id: null }).eq('id', id))
      }
      if (error) throw error
    }
    if (reminderTimes) await this.replaceReminders(id, futureOnly(reminderTimes))
  },

  /**
   * complete / reopen / archive / unarchive. The database fills in or clears
   * completed_at, and creates the next occurrence of a repeating task.
   */
  async setStatus(id: string, status: TaskStatus): Promise<void> {
    const { error } = await getSupabase().from('tasks').update({ status }).eq('id', id)
    if (error) throw error
  },

  async remove(id: string): Promise<void> {
    // Reminders and checklist items are removed by the database (ON DELETE CASCADE).
    const { error } = await getSupabase().from('tasks').delete().eq('id', id)
    if (error) throw error
  },

  /**
   * Make the task's upcoming reminders exactly `times`. Reminders that were
   * already sent stay as history.
   */
  async replaceReminders(taskId: string, times: string[]): Promise<void> {
    const supabase = getSupabase()
    const { error: delError } = await supabase
      .from('reminders')
      .delete()
      .eq('task_id', taskId)
      .is('sent_at', null)
    if (delError) throw delError
    const unique = [...new Set(times.map((t) => new Date(t).toISOString()))]
    if (unique.length === 0) return
    const { error } = await supabase
      .from('reminders')
      .upsert(
        unique.map((remind_at) => ({ task_id: taskId, remind_at, is_active: true })),
        { onConflict: 'task_id,remind_at', ignoreDuplicates: true },
      )
    if (error) throw error
  },
}

export const subtasksService = {
  async create(s: NewSubtask): Promise<void> {
    const { error } = await getSupabase().from('subtasks').insert(s)
    if (error && !isDuplicateId(error)) throw error
  },

  async update(id: string, patch: { title?: string; is_done?: boolean }): Promise<void> {
    const { error } = await getSupabase().from('subtasks').update(patch).eq('id', id)
    if (error) throw error
  },

  async remove(id: string): Promise<void> {
    const { error } = await getSupabase().from('subtasks').delete().eq('id', id)
    if (error) throw error
  },
}
