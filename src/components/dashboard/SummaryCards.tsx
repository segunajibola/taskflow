import { AlertTriangle, CheckCircle2, Sun, TrendingUp, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface Summary {
  today: number
  overdue: number
  completedToday: number
  weekRate: number | null
}

export function SummaryCards({ summary }: { summary: Summary | null }) {
  const cards: { label: string; value: string; icon: LucideIcon; to: string; tone?: string }[] = summary
    ? [
        { label: 'Due today', value: String(summary.today), icon: Sun, to: '/tasks?status=today' },
        {
          label: 'Overdue',
          value: String(summary.overdue),
          icon: AlertTriangle,
          to: '/tasks?status=overdue',
          tone: summary.overdue > 0 ? 'text-status-overdue' : undefined,
        },
        {
          label: 'Done today',
          value: String(summary.completedToday),
          icon: CheckCircle2,
          to: '/tasks?status=completed',
          tone: summary.completedToday > 0 ? 'text-status-completed' : undefined,
        },
        {
          label: 'This week',
          value: summary.weekRate === null ? '–' : `${summary.weekRate}%`,
          icon: TrendingUp,
          to: '/progress',
        },
      ]
    : []

  if (!summary) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Loading summary">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[84px] rounded-xl" />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cards.map(({ label, value, icon: Icon, to, tone }) => (
        <Link
          key={label}
          to={to}
          className="bg-card hover:border-foreground/15 focus-visible:ring-ring/50 flex flex-col gap-2 rounded-xl border p-4 transition-colors outline-none focus-visible:ring-[3px]"
        >
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <Icon className="size-3.5" aria-hidden />
            {label}
          </span>
          <span className={cn('text-2xl font-semibold tracking-tight tabular-nums', tone)}>{value}</span>
        </Link>
      ))}
    </div>
  )
}
