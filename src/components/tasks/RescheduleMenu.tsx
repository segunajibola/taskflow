import { CalendarDays, CalendarX2, Sofa, Sun, Sunrise, CalendarClock } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { useNow } from '@/hooks/useNow'
import { useRescheduleTask } from '@/hooks/useTasks'
import { useTimeZone } from '@/hooks/useTimeZone'
import type { TaskWithReminders } from '@/types/task'
import { ALL_DAY_TIME, dayKey, timeKey, zonedToUtc } from '@/utils/dates'
import { presetDay, rescheduledDue, RESCHEDULE_LABELS, type ReschedulePreset } from '@/utils/reschedule'

const ICONS: Record<ReschedulePreset, typeof Sun> = {
  today: Sun,
  tomorrow: Sunrise,
  next_week: CalendarDays,
  weekend: Sofa,
  none: CalendarX2,
}

interface RescheduleMenuProps {
  task: TaskWithReminders
  /** the button that opens the menu */
  children: ReactNode
  align?: 'start' | 'end'
}

export function RescheduleMenu({ task, children, align = 'end' }: RescheduleMenuProps) {
  const tz = useTimeZone()
  const now = useNow()
  const { reschedule } = useRescheduleTask()
  const [customOpen, setCustomOpen] = useState(false)

  const apply = (preset: ReschedulePreset) =>
    void reschedule(task, rescheduledDue(task.due_at, presetDay(preset, now, tz), tz)).catch(() => undefined)

  const presets: ReschedulePreset[] = task.due_at
    ? ['today', 'tomorrow', 'weekend', 'next_week', 'none']
    : ['today', 'tomorrow', 'weekend', 'next_week']

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent align={align}>
          <DropdownMenuLabel>Reschedule</DropdownMenuLabel>
          {presets.map((p) => {
            const Icon = ICONS[p]
            return (
              <DropdownMenuItem key={p} onSelect={() => apply(p)}>
                <Icon aria-hidden />
                {RESCHEDULE_LABELS[p]}
              </DropdownMenuItem>
            )
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setCustomOpen(true)}>
            <CalendarClock aria-hidden />
            Pick a date…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PickDateDialog task={task} open={customOpen} onOpenChange={setCustomOpen} tz={tz} now={now} />
    </>
  )
}

function PickDateDialog({
  task,
  open,
  onOpenChange,
  tz,
  now,
}: {
  task: TaskWithReminders
  open: boolean
  onOpenChange: (open: boolean) => void
  tz: string
  now: Date
}) {
  const { reschedule, isPending } = useRescheduleTask()
  const current = task.due_at ? new Date(task.due_at) : null
  const [date, setDate] = useState(current ? dayKey(current, tz) : dayKey(now, tz))
  const [time, setTime] = useState(current && timeKey(current, tz) !== ALL_DAY_TIME ? timeKey(current, tz) : '')

  const save = async () => {
    if (!date) return
    try {
      await reschedule(task, zonedToUtc(date, time || ALL_DAY_TIME, tz).toISOString())
      onOpenChange(false)
    } catch {
      // toast already shown by the mutation
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Reschedule</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <FormField id="reschedule-date" label="Date">
            <Input id="reschedule-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField id="reschedule-time" label="Time" hint="Optional. Leave empty for any time that day.">
            <Input id="reschedule-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </FormField>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!date || isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
