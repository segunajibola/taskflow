import { zodResolver } from '@hookform/resolvers/zod'
import { AlarmClock, ListChecks, Loader2, Music, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'

import { FormError } from '@/components/auth/FormError'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Textarea } from '@/components/ui/textarea'
import type { NewTaskDefaults } from '@/contexts/task-ui-context'
import { useCategories, useCreateCategory } from '@/hooks/useCategories'
import { useCreateTask, useUpdateTask } from '@/hooks/useTasks'
import { taskFormSchema, type ReminderEntry, type TaskFormValues } from '@/lib/validation/task-schemas'
import { isSoundRef } from '@/lib/sounds/catalog'
import { cn } from '@/lib/utils'
import { PRIORITIES, REPEAT_RULES, type TaskPriority, type TaskWithReminders } from '@/types/task'
import { friendlyMessage } from '@/utils/auth-errors'
import {
  ALL_DAY_TIME,
  addDays,
  dayKey,
  formatDayKey,
  formatTime,
  timeKey,
  zonedToUtc,
} from '@/utils/dates'
import { ALL_DAY_PRESETS, describeOffset, minutesBefore, REMINDER_PRESETS } from '@/utils/reminders'
import { presetDay } from '@/utils/reschedule'
import { SoundPicker } from './SoundPicker'
import { PRIORITY_META, REPEAT_LABELS } from './task-meta'

interface TaskFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** editing this task; undefined = creating */
  task?: TaskWithReminders
  defaults?: NewTaskDefaults
  tz: string
}

function initialValues(
  task: TaskWithReminders | undefined,
  defaults: TaskFormDialogProps['defaults'],
  tz: string,
): TaskFormValues {
  if (!task) {
    return {
      title: defaults?.title ?? '',
      description: '',
      priority: defaults?.priority ?? 'medium',
      categoryId: defaults?.newCategoryName ? '__new' : (defaults?.categoryId ?? ''),
      newCategoryName: defaults?.newCategoryName ?? '',
      dueDate: (defaults?.dueDate ?? '') as TaskFormValues['dueDate'],
      dueTime: (defaults?.dueDate && defaults.dueTime ? defaults.dueTime : '') as TaskFormValues['dueTime'],
      repeatRule: (defaults?.dueDate && defaults.repeatRule ? defaults.repeatRule : '') as TaskFormValues['repeatRule'],
      reminders: [],
    }
  }
  const due = task.due_at ? new Date(task.due_at) : null
  const time = due ? timeKey(due, tz) : ''
  const presetMinutes = new Set([...REMINDER_PRESETS, ...ALL_DAY_PRESETS].map((p) => p.minutesBefore))
  const reminders: ReminderEntry[] = task.reminders
    .filter((r) => r.is_active && !r.sent_at)
    .sort((a, b) => a.remind_at.localeCompare(b.remind_at))
    .map((r) => {
      if (task.due_at) {
        const m = minutesBefore(task.due_at, r.remind_at)
        if (presetMinutes.has(m)) return { type: 'offset', minutes: m }
      }
      const at = new Date(r.remind_at)
      return { type: 'absolute', date: dayKey(at, tz), time: timeKey(at, tz) }
    })
  return {
    title: task.title,
    description: task.description ?? '',
    priority: task.priority,
    categoryId: task.category_id ?? '',
    newCategoryName: '',
    dueDate: (due ? dayKey(due, tz) : '') as TaskFormValues['dueDate'],
    dueTime: (time && time !== ALL_DAY_TIME ? time : '') as TaskFormValues['dueTime'],
    repeatRule: (task.repeat_rule ?? '') as TaskFormValues['repeatRule'],
    reminders,
  }
}

export function TaskFormDialog(props: TaskFormDialogProps) {
  // Re-mount the form each time it opens so it starts from fresh values.
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-xl" aria-describedby={undefined}>
        {props.open && <TaskForm {...props} />}
      </DialogContent>
    </Dialog>
  )
}

