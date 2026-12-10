// Grouping, searching, filtering, sorting and statistics for tasks.
// Pure functions (relative imports only) so they can be unit-tested.
import type { Task, TaskPriority } from '../types/task.ts'
import { addDays, dayKey, dayRange, startOfMonth, startOfWeek } from './dates.ts'

type TaskLike = Pick<
  Task,
  'id' | 'title' | 'description' | 'status' | 'priority' | 'due_at' | 'completed_at' | 'created_at' | 'category_id'
>

const PRIORITY_WEIGHT: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : Number.POSITIVE_INFINITY)

/** Default order: earliest deadline first, then priority, then newest. */
export function compareByDue(a: TaskLike, b: TaskLike): number {
  return (
    time(a.due_at) - time(b.due_at) ||
    PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] ||
    b.created_at.localeCompare(a.created_at)
  )
}

// ------------------------------------------------------------ dashboard groups
export interface DashboardGroups<T> {
  overdue: T[]
  today: T[]
  upcoming: T[] // next 7 days after today
  later: T[] // further out
  noDate: T[]
  completedToday: T[]
}

export function groupForDashboard<T extends TaskLike>(tasks: T[], now: Date, tz: string): DashboardGroups<T> {
  const today = dayKey(now, tz)
  const weekEnd = addDays(today, 7)
  const nowMs = now.getTime()
  const g: DashboardGroups<T> = { overdue: [], today: [], upcoming: [], later: [], noDate: [], completedToday: [] }

  for (const t of tasks) {
    if (t.status === 'completed') {
      if (t.completed_at && dayKey(new Date(t.completed_at), tz) === today) g.completedToday.push(t)
      continue
    }
    if (t.status !== 'pending') continue
    if (!t.due_at) {
      g.noDate.push(t)
      continue
    }
    const due = new Date(t.due_at)
    const key = dayKey(due, tz)
    if (due.getTime() < nowMs) g.overdue.push(t)
    else if (key === today) g.today.push(t)
    else if (key <= weekEnd) g.upcoming.push(t)
    else g.later.push(t)
  }

  g.overdue.sort(compareByDue)
  g.today.sort(compareByDue)
  g.upcoming.sort(compareByDue)
  g.later.sort(compareByDue)
  g.noDate.sort(
    (a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] || b.created_at.localeCompare(a.created_at),
  )
  g.completedToday.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  return g
}

// ------------------------------------------------------------ search / filter / sort
export type StatusFilter = 'active' | 'today' | 'overdue' | 'upcoming' | 'no_date' | 'completed' | 'archived' | 'all'
export type SortKey = 'due' | 'priority' | 'created' | 'title'

export interface TaskQuery {
  search: string
  status: StatusFilter
  categoryId: string | 'all' | 'none'
  priority: TaskPriority | 'all'
  sort: SortKey
}

export const DEFAULT_QUERY: TaskQuery = {
  search: '',
  status: 'active',
  categoryId: 'all',
  priority: 'all',
  sort: 'due',
}

function matchesStatus(t: TaskLike, status: StatusFilter, now: Date, tz: string): boolean {
  const today = dayKey(now, tz)
  const overdue = t.status === 'pending' && !!t.due_at && new Date(t.due_at).getTime() < now.getTime()
  switch (status) {
    case 'all':
      return t.status !== 'archived'
    case 'active':
      return t.status === 'pending'
    case 'completed':
      return t.status === 'completed'
    case 'archived':
      return t.status === 'archived'
    case 'overdue':
      return overdue
    case 'no_date':
      return t.status === 'pending' && !t.due_at
    case 'today':
      return t.status === 'pending' && !!t.due_at && !overdue && dayKey(new Date(t.due_at), tz) === today
    case 'upcoming':
      return t.status === 'pending' && !!t.due_at && dayKey(new Date(t.due_at), tz) > today
  }
}

