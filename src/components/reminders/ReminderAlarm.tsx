// In-app reminder screen with sound.
//
// While Taskflow is open on screen, this watches the task list and, when a
// reminder's time comes, plays the task's sound (or the default) and shows
// the reminder with Done / Snooze / Open. A push that arrives while the app
// is visible is handed to this screen by the service worker instead of making
// its own sound (see src/sw.ts).
//
// When the app is closed, none of this runs: the phone shows the push
// notification with its own notification sound.
import { AlarmClock, BellRing, Check, Clock, ExternalLink, Play, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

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
import { useToggleComplete } from '@/hooks/useTaskActions'
import { useTaskUI } from '@/hooks/useTaskUI'
import { useTasks, useUpdateTask } from '@/hooks/useTasks'
import { useNow } from '@/hooks/useNow'
import { useTimeZone } from '@/hooks/useTimeZone'
import { useToast } from '@/hooks/useToast'
import { usePlayerState, useSongIds, useSoundSettings } from '@/hooks/useSounds'
import { resolveSound } from '@/lib/sounds/catalog'
import { player } from '@/lib/sounds/player'
import type { TaskWithReminders } from '@/types/task'
import { formatDue, formatTime } from '@/utils/dates'
import {
  ALARM_GRACE_MS,
  dueReminders,
  msUntilNextReminder,
  snoozedReminderTimes,
  type DueReminder,
} from '@/utils/due-reminders'

const SNOOZE_MINUTES = 10
/** The sound stops by itself after this long. */
const RING_MS = 60_000
const MAX_CHECK_MS = 60_000

// ------------------------------------------------------------ "already rang" memory
// Kept for a few hours so a reload doesn't ring the same reminder twice.
const PLAYED_KEY = 'taskflow-alarm-played'
const PLAYED_TTL_MS = 6 * 60 * 60_000

function loadPlayed(): Map<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(PLAYED_KEY) ?? '[]') as [string, number][]
    const cutoff = Date.now() - PLAYED_TTL_MS
    return new Map(Array.isArray(raw) ? raw.filter(([, at]) => typeof at === 'number' && at > cutoff) : [])
  } catch {
    return new Map()
  }
}

function savePlayed(map: Map<string, number>) {
  try {
    localStorage.setItem(PLAYED_KEY, JSON.stringify([...map]))
  } catch {
    // Not critical: worst case a reminder rings again after a reload.
  }
}