function TaskForm({ onOpenChange, task, defaults, tz }: TaskFormDialogProps) {
  const isEdit = !!task
  const categories = useCategories()
  const createCategory = useCreateCategory()
  const createTask = useCreateTask()
  const updateTask = useUpdateTask()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [now] = useState(() => new Date())
  // Sound played in the app when a reminder fires ('' = default sound).
  const [sound, setSound] = useState(() => (task?.reminder_sound && isSoundRef(task.reminder_sound) ? task.reminder_sound : ''))
  // Checklist items for a new task (an existing task's checklist is edited in its details).
  const [checklist, setChecklist] = useState<string[]>([])
  const [checklistDraft, setChecklistDraft] = useState('')
  const addChecklistItem = () => {
    const title = checklistDraft.trim().slice(0, 200)
    if (!title || checklist.length >= 50) return
    setChecklist((items) => [...items, title])
    setChecklistDraft('')
  }
  const today = dayKey(now, tz)

  const form = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: initialValues(task, defaults, tz),
  })
  const { errors, isSubmitting } = form.formState
  const reminders = useFieldArray({ control: form.control, name: 'reminders' })
  const [dueDate, dueTime, categoryId, priority] = useWatch({
    control: form.control,
    name: ['dueDate', 'dueTime', 'categoryId', 'priority'],
  })
  const allDay = !!dueDate && !dueTime

  const presets = allDay ? [...ALL_DAY_PRESETS, REMINDER_PRESETS[4]!] : REMINDER_PRESETS

  const quickDates = useMemo(
    () => [
      { label: 'Today', key: today },
      { label: 'Tomorrow', key: addDays(today, 1) },
      { label: 'Next week', key: presetDay('next_week', now, tz)! },
    ],
    [today, now, tz],
  )

  /** When the reminder fires, given the current form values (null = not computable). */
  const reminderInstant = (r: ReminderEntry): Date | null => {
    if (r.type === 'absolute') return zonedToUtc(r.date, r.time, tz)
    if (!dueDate) return null
    const due = zonedToUtc(dueDate, dueTime || ALL_DAY_TIME, tz)
    return new Date(due.getTime() - r.minutes * 60_000)
  }

  const onSubmit = form.handleSubmit(async (v) => {
    setSubmitError(null)

    const dueAt = v.dueDate ? zonedToUtc(v.dueDate, v.dueTime || ALL_DAY_TIME, tz).toISOString() : null
    const reminderTimes: string[] = []
    for (const r of v.reminders) {
      const at = reminderInstant(r)
      if (!at) continue
      // Runs on submit (an event handler), not during render.
      // oxlint-disable-next-line react/purity
      if (at.getTime() <= Date.now()) {
        setSubmitError(
          `A reminder (${formatDayKey(dayKey(at, tz), today)}, ${formatTime(at, tz)}) is in the past. Remove it or pick a later time.`,
        )
        return
      }
      reminderTimes.push(at.toISOString())
    }

    try {
      let category_id: string | null = v.categoryId || null
      if (v.categoryId === '__new') {
        const created = await createCategory.mutateAsync(v.newCategoryName)
        category_id = created.category.id
      }
      const fields = {
        title: v.title.trim(),
        description: v.description.trim() || null,
        priority: v.priority,
        category_id,
        due_at: dueAt,
        repeat_rule: v.repeatRule || null,
        reminder_sound: isSoundRef(sound) ? sound : null,
      }
      if (task) {
        await updateTask.mutateAsync({ id: task.id, fields, reminderTimes })
      } else {
        const pendingItem = checklistDraft.trim().slice(0, 200)
        const subtasks = pendingItem && checklist.length < 50 ? [...checklist, pendingItem] : checklist
        await createTask.mutateAsync({ fields, reminderTimes, subtasks })
      }
      onOpenChange(false)
    } catch (err) {
      setSubmitError(friendlyMessage(err))
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogHeader>
        <DialogTitle>{isEdit ? 'Edit task' : 'New task'}</DialogTitle>
        <DialogDescription className="sr-only">
          {isEdit ? 'Change the task details and save.' : 'Fill in the task details and add it.'}
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="flex flex-col gap-5">
        <FormField id="task-title" label="Title" error={errors.title?.message}>
          <Input
            id="task-title"
            placeholder="What needs doing?"
            autoFocus={!isEdit}
            autoComplete="off"
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? 'task-title-error' : undefined}
            {...form.register('title')}
          />
        </FormField>

        <FormField id="task-notes" label="Notes" error={errors.description?.message}>
          <Textarea id="task-notes" rows={3} placeholder="Optional details" {...form.register('description')} />
        </FormField>

        {/* ---------------- Date ---------------- */}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Due</legend>
          <div className="flex flex-wrap gap-2">
            {quickDates.map((q) => (
              <Chip
                key={q.label}
                active={dueDate === q.key}
                onClick={() => form.setValue('dueDate', q.key as TaskFormValues['dueDate'], { shouldValidate: true })}
              >
                {q.label}
              </Chip>
            ))}
            {dueDate && (
              <Chip
                onClick={() => {
                  form.setValue('dueDate', '')
                  form.setValue('dueTime', '')
                  form.setValue('repeatRule', '')
                  // Relative reminders can't exist without a date.
                  reminders.replace(form.getValues('reminders').filter((r) => r.type === 'absolute'))
                }}
              >
                <X className="size-3.5" aria-hidden /> No date
              </Chip>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="task-date" className="text-muted-foreground text-xs">
                Date
              </label>
              <Input
                id="task-date"
                type="date"
                aria-invalid={!!errors.dueDate}
                aria-describedby={errors.dueDate ? 'task-date-error' : undefined}
                {...form.register('dueDate')}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="task-time" className="text-muted-foreground text-xs">
                Time (optional)
              </label>
              <Input id="task-time" type="time" disabled={!dueDate} {...form.register('dueTime')} />
            </div>
          </div>
          {errors.dueDate && (
            <p id="task-date-error" className="text-destructive text-xs" role="alert">
              {errors.dueDate.message}
            </p>
          )}
        </fieldset>

        {/* ---------------- Priority ---------------- */}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium" id="priority-label">
            Priority
          </span>
          <SegmentedControl<TaskPriority>
            label="Priority"
            size="sm"
            value={priority}
            onChange={(p) => form.setValue('priority', p, { shouldDirty: true })}
            options={[...PRIORITIES].reverse().map((p) => ({ value: p, label: PRIORITY_META[p].label }))}
          />
        </div>

        {/* ---------------- Category + repeat ---------------- */}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="task-category" label="Category">
            <NativeSelect id="task-category" {...form.register('categoryId')}>
              <option value="">No category</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="__new">+ New category…</option>
            </NativeSelect>
          </FormField>

          <FormField id="task-repeat" label="Repeat" error={errors.repeatRule?.message}>
            <NativeSelect
              id="task-repeat"
              disabled={!dueDate}
              aria-invalid={!!errors.repeatRule}
              aria-describedby={errors.repeatRule ? 'task-repeat-error' : undefined}
              {...form.register('repeatRule')}
            >
              <option value="">Does not repeat</option>
              {REPEAT_RULES.map((r) => (
                <option key={r} value={r}>
                  {REPEAT_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </div>

        {categoryId === '__new' && (
          <FormField id="task-new-category" label="New category name" error={errors.newCategoryName?.message}>
            <Input
              id="task-new-category"
              placeholder="e.g. Work"
              autoFocus
              aria-invalid={!!errors.newCategoryName}
              aria-describedby={errors.newCategoryName ? 'task-new-category-error' : undefined}
              {...form.register('newCategoryName')}
            />
          </FormField>
        )}

        {/* ---------------- Reminders ---------------- */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Reminders</span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm" disabled={reminders.fields.length >= 10}>
                  <Plus aria-hidden /> Add
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {presets.map((p) => (
                  <DropdownMenuItem
                    key={p.id}
                    disabled={!dueDate}
                    onSelect={() => reminders.append({ type: 'offset', minutes: p.minutesBefore })}
                  >
                    {p.label}
                  </DropdownMenuItem>
                ))}
                {!dueDate && (
                  <p className="text-muted-foreground px-2.5 py-1 text-xs">Set a due date for these</p>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() =>
                    reminders.append({
                      type: 'absolute',
                      date: dueDate || addDays(today, 1),
                      time: '09:00',
                    })
                  }
                >
                  Custom date & time…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {reminders.fields.length === 0 ? (
            <p className="text-muted-foreground text-sm">No reminders. You'll get a notification at each reminder time.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {reminders.fields.map((field, index) => {
                const entry = form.getValues(`reminders.${index}`)
                const at = reminderInstant(entry)
                return (
                  <li key={field.id} className="bg-muted/50 flex items-center gap-2 rounded-lg border px-3 py-2">
                    <AlarmClock className="text-muted-foreground size-4 shrink-0" aria-hidden />
                    {entry.type === 'offset' ? (
                      <span className="flex-1 text-sm">
                        {allDay
                          ? ([...ALL_DAY_PRESETS, ...REMINDER_PRESETS].find((p) => p.minutesBefore === entry.minutes)
                              ?.label ?? describeOffset(entry.minutes))
                          : describeOffset(entry.minutes)}
                        {at && (
                          <span className="text-muted-foreground ml-1.5 text-xs">
                            ({formatDayKey(dayKey(at, tz), today)}, {formatTime(at, tz)})
                          </span>
                        )}
                      </span>
                    ) : (
                      <div className="grid flex-1 grid-cols-2 gap-2">
                        <Input
                          type="date"
                          aria-label="Reminder date"
                          className="h-9"
                          {...form.register(`reminders.${index}.date` as const)}
                        />
                        <Input
                          type="time"
                          aria-label="Reminder time"
                          className="h-9"
                          {...form.register(`reminders.${index}.time` as const)}
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => reminders.remove(index)}
                      aria-label="Remove reminder"
                      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-md p-1.5 outline-none focus-visible:ring-[3px]"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {errors.reminders?.message && (
            <p className="text-destructive text-xs" role="alert">
              {errors.reminders.message}
            </p>
          )}

          {reminders.fields.length > 0 && (
            <div className="mt-1 flex flex-col gap-1.5">
              <label htmlFor="task-sound" className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <Music className="size-3.5" aria-hidden /> Sound when the app is open
              </label>
              <SoundPicker id="task-sound" value={sound} onChange={setSound} />
            </div>
          )}
        </div>

        {/* ---------------- Checklist (new tasks) ---------------- */}
        {!isEdit && (
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <ListChecks className="text-muted-foreground size-4" aria-hidden /> Checklist
            </span>
            {checklist.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {checklist.map((item, i) => (
                  <li key={`${i}-${item}`} className="bg-muted/50 flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 break-words">{item}</span>
                    <button
                      type="button"
                      onClick={() => setChecklist((items) => items.filter((_, j) => j !== i))}
                      aria-label={`Remove "${item}"`}
                      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-md p-1 outline-none focus-visible:ring-[3px]"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Input
                aria-label="New checklist item"
                placeholder="Add a step"
                maxLength={200}
                value={checklistDraft}
                onChange={(e) => setChecklistDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addChecklistItem()
                  }
                }}
                className="h-9"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                disabled={!checklistDraft.trim() || checklist.length >= 50}
                onClick={addChecklistItem}
              >
                <Plus aria-hidden /> Add
              </Button>
            </div>
          </div>
        )}

        {submitError && <FormError>{submitError}</FormError>}
      </DialogBody>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          {isEdit ? 'Save changes' : 'Add task'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex h-8 items-center gap-1 rounded-full border px-3 text-sm transition-colors',
        'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
        active
          ? 'bg-primary text-primary-foreground border-primary'
          : 'text-muted-foreground hover:text-foreground hover:bg-accent',
      )}
    >
      {children}
    </button>
  )
}
