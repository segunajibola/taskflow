import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'

import { PageHeader } from '@/components/layout/PageHeader'
import { TaskList, TaskListSkeleton } from '@/components/tasks/TaskList'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useCategories } from '@/hooks/useCategories'
import { useNow } from '@/hooks/useNow'
import { useTaskUI } from '@/hooks/useTaskUI'
import { useTasks } from '@/hooks/useTasks'
import { useTimeZone } from '@/hooks/useTimeZone'
import { cn } from '@/lib/utils'
import type { Category, TaskWithReminders } from '@/types/task'
import { categoryMap } from '@/utils/categories'
import {
  addDays,
  addMonths,
  dayKey,
  dayRange,
  formatDayKey,
  monthLabel,
  relativeDayLabel,
  startOfMonth,
  startOfWeek,
} from '@/utils/dates'
import { tasksByDueDay } from '@/utils/task-logic'

type View = 'month' | 'week' | 'day'
const VIEWS = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
] as const
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const isDayKey = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v)

export default function CalendarPage() {
  const now = useNow()
  const tz = useTimeZone()
  const tasks = useTasks()
  const categories = useCategories()
  const { openCreate } = useTaskUI()
  const [params, setParams] = useSearchParams()

  const today = dayKey(now, tz)
  const view: View = (['month', 'week', 'day'] as const).find((v) => v === params.get('view')) ?? 'month'
  const selected = isDayKey(params.get('date')) ? params.get('date')! : today

  const go = (next: { view?: View; date?: string }) => {
    const p = new URLSearchParams(params)
    p.set('view', next.view ?? view)
    p.set('date', next.date ?? selected)
    setParams(p, { replace: true })
  }

  const step = (dir: 1 | -1) => {
    if (view === 'month') go({ date: addMonths(selected, dir) })
    else if (view === 'week') go({ date: addDays(selected, 7 * dir) })
    else go({ date: addDays(selected, dir) })
  }

  const byDay = useMemo(() => (tasks.data ? tasksByDueDay(tasks.data, tz) : new Map()), [tasks.data, tz])
  const cats = useMemo(() => categoryMap(categories.data), [categories.data])

  const title =
    view === 'month'
      ? monthLabel(selected)
      : view === 'week'
        ? `${formatDayKey(startOfWeek(selected), today)} – ${formatDayKey(addDays(startOfWeek(selected), 6), today)}`
        : formatDayKey(selected, today, { long: true })

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Calendar" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl<View> label="Calendar view" value={view} onChange={(v) => go({ view: v })} options={VIEWS} className="sm:w-64" size="sm" />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => step(-1)} aria-label={`Previous ${view}`}>
            <ChevronLeft className="size-5" aria-hidden />
          </Button>
          <h2 className="min-w-0 flex-1 text-center text-sm font-semibold sm:min-w-44" aria-live="polite">
            {title}
          </h2>
          <Button variant="ghost" size="icon" onClick={() => step(1)} aria-label={`Next ${view}`}>
            <ChevronRight className="size-5" aria-hidden />
          </Button>
          <Button variant="outline" size="sm" onClick={() => go({ date: today })} disabled={selected === today}>
            Today
          </Button>
        </div>
      </div>

      {tasks.isError ? (
        <ErrorState title="Couldn't load your tasks" error={tasks.error} onRetry={() => void tasks.refetch()} />
      ) : tasks.isPending ? (
        <TaskListSkeleton rows={4} />
      ) : view === 'month' ? (
        <>
          <MonthGrid
            monthKey={selected}
            selected={selected}
            today={today}
            byDay={byDay}
            now={now}
            onSelect={(d) => go({ date: d })}
          />
          <DayPanel
            day={selected}
            today={today}
            tasks={byDay.get(selected) ?? []}
            cats={cats}
            now={now}
            tz={tz}
            onAdd={() => openCreate({ dueDate: selected })}
          />
        </>
      ) : view === 'week' ? (
        <div className="flex flex-col gap-6">
          {dayRange(startOfWeek(selected), addDays(startOfWeek(selected), 6)).map((d) => (
            <DayPanel
              key={d}
              day={d}
              today={today}
              tasks={byDay.get(d) ?? []}
              cats={cats}
              now={now}
              tz={tz}
              compact
              onAdd={() => openCreate({ dueDate: d })}
            />
          ))}
        </div>
      ) : (
        <>
          <DayPanel
            day={selected}
            today={today}
            tasks={byDay.get(selected) ?? []}
            cats={cats}
            now={now}
            tz={tz}
            onAdd={() => openCreate({ dueDate: selected })}
          />
          <CompletedOnDay day={selected} tasks={tasks.data ?? []} cats={cats} now={now} tz={tz} />
        </>
      )}
    </div>
  )
}

