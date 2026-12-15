import { Loader2, Lock, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'

import { CompletionChart, type ChartBar } from '@/components/dashboard/CompletionChart'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { useAdminStats, useIsAdmin } from '@/hooks/useAdmin'
import type { AdminStats } from '@/services/admin.service'
import { formatDayKey } from '@/utils/dates'

const SERIES = [
  { value: 'active', label: 'Active people' },
  { value: 'completed', label: 'Tasks done' },
  { value: 'signups', label: 'Sign-ups' },
] as const
type Series = (typeof SERIES)[number]['value']

const SERIES_TEXT: Record<Series, { title: string; unit: string; column: string }> = {
  active: { title: 'Active people per day', unit: 'active', column: 'Active people' },
  completed: { title: 'Tasks completed per day', unit: 'done', column: 'Tasks done' },
  signups: { title: 'New sign-ups per day', unit: 'sign-ups', column: 'Sign-ups' },
}

const shortDay = new Intl.DateTimeFormat(undefined, { day: 'numeric', timeZone: 'UTC' })
const updatedAt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–')

/** Owner-only usage stats (/admin). The server refuses anyone not in app_admins. */
export default function AdminPage() {
  const isAdmin = useIsAdmin()
  const stats = useAdminStats(isAdmin.data === true)

  if (isAdmin.isPending) {
    return <Skeleton className="h-64 rounded-xl" aria-label="Loading" />
  }
  if (isAdmin.isError) {
    return <ErrorState title="Couldn’t check access" error={isAdmin.error} onRetry={() => isAdmin.refetch()} />
  }
  if (!isAdmin.data) {
    return (
      <EmptyState
        icon={Lock}
        title="This page is for the app owner"
        description="Your account doesn’t have access to usage stats."
      />
    )
  }

  return (
    <div>
      <PageHeader
        title="Stats"
        description="How Taskflow is being used. Totals only: no one’s tasks, names or emails."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => stats.refetch()}
            disabled={stats.isFetching}
            aria-label="Refresh stats"
          >
            {stats.isFetching ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
            Refresh
          </Button>
        }
      />
      {stats.isPending ? (
        <div className="grid gap-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" aria-label="Loading stats" />
        </div>
      ) : stats.isError ? (
        <ErrorState title="Couldn’t load stats" error={stats.error} onRetry={() => stats.refetch()} />
      ) : (
        <StatsView s={stats.data} />
      )}
    </div>
  )
}

function StatsView({ s }: { s: AdminStats }) {
  const [series, setSeries] = useState<Series>('active')
  const todayKey = s.daily.at(-1)?.day ?? ''

  const bars: ChartBar[] = useMemo(
    () =>
      s.daily.map((d, i) => ({
        key: d.day,
        // One label a week, ending today, so 30 days fit on a phone.
        label: (s.daily.length - 1 - i) % 7 === 0 ? shortDay.format(new Date(`${d.day}T12:00:00Z`)) : '',
        fullLabel: formatDayKey(d.day, todayKey),
        value: d[series],
        current: d.day === todayKey,
      })),
    [s.daily, series, todayKey],
  )

  const u = s.users
  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Headline numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="People signed up" value={u.total} note={`+${u.new_7d} this week`} />
        <Tile label="Active this week" value={u.active_7d} note={`${pct(u.active_7d, u.total)} of everyone`} />
        <Tile label="Active today" value={u.active_1d} note={`${u.active_30d} in the last 30 days`} />
        <Tile label="Tasks done this week" value={s.tasks.completed_7d} note={`${s.tasks.created_7d} added this week`} />
      </section>

      <section className="flex flex-col gap-3" aria-label="Last 30 days">
        <SegmentedControl<Series> label="Chart" value={series} onChange={setSeries} options={SERIES} size="sm" className="sm:w-96" />
        <CompletionChart
          title={`${SERIES_TEXT[series].title} · last 30 days`}
          bars={bars}
          unit={SERIES_TEXT[series].unit}
          valueLabel={SERIES_TEXT[series].column}
          thinLabels={false}
        />
        <p className="text-muted-foreground text-xs">
          “Active” means they added, changed or completed a task that day.
        </p>
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <Group
          title="Tasks"
          rows={[
            ['All tasks', s.tasks.total],
            ['Completed', `${s.tasks.completed} (${pct(s.tasks.completed, s.tasks.total)})`],
            ['People who added a task', `${u.with_tasks} of ${u.total}`],
            ['Repeating tasks still open', s.tasks.repeating],
            ['Tasks with a reminder', s.tasks.with_reminders],
          ]}
        />
        <Group
          title="Notifications & calendar"
          rows={[
            ['Devices with notifications on', s.features.push_devices],
            ['People with notifications on', `${s.features.push_users} of ${u.total}`],
            ['Notifications sent (7 days)', s.features.notifications_7d],
            ['Failed to send (7 days)', s.features.failed_7d],
            ['Calendar links', s.features.calendar_links],
            ['Calendar links read (7 days)', s.features.calendar_used_7d],
          ]}
        />
        <Group
          title="People"
          rows={[
            ['Invite links made', s.people.invites_created],
            ['Invites accepted', s.people.invites_accepted],
            ['Unused invite links', s.people.invites_open],
            ['Connections', s.people.connections],
            ['Tasks sent to someone', s.people.tasks_sent],
            ['Nudges (7 days)', s.people.nudges_7d],
          ]}
        />
        <Group
          title="Points & badges"
          rows={[
            ['Points given out', s.rewards.points_total.toLocaleString()],
            ['Points this week', s.rewards.points_7d.toLocaleString()],
            ['People with points', `${s.rewards.earners} of ${u.total}`],
            ['Badges earned', s.rewards.badges],
            ['Invite bonuses paid', s.rewards.invite_bonuses],
          ]}
        />
      </div>

      <p className="text-muted-foreground text-xs">
        Updated {updatedAt.format(new Date(s.generated_at))} · days counted in {s.timezone}
      </p>
    </div>
  )
}

function Tile({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="bg-card rounded-xl border p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value.toLocaleString()}</p>
      <p className="text-muted-foreground mt-0.5 text-xs">{note}</p>
    </div>
  )
}

function Group({ title, rows }: { title: string; rows: [string, string | number][] }) {
  return (
    <section className="bg-card rounded-xl border p-4">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <dl className="divide-y text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 py-1.5">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
