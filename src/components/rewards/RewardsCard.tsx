import { Award, Lock, Sparkles, Star } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useBadges, usePoints, usePointsHistory } from '@/hooks/useRewards'
import { BADGES, levelFor, POINTS } from '@/lib/rewards/catalog'
import { cn } from '@/lib/utils'
import { friendlyMessage } from '@/utils/auth-errors'

const REASON_TEXT = {
  task_completed: 'Completed',
  sent_task_completed: 'Bonus: task from someone',
  invite_bonus: 'Invite bonus',
} as const

/** Progress → points, level, badges and recent points. */
export function RewardsCard() {
  const points = usePoints()
  const badges = useBadges()
  const [showHistory, setShowHistory] = useState(false)
  const history = usePointsHistory(10)

  if (points.isPending || badges.isPending) {
    return <Skeleton className="h-48 rounded-xl" aria-label="Loading points" />
  }
  if (points.isError || badges.isError) {
    return (
      <p className="text-destructive rounded-xl border p-4 text-sm">
        Couldn’t load your points: {friendlyMessage(points.error ?? badges.error)}
      </p>
    )
  }

  const total = points.data.total
  const lvl = levelFor(total)
  const earned = new Map(badges.data.map((b) => [b.badge, b.earned_at]))

  return (
    <section className="bg-card flex flex-col gap-5 rounded-xl border p-4" aria-labelledby="rewards-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="rewards-title" className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium tracking-wide uppercase">
            <Star className="size-3.5" aria-hidden /> Points
          </h2>
          <p className="mt-1 text-3xl font-bold tabular-nums">{total.toLocaleString()}</p>
          <p className="text-muted-foreground text-xs">
            +{points.data.today} today · +{points.data.this_week} this week
          </p>
        </div>
        <div className="text-right">
          <p className="text-muted-foreground text-xs">Level {lvl.level}</p>
          <p className="font-semibold">{lvl.name}</p>
        </div>
      </div>

      <div>
        <div
          className="bg-muted h-2 overflow-hidden rounded-full"
          role="progressbar"
          aria-label="Progress to the next level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(lvl.progress * 100)}
        >
          <div className="bg-primary h-full rounded-full transition-all" style={{ width: `${Math.round(lvl.progress * 100)}%` }} />
        </div>
        <p className="text-muted-foreground mt-1.5 text-xs">
          {lvl.next === null ? 'Top level reached.' : `${lvl.next - total} points to the next level`}
        </p>
      </div>

      <div>
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
          <Award className="size-4" aria-hidden /> Badges{' '}
          <span className="text-muted-foreground font-normal">
            {earned.size} of {BADGES.length}
          </span>
        </h3>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BADGES.map((b) => {
            const got = earned.has(b.id)
            return (
              <li
                key={b.id}
                className={cn('flex items-start gap-2 rounded-lg border p-2.5', got ? 'bg-background' : 'border-dashed opacity-60')}
              >
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-full',
                    got ? 'bg-amber-400/20 text-amber-600 dark:text-amber-300' : 'bg-muted text-muted-foreground',
                  )}
                  aria-hidden
                >
                  {got ? <Award className="size-4" /> : <Lock className="size-3.5" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold">{b.name}</span>
                  <span className="text-muted-foreground block text-[11px] leading-snug">{b.description}</span>
                  <span className="sr-only">{got ? 'Earned' : 'Not earned yet'}</span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="text-muted-foreground flex flex-col gap-1 text-xs">
        <p className="flex items-center gap-1.5">
          <Sparkles className="size-3.5" aria-hidden />
          {POINTS.task} points per task you complete, +{POINTS.sentTaskBonus} if someone sent it to you, and{' '}
          {POINTS.inviteBonus} when someone you invited finishes their first task.
        </p>
        <p>Up to 20 tasks a day earn points. Tasks ticked off within a minute of being added don’t count.</p>
      </div>

      <div>
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
          {showHistory ? 'Hide recent points' : 'Show recent points'}
        </Button>
        {showHistory &&
          (history.isPending ? (
            <Skeleton className="mt-2 h-16" />
          ) : history.isError ? (
            <p className="text-destructive mt-2 text-xs">{friendlyMessage(history.error)}</p>
          ) : history.data.length === 0 ? (
            <p className="text-muted-foreground mt-2 text-sm">No points yet. Complete a task to earn your first.</p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y text-sm">
              {history.data.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate">{h.label}</span>
                    <span className="text-muted-foreground block text-xs">{REASON_TEXT[h.reason] ?? h.reason}</span>
                  </span>
                  <span className="text-status-completed font-semibold tabular-nums">+{h.points}</span>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </section>
  )
}
