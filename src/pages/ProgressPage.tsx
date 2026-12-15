import { AlertTriangle, BarChart3, CheckCircle2, ChevronLeft, ChevronRight, Flame, Target } from 'lucide-react'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'

import { CompletionChart, type ChartBar } from '@/components/dashboard/CompletionChart'
import { PageHeader } from '@/components/layout/PageHeader'
import { RewardsCard } from '@/components/rewards/RewardsCard'
import { TaskList } from '@/components/tasks/TaskList'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { useCategories } from '@/hooks/useCategories'
import { useNow } from '@/hooks/useNow'
import { useTasks } from '@/hooks/useTasks'
import { useTimeZone } from '@/hooks/useTimeZone'
import { cn } from '@/lib/utils'
import type { TaskWithReminders } from '@/types/task'
import { categoryMap } from '@/utils/categories'
import { addDays, addMonths, dayKey, formatDayKey, monthLabel, relativeDayLabel } from '@/utils/dates'
import { completionStreak, periodBounds, statsForRange, type Period } from '@/utils/task-logic'

const PERIODS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const

const shortMonth = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' })
const shortWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
const keyToDate = (k: string) => new Date(`${k}T12:00:00Z`)

export default function ProgressPage() {
  const now = useNow()
  const tz = useTimeZone()
  const tasks = useTasks()
  const categories = useCategories()
  const [params, setParams] = useSearchParams()

  const today = dayKey(now, tz)
  const period: Period = (['day', 'week', 'month'] as const).find((p) => p === params.get('period')) ?? 'week'
  const anchorParam = params.get('date')
  const anchor = anchorParam && /^\d{4}-\d{2}-\d{2}$/.test(anchorParam) ? anchorParam : today
  const { from, to } = periodBounds(period, anchor)
  const isCurrent = today >= from && today <= to

  const set = (p: Period, date: string) => {
    const next = new URLSearchParams()
    next.set('period', p)
    if (date !== today) next.set('date', date)
    setParams(next, { replace: true })
  }
  const step = (dir: 1 | -1) =>
    set(period, period === 'day' ? addDays(anchor, dir) : period === 'week' ? addDays(anchor, 7 * dir) : addMonths(anchor, dir))

  const data = tasks.data
  const stats = useMemo(() => (data ? statsForRange(data, from, to, now, tz) : null), [data, from, to, now, tz])
  const streak = useMemo(() => (data ? completionStreak(data, now, tz) : 0), [data, now, tz])

  // Chart: the selected period and the ones before it.
  const bars: ChartBar[] = useMemo(() => {
    if (!data) return []
    const count = period === 'day' ? 14 : period === 'week' ? 8 : 6
    const out: ChartBar[] = []
    for (let i = count - 1; i >= 0; i--) {
      const ref = period === 'day' ? addDays(anchor, -i) : period === 'week' ? addDays(anchor, -7 * i) : addMonths(anchor, -i)
      const b = periodBounds(period, ref)
      const value = statsForRange(data, b.from, b.to, now, tz).completed
      out.push({
        key: b.from,
        value,
        current: i === 0,
        label:
          period === 'day'
            ? shortWeekday.format(keyToDate(b.from)).slice(0, 2)
            : period === 'week'
              ? String(Number(b.from.slice(8)))
              : shortMonth.format(keyToDate(b.from)),
        fullLabel:
          period === 'day'
            ? formatDayKey(b.from, today)
            : period === 'week'
              ? `Week of ${formatDayKey(b.from, today)}`
              : monthLabel(b.from),
      })
    }
    return out
  }, [data, period, anchor, now, tz, today])

  const completedInPeriod = useMemo(() => {
    if (!data) return [] as [string, TaskWithReminders[]][]
    const groups = new Map<string, TaskWithReminders[]>()
    for (const t of data) {
      if (t.status !== 'completed' || !t.completed_at) continue
      const k = dayKey(new Date(t.completed_at), tz)
      if (k < from || k > to) continue
      groups.set(k, [...(groups.get(k) ?? []), t])
    }
    return [...groups.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([k, list]) => [k, list.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))] as [string, TaskWithReminders[]])
  }, [data, from, to, tz])

  const cats = useMemo(() => categoryMap(categories.data), [categories.data])

  const periodTitle =
    period === 'day'
      ? relativeDayLabel(anchor, today)
      : period === 'week'
        ? `${formatDayKey(from, today)} – ${formatDayKey(to, today)}`
        : monthLabel(from)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Progress" description="Based on your real tasks, in your time zone." />

      <RewardsCard />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl<Period> label="Period" value={period} onChange={(p) => set(p, anchor)} options={PERIODS} className="sm:w-64" size="sm" />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => step(-1)} aria-label={`Previous ${period}`}>
            <ChevronLeft className="size-5" aria-hidden />
          </Button>
          <h2 className="min-w-0 flex-1 text-center text-sm font-semibold sm:min-w-44" aria-live="polite">
            {periodTitle}
          </h2>
          <Button variant="ghost" size="icon" onClick={() => step(1)} aria-label={`Next ${period}`} disabled={to >= today && isCurrent}>
            <ChevronRight className="size-5" aria-hidden />
          </Button>
          <Button variant="outline" size="sm" onClick={() => set(period, today)} disabled={isCurrent}>
            Now
          </Button>
        </div>
      </div>

      {tasks.isError ? (
        <ErrorState title="Couldn't load your tasks" error={tasks.error} onRetry={() => void tasks.refetch()} />
      ) : !stats ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[92px] rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat icon={CheckCircle2} label="Completed" value={String(stats.completed)} />
            <Stat
              icon={Target}
              label="On-time rate"
              value={stats.completionRate === null ? '–' : `${stats.completionRate}%`}
              hint={stats.due ? `${stats.dueCompleted} of ${stats.due} due done` : 'Nothing was due'}
            />
            <Stat
              icon={AlertTriangle}
              label="Overdue"
              value={String(stats.overdue)}
              tone={stats.overdue > 0 ? 'text-status-overdue' : undefined}
              hint="Due in this period, not done"
            />
            <Stat icon={Flame} label="Streak" value={`${streak} day${streak === 1 ? '' : 's'}`} hint="Days in a row with a completion" />
          </div>

          <CompletionChart
            title={period === 'day' ? 'Completed per day' : period === 'week' ? 'Completed per week' : 'Completed per month'}
            bars={bars}
          />

          <section className="flex flex-col gap-4">
            <h2 className="px-1 text-sm font-semibold">Completion history</h2>
            {completedInPeriod.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="Nothing completed in this period"
                description="Completed tasks will show up here."
                className="py-10"
              />
            ) : (
              completedInPeriod.map(([k, list]) => (
                <div key={k} className="flex flex-col gap-2">
                  <h3 className="text-muted-foreground px-1 text-xs font-medium">
                    {relativeDayLabel(k, today)} · {list.length}
                  </h3>
                  <TaskList tasks={list} categories={cats} now={now} tz={tz} />
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: typeof CheckCircle2
  label: string
  value: string
  hint?: string
  tone?: string
}) {
  return (
    <div className="bg-card flex flex-col gap-1.5 rounded-xl border p-4">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </span>
      <span className={cn('text-2xl font-semibold tracking-tight tabular-nums', tone)}>{value}</span>
      {hint && <span className="text-muted-foreground text-[11px] leading-tight">{hint}</span>}
    </div>
  )
}
