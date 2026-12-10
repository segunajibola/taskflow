// Reminder presets, expressed relative to the task deadline. Pure.

export interface ReminderPreset {
  id: string
  label: string
  /** minutes before the deadline */
  minutesBefore: number
}

export const REMINDER_PRESETS: readonly ReminderPreset[] = [
  { id: 'at', label: 'At time of task', minutesBefore: 0 },
  { id: '10m', label: '10 minutes before', minutesBefore: 10 },
  { id: '30m', label: '30 minutes before', minutesBefore: 30 },
  { id: '1h', label: '1 hour before', minutesBefore: 60 },
  { id: '1d', label: '1 day before', minutesBefore: 24 * 60 },
]

/** For all-day tasks (due 23:59), "at time of task" makes no sense: use the morning. */
export const ALL_DAY_PRESETS: readonly ReminderPreset[] = [
  // 23:59 minus 14h59 = 09:00 on the day
  { id: 'morning', label: 'On the day, 9:00', minutesBefore: 14 * 60 + 59 },
  { id: 'eve', label: 'Day before, 18:00', minutesBefore: 29 * 60 + 59 },
]

export function reminderTime(dueIso: string, minutesBefore: number): Date {
  return new Date(new Date(dueIso).getTime() - minutesBefore * 60_000)
}

/** Minutes between a reminder and the deadline (rounded), for showing it as a preset. */
export function minutesBefore(dueIso: string, remindIso: string): number {
  return Math.round((new Date(dueIso).getTime() - new Date(remindIso).getTime()) / 60_000)
}

export function describeOffset(minutes: number): string {
  if (minutes === 0) return 'At time of task'
  const abs = Math.abs(minutes)
  const unit =
    abs % 1440 === 0 ? `${abs / 1440} day${abs === 1440 ? '' : 's'}`
    : abs % 60 === 0 ? `${abs / 60} hour${abs === 60 ? '' : 's'}`
    : `${abs} minute${abs === 1 ? '' : 's'}`
  return minutes > 0 ? `${unit} before` : `${unit} after`
}
