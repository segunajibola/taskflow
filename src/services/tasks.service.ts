import { getSupabase } from '@/lib/supabase'
import type { Database } from '@/types/database'
import type { TaskWithReminders, TaskStatus } from '@/types/task'

type TaskInsert = Database['public']['Tables']['tasks']['Insert']
type TaskUpdate = Database['public']['Tables']['tasks']['Update']

export type TaskFields = Pick<
  TaskInsert,
  'title' | 'description' | 'priority' | 'category_id' | 'due_at' | 'repeat_rule'
>

/** Personal-scale cap; the app loads all of a user's tasks and derives views locally. */
const MAX_TASKS = 5000

export const tasksService = {
  /** All of the signed-in user's tasks with their reminders (RLS limits rows to theirs). */
  async listAll(): Promise<TaskWithReminders[]> {
    const { data, error } = await getSupabase()
      .from('tasks')
      .select('*, reminders(*)')
      .order('created_at', { ascending: false })
      .limit(MAX_TASKS)
    if (error) throw error
    return data
  },

  /** user_id is filled in by the database from the session. */
  async create(fields: TaskFields, reminderTimes: string[]): Promise<TaskWithReminders> {
    const supabase = getSupabase()
    const { data, error } = await supabase.from('tasks').insert(fields).select('*').single()
    if (error) throw error
    const reminders = await this.replaceReminders(data.id, reminderTimes)
    return { ...data, reminders }
  },

  /** Re-create a deleted task exactly (used by "Undo"). */
  async restore(task: TaskWithReminders): Promise<void> {
    const { reminders, ...row } = task
    const { error } = await getSupabase().from('tasks').insert(row)
    if (error) throw error
    const future = reminders.filter((r) => r.is_active && !r.sent_at && new Date(r.remind_at) > new Date())
    await this.replaceReminders(task.id, future.map((r) => r.remind_at))
  },

  async update(id: string, fields: TaskUpdate, reminderTimes?: string[]): Promise<void> {
    const { error } = await getSupabase().from('tasks').update(fields).eq('id', id)
    if (error) throw error
    if (reminderTimes) await this.replaceReminders(id, reminderTimes)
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
    // Reminders are removed by the database (ON DELETE CASCADE).
    const { error } = await getSupabase().from('tasks').delete().eq('id', id)
    if (error) throw error
  },

  /**
   * Make the task's upcoming reminders exactly `times`. Reminders that were
   * already sent stay as history.
   */
  async replaceReminders(taskId: string, times: string[]) {
    const supabase = getSupabase()
    const { error: delError } = await supabase
      .from('reminders')
      .delete()
      .eq('task_id', taskId)
      .is('sent_at', null)
    if (delError) throw delError
    const unique = [...new Set(times.map((t) => new Date(t).toISOString()))]
    if (unique.length === 0) return []
    const { data, error } = await supabase
      .from('reminders')
      .upsert(
        unique.map((remind_at) => ({ task_id: taskId, remind_at, is_active: true })),
        { onConflict: 'task_id,remind_at', ignoreDuplicates: true },
      )
      .select('*')
    if (error) throw error
    return data
  },
}
