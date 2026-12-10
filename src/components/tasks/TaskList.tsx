import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import type { Category, TaskWithReminders } from '@/types/task'
import { TaskCard } from './TaskCard'

interface TaskListProps {
  tasks: TaskWithReminders[]
  categories: Map<string, Category>
  now: Date
  tz: string
  hideDate?: boolean
}

export function TaskList({ tasks, categories, now, tz, hideDate }: TaskListProps) {
  return (
    <ul className="flex flex-col gap-2">
      {tasks.map((t) => (
        <TaskCard
          key={t.id}
          task={t}
          categoryName={t.category_id ? categories.get(t.category_id)?.name : undefined}
          now={now}
          tz={tz}
          hideDate={hideDate}
        />
      ))}
    </ul>
  )
}

interface TaskSectionProps {
  title: string
  count: number
  tone?: 'default' | 'overdue'
  action?: ReactNode
  children: ReactNode
}

export function TaskSection({ title, count, tone = 'default', action, children }: TaskSectionProps) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h2
          className={
            tone === 'overdue'
              ? 'text-status-overdue text-sm font-semibold'
              : 'text-sm font-semibold'
          }
        >
          {title} <span className="text-muted-foreground ml-1 font-normal">{count}</span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export function TaskListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Loading tasks">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-[62px] w-full rounded-xl" />
      ))}
    </div>
  )
}