// ------------------------------------------------------------ component
export function ReminderAlarm() {
  const tasks = useTasks()
  const tz = useTimeZone()
  const [settings] = useSoundSettings()
  const songIds = useSongIds()
  const playerState = usePlayerState()
  const updateTask = useUpdateTask()
  const toggleComplete = useToggleComplete()
  const { openDetails } = useTaskUI()
  const { toast } = useToast()

  const [ringing, setRinging] = useState<DueReminder[]>([])
  /** the reminder whose sound the browser blocked (needs a tap to play) */
  const [blockedKey, setBlockedKey] = useState<string | null>(null)
  // Mutable on purpose: which reminders already rang on this device.
  const [played] = useState(loadPlayed)
  const latestTasks = useRef<TaskWithReminders[]>([])
  useEffect(() => {
    latestTasks.current = tasks.data ?? []
  }, [tasks.data])
  const now = useNow(30_000)

  const ring = useCallback((due: DueReminder[]) => {
    if (!due.length) return
    const now = Date.now()
    for (const d of due) played.set(d.key, now)
    savePlayed(played)
    setRinging((prev) => [...prev, ...due.filter((d) => !prev.some((p) => p.key === d.key))])
  }, [played])

  // Browsers only allow sound after the user has touched the page.
  useEffect(() => {
    const unlock = () => player.unlock()
    window.addEventListener('pointerdown', unlock, { capture: true })
    window.addEventListener('keydown', unlock, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true })
      window.removeEventListener('keydown', unlock, { capture: true })
    }
  }, [])

  // Check now, then again exactly when the next reminder is due.
  useEffect(() => {
    const list = tasks.data
    if (!list) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      clearTimeout(timer)
      const now = Date.now()
      ring(dueReminders(list, now, new Set(played.keys())))
      const wait = msUntilNextReminder(list, Date.now())
      timer = setTimeout(check, wait === null ? MAX_CHECK_MS : Math.min(Math.max(wait + 50, 250), MAX_CHECK_MS))
    }
    check()
    // Timers are paused while the phone is locked; check again on return.
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [tasks.data, ring, played])

  // A push arrived while the app is on screen: the service worker hands it to us.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; taskId?: string } | null
      if (data?.type !== 'REMINDER_DUE' || !data.taskId) return
      const now = Date.now()
      const task = latestTasks.current.find((t) => t.id === data.taskId)
      if (!task || task.status !== 'pending') return
      const due = dueReminders([task], now, new Set(played.keys()))
      if (due.length) {
        ring(due)
        return
      }
      // Our copy of the task may be out of date (e.g. changed on another
      // device). Ring once, unless this reminder already rang here.
      const rangRecently = task.reminders.some((r) => {
        const t = new Date(r.remind_at).getTime()
        return t <= now + ALARM_GRACE_MS && t > now - ALARM_GRACE_MS && played.has(`${task.id}|${new Date(r.remind_at).toISOString()}`)
      })
      if (!rangRecently) ring([{ key: `${task.id}|push|${Math.floor(now / 60_000)}`, taskId: task.id, remindAt: new Date(now).toISOString() }])
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [ring, played])

  // Only reminders for tasks that still exist and are still to do.
  const taskById = useMemo(() => new Map((tasks.data ?? []).map((t) => [t.id, t])), [tasks.data])
  const visible = ringing.filter((r) => taskById.get(r.taskId)?.status === 'pending')
  const first = visible[0]
  const firstTask = first ? taskById.get(first.taskId) : undefined
  const open = visible.length > 0

  const soundRef = firstTask ? resolveSound(firstTask.reminder_sound, settings.defaultSound, songIds) : null
  const alarmPlaying = playerState?.owner === 'alarm'

  const ringingKey = first?.key ?? null
  const blocked = blockedKey !== null && blockedKey === ringingKey

  /** Starts the alarm sound; resolves to whether the browser blocked it. */
  const playAlarm = (): Promise<boolean> =>
    soundRef && settings.enabled
      ? player.play(soundRef, { volume: settings.volume, maxMs: RING_MS, owner: 'alarm' }).then((r) => r === 'blocked')
      : Promise.resolve(false)

  // Ring when the screen opens (or the first reminder changes); stop when it closes.
  useEffect(() => {
    if (!ringingKey) {
      player.stopOwner('alarm')
      return
    }
    let current = true
    void playAlarm().then((wasBlocked) => current && setBlockedKey(wasBlocked ? ringingKey : null))
    return () => {
      current = false
    }
    // Only re-run for a new reminder, not when settings change mid-ring.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ringingKey])

  const playAfterTap = () => void playAlarm().then((wasBlocked) => setBlockedKey(wasBlocked ? ringingKey : null))

  useEffect(() => () => player.stopOwner('alarm'), [])

  const dismiss = (key: string) => setRinging((prev) => prev.filter((r) => r.key !== key))
  const dismissAll = () => setRinging([])

  const done = (task: TaskWithReminders, key: string) => {
    toggleComplete(task)
    dismiss(key)
  }

  const snooze = (task: TaskWithReminders, key: string) => {
    const reminderTimes = snoozedReminderTimes(task, Date.now(), SNOOZE_MINUTES)
    updateTask.mutate(
      { id: task.id, fields: {}, reminderTimes },
      {
        onSuccess: () =>
          toast({ title: `Snoozed for ${SNOOZE_MINUTES} minutes`, description: `Reminds you again at ${formatTime(new Date(Date.now() + SNOOZE_MINUTES * 60_000), tz)}.` }),
      },
    )
    dismiss(key)
  }

  const openTask = (taskId: string) => {
    dismissAll()
    openDetails(taskId)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && dismissAll()}>
      <DialogContent className="sm:max-w-md" aria-describedby="reminder-alarm-desc">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BellRing className="text-primary size-5" aria-hidden />
            {visible.length > 1 ? `${visible.length} reminders` : 'Reminder'}
          </DialogTitle>
          <DialogDescription id="reminder-alarm-desc">
            {first ? formatTime(new Date(first.remindAt), tz) : ''}
            {!settings.enabled && ' · Sounds are off in Settings'}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-3">
          {visible.map((r) => {
            const task = taskById.get(r.taskId)!
            return (
              <div key={r.key} className="bg-muted/40 flex flex-col gap-3 rounded-xl border p-4">
                <div className="min-w-0">
                  <p className="text-base font-semibold break-words">{task.title}</p>
                  <p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-sm">
                    {task.due_at ? (
                      <>
                        <Clock className="size-3.5" aria-hidden /> Due {formatDue(task.due_at, tz, now)}
                      </>
                    ) : (
                      <>
                        <AlarmClock className="size-3.5" aria-hidden /> Reminder
                      </>
                    )}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Button size="sm" onClick={() => done(task, r.key)}>
                    <Check aria-hidden /> Done
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => snooze(task, r.key)} aria-label={`Snooze ${SNOOZE_MINUTES} minutes`}>
                    <AlarmClock aria-hidden /> Snooze
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openTask(task.id)}>
                    <ExternalLink aria-hidden /> Open
                  </Button>
                </div>
              </div>
            )
          })}
        </DialogBody>

        <DialogFooter>
          {alarmPlaying ? (
            <Button variant="outline" onClick={() => player.stopOwner('alarm')}>
              <VolumeX aria-hidden /> Stop sound
            </Button>
          ) : (
            blocked &&
            settings.enabled && (
              <Button variant="outline" onClick={playAfterTap}>
                <Play aria-hidden /> Play sound
              </Button>
            )
          )}
          <Button variant="ghost" onClick={dismissAll}>
            Dismiss
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
