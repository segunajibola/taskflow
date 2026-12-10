import type { Database, Tables } from './database.ts'

type Enums = Database['public']['Enums']

export type TaskStatus = Enums['task_status']
export type TaskPriority = Enums['task_priority']
export type NotificationStatus = Enums['notification_status']

/** Allowed values (the database enforces the same list with a CHECK). */
export const REPEAT_RULES = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const
export type RepeatRule = (typeof REPEAT_RULES)[number]

export const PRIORITIES: readonly TaskPriority[] = ['urgent', 'high', 'medium', 'low']

export type Task = Tables<'tasks'>
export type Category = Tables<'categories'>
export type Reminder = Tables<'reminders'>
export type Profile = Tables<'profiles'>
export type PushDevice = Tables<'push_subscriptions'>
export type Subtask = Tables<'subtasks'>

/** A task with its reminders and checklist, as loaded by the app. */
export type TaskWithReminders = Task & { reminders: Reminder[]; subtasks: Subtask[] }

/**
 * What the user actually sees. "overdue" is never stored in the database;
 * it's worked out from status + due date + the current time.
 */
export type DisplayStatus = 'pending' | 'overdue' | 'completed' | 'archived'
