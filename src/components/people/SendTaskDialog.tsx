import { Loader2, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { PRIORITY_META, REPEAT_LABELS } from '@/components/tasks/task-meta'
import { useNow } from '@/hooks/useNow'
import { useSendTask } from '@/hooks/usePeople'
import { useTimeZone } from '@/hooks/useTimeZone'
import { useToast } from '@/hooks/useToast'
import type { Connection } from '@/services/people.service'
import { PRIORITIES, REPEAT_RULES, type RepeatRule, type TaskPriority } from '@/types/task'
import { ALL_DAY_TIME, dayKey, zonedToUtc } from '@/utils/dates'
import { ALL_DAY_PRESETS, REMINDER_PRESETS, reminderTime } from '@/utils/reminders'

interface SendTaskDialogProps {
  to: Connection | null
  onOpenChange: (open: boolean) => void
}

export function SendTaskDialog({ to, onOpenChange }: SendTaskDialogProps) {
  return (
    <Dialog open={!!to} onOpenChange={onOpenChange}>
      <DialogContent>{to && <SendTaskForm key={to.friend_id} to={to} onDone={() => onOpenChange(false)} />}</DialogContent>
    </Dialog>
  )
}

function SendTaskForm({ to, onDone }: { to: Connection; onDone: () => void }) {
  const tz = useTimeZone()
  const now = useNow()
  const send = useSendTask()
  const { toast } = useToast()
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(() => dayKey(new Date(), tz))
  const [time, setTime] = useState('')
  const [reminder, setReminder] = useState('at')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [repeat, setRepeat] = useState<RepeatRule | ''>('')
  const [error, setError] = useState<string | null>(null)

  const allDay = !!date && !time
  const presets = allDay ? ALL_DAY_PRESETS : REMINDER_PRESETS
  const reminderId = presets.some((p) => p.id === reminder) || reminder === 'none' ? reminder : presets[0]!.id

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!title.trim()) return setError('Give the task a title.')
    if (title.trim().length > 200) return setError('Keep the title under 200 characters.')
    if (repeat && !date) return setError('A repeating task needs a date.')

    const dueAt = date ? zonedToUtc(date, time || ALL_DAY_TIME, tz).toISOString() : null
    const preset = presets.find((p) => p.id === reminderId)
    const remindAt = dueAt && preset ? [reminderTime(dueAt, preset.minutesBefore)] : []
    if (remindAt[0] && remindAt[0].getTime() <= now.getTime()) {
      // Too late for that reminder: fall back to none rather than one in the past.
      remindAt.length = 0
    }

    send.mutate(
      {
        to: to.friend_id,
        title: title.trim(),
        description: note.trim() || null,
        dueAt,
        priority,
        repeatRule: repeat || null,
        remindAt: remindAt.map((d) => d.toISOString()),
      },
      {
        onSuccess: (r) => {
          toast({
            title: `Sent to ${to.name}`,
            description: r.delivered > 0 ? 'It’s on their list and their phone was notified.' : 'It’s on their list. They’ll see it next time they open Taskflow.',
          })
          onDone()
        },
        onError: (err) => setError(err instanceof Error ? err.message : 'Couldn’t send the task.'),
      },
    )
  }

  return (
    <form onSubmit={submit} noValidate className="contents">
      <DialogHeader>
        <DialogTitle>Send a task to {to.name}</DialogTitle>
        <DialogDescription>It goes straight onto their list. Only they can edit it or mark it done.</DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-4">
        <FormField id="send-title" label="Task" error={error ?? undefined}>
          <Input
            id="send-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Take your medicine"
            autoComplete="off"
            maxLength={200}
            aria-invalid={!!error}
            aria-describedby={error ? 'send-title-error' : undefined}
          />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField id="send-date" label="Date">
            <Input id="send-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField id="send-time" label="Time (optional)">
            <Input id="send-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!date} />
          </FormField>
        </div>
        {date && (
          <FormField id="send-reminder" label="Remind them">
            <NativeSelect id="send-reminder" value={reminderId} onChange={(e) => setReminder(e.target.value)}>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              <option value="none">No reminder</option>
            </NativeSelect>
          </FormField>
        )}
        <div className="grid grid-cols-2 gap-3">
          <FormField id="send-priority" label="Priority">
            <NativeSelect id="send-priority" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField id="send-repeat" label="Repeat">
            <NativeSelect id="send-repeat" value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatRule | '')} disabled={!date}>
              <option value="">Doesn’t repeat</option>
              {REPEAT_RULES.map((r) => (
                <option key={r} value={r}>
                  {REPEAT_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </div>
        <FormField id="send-note" label="Note (optional)">
          <Textarea id="send-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} />
        </FormField>
        <p className="text-muted-foreground text-xs">Times are in your time zone ({tz}).</p>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={send.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={send.isPending}>
          {send.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          Send
        </Button>
      </DialogFooter>
    </form>
  )
}