export function queryTasks<T extends TaskLike>(tasks: T[], q: TaskQuery, now: Date, tz: string): T[] {
  const needle = q.search.trim().toLowerCase()
  const out = tasks.filter((t) => {
    if (!matchesStatus(t, q.status, now, tz)) return false
    if (q.priority !== 'all' && t.priority !== q.priority) return false
    if (q.categoryId === 'none' && t.category_id !== null) return false
    if (q.categoryId !== 'all' && q.categoryId !== 'none' && t.category_id !== q.categoryId) return false
    if (needle) {
      const hay = `${t.title} ${t.description ?? ''}`.toLowerCase()
      if (!hay.includes(needle)) return false
    }
    return true
  })

  const sorters: Record<SortKey, (a: T, b: T) => number> = {
    due: compareByDue,
    priority: (a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] || compareByDue(a, b),
    created: (a, b) => b.created_at.localeCompare(a.created_at),
    title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
  }
  // Completed lists read best newest-first.
  if (q.status === 'completed' && q.sort === 'due') {
    return out.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  }
  return out.sort(sorters[q.sort])
}

/** Tasks bucketed by the day (in tz) they're due. Archived tasks excluded. */
export function tasksByDueDay<T extends TaskLike>(tasks: T[], tz: string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const t of tasks) {
    if (!t.due_at || t.status === 'archived') continue
    const key = dayKey(new Date(t.due_at), tz)
    const list = map.get(key)
    if (list) list.push(t)
    else map.set(key, [t])
  }
  for (const list of map.values()) list.sort(compareByDue)
  return map
}

// ------------------------------------------------------------ statistics
export interface PeriodStats {
  /** tasks completed during the period */
  completed: number
  /** tasks due in the period (any status except archived) */
  due: number
  /** of those due, how many are done */
  dueCompleted: number
  /** dueCompleted / due, 0-100, or null when nothing was due */
  completionRate: number | null
  /** due in the period, still pending, deadline passed */
  overdue: number
}

export function statsForRange(tasks: TaskLike[], from: string, to: string, now: Date, tz: string): PeriodStats {
  let completed = 0
  let due = 0
  let dueCompleted = 0
  let overdue = 0
  for (const t of tasks) {
    if (t.status === 'archived') continue
    if (t.status === 'completed' && t.completed_at) {
      const k = dayKey(new Date(t.completed_at), tz)
      if (k >= from && k <= to) completed++
    }
    if (t.due_at) {
      const k = dayKey(new Date(t.due_at), tz)
      if (k >= from && k <= to) {
        due++
        if (t.status === 'completed') dueCompleted++
        else if (new Date(t.due_at).getTime() < now.getTime()) overdue++
      }
    }
  }
  return {
    completed,
    due,
    dueCompleted,
    completionRate: due === 0 ? null : Math.round((dueCompleted / due) * 100),
    overdue,
  }
}

export type Period = 'day' | 'week' | 'month'

/** First and last day key of the period containing `key`. */
export function periodBounds(period: Period, key: string): { from: string; to: string } {
  if (period === 'day') return { from: key, to: key }
  if (period === 'week') {
    const from = startOfWeek(key)
    return { from, to: addDays(from, 6) }
  }
  const from = startOfMonth(key)
  const next = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 1))
  const last = new Date(next.getTime() - 86_400_000)
  const to = `${last.getUTCFullYear()}-${String(last.getUTCMonth() + 1).padStart(2, '0')}-${String(last.getUTCDate()).padStart(2, '0')}`
  return { from, to }
}

/** Completions per day over an inclusive range (for charts). */
export function completionsPerDay(tasks: TaskLike[], from: string, to: string, tz: string): { key: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const t of tasks) {
    if (t.status !== 'completed' || !t.completed_at) continue
    const k = dayKey(new Date(t.completed_at), tz)
    if (k >= from && k <= to) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return dayRange(from, to).map((key) => ({ key, count: counts.get(key) ?? 0 }))
}

/** Consecutive days, ending today (or yesterday), with at least one completion. */
export function completionStreak(tasks: TaskLike[], now: Date, tz: string): number {
  const days = new Set<string>()
  for (const t of tasks) {
    if (t.status === 'completed' && t.completed_at) days.add(dayKey(new Date(t.completed_at), tz))
  }
  let key = dayKey(now, tz)
  if (!days.has(key)) key = addDays(key, -1) // today not done yet doesn't break it
  let streak = 0
  while (days.has(key) && streak < 10_000) {
    streak++
    key = addDays(key, -1)
  }
  return streak
}
