import { ChevronDown, ListTodo, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'

import { InstallBanner } from '@/components/dashboard/InstallBanner'
import { SummaryCards } from '@/components/dashboard/SummaryCards'
import { PageHeader } from '@/components/layout/PageHeader'
import { QuickAdd } from '@/components/tasks/QuickAdd'
import { TaskList, TaskListSkeleton, TaskSection } from '@/components/tasks/TaskList'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { useCategories } from '@/hooks/useCategories'
import { useNow } from '@/hooks/useNow'
import { useProfile } from '@/hooks/useProfile'
import { useTaskUI } from '@/hooks/useTaskUI'
import { useTasks } from '@/hooks/useTasks'
import { useTimeZone } from '@/hooks/useTimeZone'
import { categoryMap } from '@/utils/categories'
import { dayKey, formatDayKey, zonedParts } from '@/utils/dates'
import { groupForDashboard, periodBounds, statsForRange } from '@/utils/task-logic'

function greeting(hour: number) {
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

const SECTION_LIMIT = 8

export default function HomePage() {
  const now = useNow()
  const tz = useTimeZone()
  const profile = useProfile()
  const tasks = useTasks()
  const categories = useCategories()
  const { openCreate } = useTaskUI()
  const [showCompleted, setShowCompleted] = useState(false)

  const today = dayKey(now, tz)
  const firstName = profile.data?.full_name?.split(' ')[0]
  const cats = useMemo(() => categoryMap(categories.data), [categories.data])

  const groups = useMemo(
    () => (tasks.data ? groupForDashboard(tasks.data, now, tz) : null),
    [tasks.data, now, tz],
  )
  const summary = useMemo(() => {
    if (!tasks.data || !groups) return null
    const week = periodBounds('week', today)
    return {
      today: groups.today.length,
      overdue: groups.overdue.length,
      completedToday: groups.completedToday.length,
      weekRate: statsForRange(tasks.data, week.from, week.to, now, tz).completionRate,
    }
  }, [tasks.data, groups, today, now, tz])

  const hasAnyPending =
    !!groups &&
    groups.overdue.length + groups.today.length + groups.upcoming.length + groups.later.length + groups.noDate.length >
      0

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={firstName ? `${greeting(zonedParts(now, tz).hour)}, ${firstName}` : greeting(zonedParts(now, tz).hour)}
        description={formatDayKey(today, today, { long: true })}
        action={
          <Button asChild variant="ghost" size="icon" aria-label="Search tasks">
            <Link to="/tasks?focus=search">
              <Search className="size-5" aria-hidden />
            </Link>
          </Button>
        }
      />

      <QuickAdd />

      <InstallBanner />

      {tasks.isError ? (
        <ErrorState title="Couldn't load your tasks" error={tasks.error} onRetry={() => void tasks.refetch()} />
      ) : (
        <SummaryCards summary={summary} />
      )}

      {tasks.isPending ? (
        <TaskListSkeleton rows={4} />
      ) : !groups ? null : !hasAnyPending && groups.completedToday.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="Nothing on your list"
          description="Add your first task to get started."
          action={
            <Button onClick={() => openCreate()}>
              <Plus aria-hidden /> Add a task
            </Button>
          }
        />
      ) : (
        <>
          {groups.overdue.length > 0 && (
            <TaskSection title="Overdue" count={groups.overdue.length} tone="overdue" action={<ShowAll to="/tasks?status=overdue" count={groups.overdue.length} />}>
              <TaskList tasks={groups.overdue.slice(0, SECTION_LIMIT)} categories={cats} now={now} tz={tz} />
            </TaskSection>
          )}

          <TaskSection
            title="Today"
            count={groups.today.length}
            action={
              <Button variant="ghost" size="sm" onClick={() => openCreate({ dueDate: today })}>
                <Plus aria-hidden /> Add
              </Button>
            }
          >
            {groups.today.length > 0 ? (
              <TaskList tasks={groups.today} categories={cats} now={now} tz={tz} />
            ) : (
              <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-5 text-center text-sm">
                {groups.completedToday.length > 0 ? 'All done for today. Nice work.' : 'Nothing due today.'}
              </p>
            )}
          </TaskSection>

          {groups.upcoming.length > 0 && (
            <TaskSection title="Next 7 days" count={groups.upcoming.length} action={<ShowAll to="/tasks?status=upcoming" count={groups.upcoming.length} />}>
              <TaskList tasks={groups.upcoming.slice(0, SECTION_LIMIT)} categories={cats} now={now} tz={tz} />
            </TaskSection>
          )}

          {groups.noDate.length > 0 && (
            <TaskSection title="No date" count={groups.noDate.length} action={<ShowAll to="/tasks?status=no_date" count={groups.noDate.length} />}>
              <TaskList tasks={groups.noDate.slice(0, SECTION_LIMIT)} categories={cats} now={now} tz={tz} />
            </TaskSection>
          )}

          {groups.later.length > 0 && (
            <Link to="/tasks?status=upcoming" className="text-muted-foreground hover:text-foreground px-1 text-sm underline-offset-4 hover:underline">
              {groups.later.length} more task{groups.later.length > 1 ? 's' : ''} scheduled later →
            </Link>
          )}

          {groups.completedToday.length > 0 && (
            <section>
              <button
                type="button"
                aria-expanded={showCompleted}
                onClick={() => setShowCompleted((v) => !v)}
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex items-center gap-1.5 rounded-md px-1 py-1 text-sm font-medium outline-none focus-visible:ring-[3px]"
              >
                <ChevronDown className={showCompleted ? 'size-4 rotate-180 transition-transform' : 'size-4 transition-transform'} aria-hidden />
                Completed today ({groups.completedToday.length})
              </button>
              {showCompleted && (
                <div className="mt-2">
                  <TaskList tasks={groups.completedToday} categories={cats} now={now} tz={tz} />
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

function ShowAll({ to, count }: { to: string; count: number }) {
  if (count <= SECTION_LIMIT) return null
  return (
    <Button asChild variant="ghost" size="sm">
      <Link to={to}>Show all</Link>
    </Button>
  )
}
