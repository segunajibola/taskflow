import { AlarmClock, CalendarClock, Flag, ListChecks, MoreHorizontal, Repeat, Tag } from 'lucide-react'
import { memo } from 'react'

import { useToggleComplete } from '@/hooks/useTaskActions'
import { useTaskUI } from '@/hooks/useTaskUI'
import { SentByLabel } from '@/components/people/SentByLabel'
import { cn } from '@/lib/utils'
import type { TaskWithReminders } from '@/types/task'
import { formatDue } from '@/utils/dates'
import { getDisplayStatus } from '@/utils/task-status'
import { RescheduleMenu } from './RescheduleMenu'
import { TaskCheckbox } from './TaskCheckbox'
import { PRIORITY_META } from './task-meta'

interface TaskCardProps {
  task: TaskWithReminders
  categoryName?: string
  now: Date
  tz: string
  /** hide the date (e.g. inside a list already grouped by day) */
  hideDate?: boolean
}

export const TaskCard = memo(function TaskCard({ task, categoryName, now, tz, hideDate }: TaskCardProps) {
  const { openDetails } = useTaskUI()
  const toggle = useToggleComplete()
  const status = getDisplayStatus(task, now)
  const done = status === 'completed'
  const archived = status === 'archived'
  const activeReminders = task.reminders.filter((r) => r.is_active && !r.sent_at).length
  const steps = task.subtasks.length
  const stepsDone = task.subtasks.filter((s) => s.is_done).length

  return (
    <li
      className={cn(
        'group bg-card relative flex items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
        'hover:border-foreground/15',
        status === 'overdue' && 'border-l-status-overdue border-l-[3px] pl-[calc(1rem-2px)]',
      )}
    >
      <div className="pt-0.5">
        <TaskCheckbox
          checked={done}
          priority={task.priority}
          title={task.title}
          disabled={archived}
          onToggle={() => toggle(task)}
        />
      </div>

      {/* The whole text area opens the task. */}
      <button
        type="button"
        onClick={() => openDetails(task.id)}
        className="focus-visible:ring-ring/50 min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-[3px]"
      >
        <p
          className={cn(
            'text-[15px] leading-snug break-words',
            done && 'text-muted-foreground line-through decoration-1',
            archived && 'text-muted-foreground',
          )}
        >
          {task.title}
        </p>
        <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {task.due_at && !hideDate && (
            <span
              className={cn(
                'flex items-center gap-1',
                status === 'overdue' && 'text-status-overdue font-medium',
              )}
            >
              <CalendarClock className="size-3.5" aria-hidden />
              {status === 'overdue' && <span className="sr-only">Overdue:</span>}
              {formatDue(task.due_at, tz, now)}
            </span>
          )}
          {task.priority !== 'medium' && task.priority !== 'low' && (
            <span className={cn('flex items-center gap-1', PRIORITY_META[task.priority].text)}>
              <Flag className="size-3.5" aria-hidden />
              {PRIORITY_META[task.priority].label}
            </span>
          )}
          {task.sent_by && <SentByLabel sentBy={task.sent_by} />}
          {categoryName && (
            <span className="flex items-center gap-1">
              <Tag className="size-3.5" aria-hidden />
              {categoryName}
            </span>
          )}
          {steps > 0 && (
            <span className={cn('flex items-center gap-1', steps === stepsDone && 'text-status-completed')}>
              <ListChecks className="size-3.5" aria-hidden />
              <span className="sr-only">Checklist:</span>
              {stepsDone}/{steps}
            </span>
          )}
          {task.repeat_rule && <Repeat className="size-3.5" aria-label="Repeats" />}
          {activeReminders > 0 && !done && (
            <AlarmClock className="size-3.5" aria-label={`${activeReminders} reminder${activeReminders > 1 ? 's' : ''}`} />
          )}
        </div>
      </button>

      {!done && !archived && (
        <RescheduleMenu task={task}>
          <button
            type="button"
            aria-label={`Reschedule "${task.title}"`}
            className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring/50 -mt-1 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-[3px] md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:data-[state=open]:opacity-100"
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </RescheduleMenu>
      )}
    </li>
  )
})
