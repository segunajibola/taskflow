// Quick reschedule presets. Pure (relative imports) for unit tests.
import { ALL_DAY_TIME, addDays, dayKey, timeKey, weekdayOf, zonedToUtc } from './dates.ts'

export type ReschedulePreset = 'today' | 'tomorrow' | 'next_week' | 'weekend' | 'none'

export const RESCHEDULE_LABELS: Record<ReschedulePreset, string> = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  next_week: 'Next week (Mon)',
  weekend: 'This weekend (Sat)',
  none: 'No date',
}

/** Target day for a preset, as a day key in tz (null = remove the date). */
export function presetDay(preset: ReschedulePreset, now: Date, tz: string): string | null {
  const today = dayKey(now, tz)
  const wd = weekdayOf(today) // 0 Sun ... 6 Sat
  switch (preset) {
    case 'today':
      return today
    case 'tomorrow':
      return addDays(today, 1)
    case 'next_week':
      return addDays(today, ((8 - wd) % 7) || 7) // next Monday
    case 'weekend':
      return wd === 6 ? today : addDays(today, (6 - wd + 7) % 7) // this (or next) Saturday
    case 'none':
      return null
  }
}

/**
 * New due time for a task moved to `day`: keeps its time of day (or
 * all-day if it had none). Returns an ISO string, or null for "no date".
 */
export function rescheduledDue(currentDue: string | null, day: string | null, tz: string): string | null {
  if (!day) return null
  const time = currentDue ? timeKey(new Date(currentDue), tz) : ALL_DAY_TIME
  return zonedToUtc(day, time, tz).toISOString()
}