function MonthGrid({
  monthKey,
  selected,
  today,
  byDay,
  now,
  onSelect,
}: {
  monthKey: string
  selected: string
  today: string
  byDay: Map<string, TaskWithReminders[]>
  now: Date
  onSelect: (day: string) => void
}) {
  const first = startOfMonth(monthKey)
  const gridStart = startOfWeek(first)
  const days = dayRange(gridStart, addDays(gridStart, 41)) // 6 weeks
  const month = first.slice(0, 7)

  return (
    <div className="bg-card overflow-hidden rounded-xl border">
      <div className="text-muted-foreground grid grid-cols-7 border-b text-center text-[11px] font-medium" aria-hidden>
        {WEEKDAY_HEADERS.map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7" role="grid" aria-label="Month">
        {days.map((d) => {
          const list = byDay.get(d) ?? []
          const pending = list.filter((t) => t.status === 'pending')
          const overdue = pending.some((t) => t.due_at && new Date(t.due_at) < now)
          const done = list.length > 0 && pending.length === 0
          const inMonth = d.slice(0, 7) === month
          const isSel = d === selected
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-label={`${formatDayKey(d, today, { long: true })}${list.length ? `, ${pending.length} to do, ${list.length - pending.length} done` : ', no tasks'}`}
              onClick={() => onSelect(d)}
              className={cn(
                'focus-visible:ring-ring/50 relative flex aspect-square flex-col items-center justify-start gap-1 border-r border-b pt-1.5 text-sm outline-none focus-visible:z-10 focus-visible:ring-[3px] sm:aspect-[4/3]',
                '[&:nth-child(7n)]:border-r-0',
                !inMonth && 'text-muted-foreground/50',
                isSel ? 'bg-accent' : 'hover:bg-accent/50',
              )}
            >
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-full tabular-nums',
                  d === today && 'bg-primary text-primary-foreground font-semibold',
                )}
              >
                {Number(d.slice(8))}
              </span>
              {list.length > 0 && (
                <span className="flex items-center gap-0.5" aria-hidden>
                  {pending.length > 0 ? (
                    <>
                      <span className={cn('size-1.5 rounded-full', overdue ? 'bg-status-overdue' : 'bg-foreground/60')} />
                      {pending.length > 1 && <span className="text-muted-foreground text-[10px] leading-none">{pending.length}</span>}
                    </>
                  ) : (
                    done && <span className="bg-status-completed size-1.5 rounded-full" />
                  )}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function DayPanel({
  day,
  today,
  tasks,
  cats,
  now,
  tz,
  compact,
  onAdd,
}: {
  day: string
  today: string
  tasks: TaskWithReminders[]
  cats: Map<string, Category>
  now: Date
  tz: string
  compact?: boolean
  onAdd: () => void
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h3 className={cn('text-sm font-semibold', day === today && 'text-foreground')}>
          {relativeDayLabel(day, today)}
          {relativeDayLabel(day, today) !== formatDayKey(day, today) && (
            <span className="text-muted-foreground ml-2 font-normal">{formatDayKey(day, today)}</span>
          )}
          <span className="text-muted-foreground ml-2 font-normal">{tasks.length || ''}</span>
        </h3>
        <Button variant="ghost" size="sm" onClick={onAdd} aria-label={`Add task on ${formatDayKey(day, today)}`}>
          <Plus aria-hidden /> {compact ? '' : 'Add'}
        </Button>
      </div>
      {tasks.length > 0 ? (
        <TaskList tasks={tasks} categories={cats} now={now} tz={tz} hideDate={false} />
      ) : (
        !compact && (
          <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-5 text-center text-sm">
            Nothing scheduled.
          </p>
        )
      )}
    </section>
  )
}

function CompletedOnDay({
  day,
  tasks,
  cats,
  now,
  tz,
}: {
  day: string
  tasks: TaskWithReminders[]
  cats: Map<string, Category>
  now: Date
  tz: string
}) {
  const done = tasks
    .filter((t) => t.status === 'completed' && t.completed_at && dayKey(new Date(t.completed_at), tz) === day)
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  if (done.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-1 text-sm font-semibold">
        Completed this day <span className="text-muted-foreground ml-1 font-normal">{done.length}</span>
      </h3>
      <TaskList tasks={done} categories={cats} now={now} tz={tz} />
    </section>
  )
}
