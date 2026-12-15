import { CalendarPlus, Download } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToast } from '@/hooks/useToast'
import type { TaskWithReminders } from '@/types/task'
import {
  buildCalendar,
  googleCalendarUrl,
  icsFileName,
  outlookCalendarUrl,
  type IcsTask,
} from '../../../supabase/functions/_shared/ics.ts'

interface AddToCalendarMenuProps {
  task: TaskWithReminders
  categoryName?: string | null
  tz: string
}

/**
 * One-off copy of a task as a calendar event. It doesn't update later; the
 * calendar link in Settings is the version that stays in sync.
 */
export function AddToCalendarMenu({ task, categoryName, tz }: AddToCalendarMenuProps) {
  const { toast } = useToast()
  if (!task.due_at) return null

  const event: IcsTask = {
    id: task.id,
    title: task.title,
    description: task.description,
    due_at: task.due_at,
    status: task.status,
    priority: task.priority,
    category: categoryName ?? null,
    repeat_rule: task.repeat_rule,
    updated_at: task.updated_at,
  }

  const download = () => {
    try {
      const blob = new Blob([buildCalendar([event], { tz })], { type: 'text/calendar;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = icsFileName(task.title)
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      toast({ title: 'Event file saved', description: 'Open it to add the task to your calendar.' })
    } catch {
      toast({ title: 'Couldn’t create the event file', variant: 'error' })
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="self-start">
          <CalendarPlus aria-hidden /> Add to calendar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-72">
        <DropdownMenuLabel>Add this task as an event</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={googleCalendarUrl(event, tz)} target="_blank" rel="noopener noreferrer">
            Google Calendar
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={outlookCalendarUrl(event, tz)} target="_blank" rel="noopener noreferrer">
            Outlook.com
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={download}>
          <Download aria-hidden /> Apple or other (.ics file)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <p className="text-muted-foreground px-2 py-1.5 text-xs">
          A one-off copy: later changes won’t update it. If you use the calendar link from Settings, this adds a
          second copy.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
