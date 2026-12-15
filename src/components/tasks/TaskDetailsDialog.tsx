import {
  AlarmClock,
  Archive,
  ArchiveRestore,
  CalendarClock,
  CheckCircle2,
  Circle,
  Flag,
  Pencil,
  Repeat,
  RotateCcw,
  Tag,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { useSenderName } from '@/hooks/usePeople'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useCategories } from '@/hooks/useCategories'
import { useToggleComplete } from '@/hooks/useTaskActions'
import { useDeleteTask, useSetTaskStatus } from '@/hooks/useTasks'
import { cn } from '@/lib/utils'
import type { RepeatRule, TaskWithReminders } from '@/types/task'
import { dayKey, formatDayKey, formatDue, formatTime } from '@/utils/dates'
import { getDisplayStatus } from '@/utils/task-status'
import { AddToCalendarMenu } from './AddToCalendarMenu'
import { Checklist } from './Checklist'
import { RescheduleMenu } from './RescheduleMenu'
import { PRIORITY_META, REPEAT_LABELS } from './task-meta'

interface TaskDetailsDialogProps {
  task: TaskWithReminders | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  onEdit: (taskId: string) => void
  tz: string
}

const STATUS_TEXT = {
  pending: { label: 'To do', className: 'text-status-pending' },
  overdue: { label: 'Overdue', className: 'text-status-overdue' },
  completed: { label: 'Completed', className: 'text-status-completed' },
  archived: { label: 'Archived', className: 'text-muted-foreground' },
} as const

export function TaskDetailsDialog({ task, open, onOpenChange, onEdit, tz }: TaskDetailsDialogProps) {
  return (
    <Dialog open={open && !!task} onOpenChange={onOpenChange}>
      <DialogContent>
        {task && <Details task={task} onOpenChange={onOpenChange} onEdit={onEdit} tz={tz} />}
      </DialogContent>
    </Dialog>
  )
}

function Details({
  task,
  onOpenChange,
  onEdit,
  tz,
}: {
  task: TaskWithReminders
  onOpenChange: (open: boolean) => void
  onEdit: (taskId: string) => void
  tz: string
}) {
  const [now] = useState(() => new Date())
  const categories = useCategories()
  const toggle = useToggleComplete()
  const setStatus = useSetTaskStatus()
  const remove = useDeleteTask()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const sender = useSenderName(task.sent_by)

  const status = getDisplayStatus(task, now)
  const category = categories.data?.find((c) => c.id === task.category_id)
  const today = dayKey(now, tz)
  const reminders = [...task.reminders].sort((a, b) => a.remind_at.localeCompare(b.remind_at))

  const fmtInstant = (iso: string) => {
    const d = new Date(iso)
    return `${formatDayKey(dayKey(d, tz), today)}, ${formatTime(d, tz)}`
  }

  return (
    <>
      <DialogHeader>
        <p className={cn('text-xs font-medium tracking-wide uppercase', STATUS_TEXT[status].className)}>
          {STATUS_TEXT[status].label}
        </p>
        <DialogTitle className={cn('break-words', status === 'completed' && 'text-muted-foreground line-through')}>
          {task.title}
        </DialogTitle>
        <DialogDescription className="sr-only">Task details and actions</DialogDescription>
      </DialogHeader>

      <DialogBody className="flex flex-col gap-5">
        {task.description && <p className="text-sm whitespace-pre-wrap">{task.description}</p>}

        <dl className="divide-y rounded-xl border text-sm">
          <Row icon={CalendarClock} label="Due">
            <span className={cn(status === 'overdue' && 'text-status-overdue font-medium')}>
              {task.due_at ? formatDue(task.due_at, tz, now) : 'No date'}
            </span>
          </Row>
          <Row icon={Flag} label="Priority">
            <span className={PRIORITY_META[task.priority].text}>{PRIORITY_META[task.priority].label}</span>
          </Row>
          <Row icon={Tag} label="Category">
            {category?.name ?? 'None'}
          </Row>
          {sender && (
            <Row icon={UserRound} label="From">
              {sender}
            </Row>
          )}
          {task.repeat_rule && (
            <Row icon={Repeat} label="Repeats">
              {REPEAT_LABELS[task.repeat_rule as RepeatRule] ?? task.repeat_rule}
            </Row>
          )}
          {task.completed_at && (
            <Row icon={CheckCircle2} label="Completed">
              {fmtInstant(task.completed_at)}
            </Row>
          )}
        </dl>

        {task.due_at && status !== 'archived' && (
          <AddToCalendarMenu task={task} categoryName={category?.name} tz={tz} />
        )}

        <Checklist task={task} readOnly={status === 'archived'} />

        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
            <AlarmClock className="text-muted-foreground size-4" aria-hidden /> Reminders
          </h3>
          {reminders.length === 0 ? (
            <p className="text-muted-foreground text-sm">None</p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {reminders.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3">
                  <span>{fmtInstant(r.remind_at)}</span>
                  <span className="text-muted-foreground text-xs">
                    {r.sent_at ? 'Sent' : !r.is_active ? 'Off' : 'Scheduled'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-muted-foreground text-xs">Created {fmtInstant(task.created_at)}</p>
      </DialogBody>

      <DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
        {status !== 'archived' ? (
          <>
            <Button variant={status === 'completed' ? 'outline' : 'default'} onClick={() => toggle(task)} className="col-span-2 sm:col-span-1">
              {status === 'completed' ? <RotateCcw aria-hidden /> : <CheckCircle2 aria-hidden />}
              {status === 'completed' ? 'Reopen' : 'Complete'}
            </Button>
            {status !== 'completed' && (
              <RescheduleMenu task={task} align="start">
                <Button variant="outline">
                  <CalendarClock aria-hidden /> Reschedule
                </Button>
              </RescheduleMenu>
            )}
            <Button
              variant="outline"
              onClick={() => {
                onOpenChange(false)
                onEdit(task.id)
              }}
            >
              <Pencil aria-hidden /> Edit
            </Button>
            <Button variant="outline" onClick={() => setStatus.mutate({ id: task.id, status: 'archived' })}>
              <Archive aria-hidden /> Archive
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={() => setStatus.mutate({ id: task.id, status: 'pending' })}>
            <ArchiveRestore aria-hidden /> Restore
          </Button>
        )}
        <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
          <Trash2 aria-hidden /> Delete
        </Button>
      </DialogFooter>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this task?"
        description="It will be removed with its reminders. You can undo straight after."
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(task, {
            onSuccess: () => {
              setConfirmDelete(false)
              onOpenChange(false)
            },
          })
        }}
      />
    </>
  )
}

function Row({ icon: Icon, label, children }: { icon: typeof Circle; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
      <dt className="text-muted-foreground flex items-center gap-2">
        <Icon className="size-4" aria-hidden />
        {label}
      </dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}
