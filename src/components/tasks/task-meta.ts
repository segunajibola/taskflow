import type { RepeatRule, TaskPriority } from '@/types/task'

export const PRIORITY_META: Record<TaskPriority, { label: string; text: string; ring: string; bg: string }> = {
  urgent: { label: 'Urgent', text: 'text-priority-urgent', ring: 'border-priority-urgent', bg: 'bg-priority-urgent' },
  high: { label: 'High', text: 'text-priority-high', ring: 'border-priority-high', bg: 'bg-priority-high' },
  medium: { label: 'Medium', text: 'text-priority-medium', ring: 'border-priority-medium', bg: 'bg-priority-medium' },
  low: { label: 'Low', text: 'text-priority-low', ring: 'border-muted-foreground/50', bg: 'bg-priority-low' },
}

export const REPEAT_LABELS: Record<RepeatRule, string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
}
