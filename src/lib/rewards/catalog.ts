// Badges and levels. Pure (no imports) so it's unit-testable.
// Badge ids must match the CHECK on public.user_badges.badge.

export const BADGES = [
  { id: 'first_task', name: 'First step', description: 'Complete your first task' },
  { id: 'five_in_a_day', name: 'Five in a day', description: 'Complete 5 tasks in one day' },
  { id: 'streak_3', name: 'On a roll', description: 'Complete a task 3 days in a row' },
  { id: 'streak_7', name: 'Week streak', description: 'Complete a task 7 days in a row' },
  { id: 'on_time_10', name: 'Right on time', description: 'Finish 10 tasks before they’re due' },
  { id: 'tasks_10', name: '10 done', description: 'Complete 10 tasks' },
  { id: 'tasks_50', name: '50 done', description: 'Complete 50 tasks' },
  { id: 'tasks_100', name: '100 done', description: 'Complete 100 tasks' },
  { id: 'team_player', name: 'Team player', description: 'Finish 5 tasks someone sent you' },
  { id: 'first_invite', name: 'Good company', description: 'Someone you invited finishes their first task' },
] as const

export type BadgeId = (typeof BADGES)[number]['id']

export function isBadgeId(id: string): id is BadgeId {
  return BADGES.some((b) => b.id === id)
}

export function badgeById(id: string) {
  return BADGES.find((b) => b.id === id) ?? null
}

/** Points rules (the database applies the same numbers). */
export const POINTS = { task: 10, sentTaskBonus: 5, inviteBonus: 50 } as const

export const LEVELS = [
  { min: 0, name: 'Getting started' },
  { min: 100, name: 'Building momentum' },
  { min: 300, name: 'Focused' },
  { min: 700, name: 'Unstoppable' },
  { min: 1500, name: 'Legend' },
] as const

export interface LevelInfo {
  level: number // 1-based
  name: string
  /** points needed for the next level, or null at the top */
  next: number | null
  /** 0..1 progress towards the next level (1 at the top) */
  progress: number
}

export function levelFor(points: number): LevelInfo {
  const p = Math.max(0, Math.floor(points))
  let i = 0
  while (i + 1 < LEVELS.length && p >= LEVELS[i + 1]!.min) i++
  const cur = LEVELS[i]!
  const nxt = LEVELS[i + 1]
  return {
    level: i + 1,
    name: cur.name,
    next: nxt ? nxt.min : null,
    progress: nxt ? (p - cur.min) / (nxt.min - cur.min) : 1,
  }
}

/** Badges in `now` that aren't in `seen` (for "badge earned" messages). */
export function newBadges(now: readonly string[], seen: readonly string[]): BadgeId[] {
  const s = new Set(seen)
  return now.filter((b): b is BadgeId => isBadgeId(b) && !s.has(b))
}
