import { CalendarPlus, Check, Copy, Link2Off, Loader2, RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useCalendarFeed, useDisableCalendarFeed, useResetCalendarFeed } from '@/hooks/useCalendarFeed'
import { useTimeZone } from '@/hooks/useTimeZone'
import { useToast } from '@/hooks/useToast'
import { feedUrl, googleSubscribeUrl, webcalUrl } from '@/services/calendar.service'
import { friendlyMessage } from '@/utils/auth-errors'
import { dayKey, formatDayKey, formatTime } from '@/utils/dates'

/** Settings → Calendar: the private subscribe link for calendar apps. */
export function CalendarSync() {
  const feed = useCalendarFeed()
  const reset = useResetCalendarFeed()
  const disable = useDisableCalendarFeed()
  const { toast } = useToast()
  const tz = useTimeZone()
  const [confirm, setConfirm] = useState<'reset' | 'off' | null>(null)
  const [copied, setCopied] = useState(false)

  const token = feed.data?.token
  const url = token ? feedUrl(token) : ''

  const create = () =>
    reset.mutate(undefined, {
      onError: (err) => toast({ title: 'Couldn’t create the link', description: friendlyMessage(err), variant: 'error' }),
    })

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
      toast({ title: 'Link copied', description: 'Paste it into your calendar app’s “Add calendar from URL” option.' })
    } catch {
      toast({ title: 'Couldn’t copy', description: 'Select the link and copy it by hand.', variant: 'error' })
    }
  }

  const lastChecked = (iso: string) => {
    const d = new Date(iso)
    return `${formatDayKey(dayKey(d, tz), dayKey(new Date(), tz))}, ${formatTime(d, tz)}`
  }

  if (feed.isPending) {
    return (
      <div className="flex flex-col gap-2 p-4" aria-label="Loading calendar link">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  }

  if (feed.isError) {
    return (
      <div className="flex flex-col gap-2 px-4 py-3 text-sm">
        <p className="text-destructive">{friendlyMessage(feed.error)}</p>
        <Button variant="outline" size="sm" className="self-start" onClick={() => void feed.refetch()}>
          Try again
        </Button>
      </div>
    )
  }

  if (!token) {
    return (
      <div className="flex flex-col gap-3 px-4 py-3 text-sm">
        <p className="text-muted-foreground">
          Show your tasks in Google, Apple or Outlook Calendar. You get a private link to add once; after that, new and
          changed tasks appear there automatically.
        </p>
        <Button className="self-start" onClick={create} disabled={reset.isPending}>
          {reset.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <CalendarPlus aria-hidden />}
          Create calendar link
        </Button>
      </div>
    )
  }

  return (
    <div className="divide-y">
      <div className="flex flex-col gap-3 px-4 py-3 text-sm">
        <p className="font-medium">Add to your calendar</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button asChild variant="outline">
            <a href={googleSubscribeUrl(token)} target="_blank" rel="noopener noreferrer">
              Google Calendar
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={webcalUrl(token)}>Apple Calendar</a>
          </Button>
        </div>

        <label htmlFor="calendar-link" className="text-muted-foreground text-xs">
          Or copy the link (Outlook and other apps: “Add calendar” → “From URL” / “Subscribe”)
        </label>
        <div className="flex gap-2">
          <input
            id="calendar-link"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="bg-muted min-w-0 flex-1 truncate rounded-md border px-3 py-2 font-mono text-xs"
          />
          <Button variant="outline" size="icon" aria-label="Copy calendar link" onClick={() => void copy()}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </Button>
        </div>

        <p className="text-muted-foreground text-xs">
          {feed.data?.last_fetched_at
            ? `A calendar app last checked this link ${lastChecked(feed.data.last_fetched_at)}.`
            : 'No calendar app has used this link yet.'}
        </p>
      </div>

      <div className="text-muted-foreground flex flex-col gap-1.5 px-4 py-3 text-xs">
        <p className="text-foreground text-sm font-medium">Good to know</p>
        <p>Tasks with a due date show up, from the last 90 days onwards. Completed ones get a ✓.</p>
        <p>
          It’s one way: change tasks in Taskflow, not in the calendar. Google Calendar checks for changes every few
          hours, Apple and Outlook more often. Reminders still come from Taskflow, on time.
        </p>
        <p>
          On an Android phone, add it once on the Google Calendar website (the button above opens it); it then shows in
          the Google Calendar app.
        </p>
        <p>Keep the link private: anyone who has it can see your tasks. If it gets out, make a new one.</p>
      </div>

      <div className="flex flex-wrap gap-2 px-4 py-3">
        <Button variant="outline" size="sm" onClick={() => setConfirm('reset')} disabled={reset.isPending || disable.isPending}>
          <RefreshCw aria-hidden /> New link
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => setConfirm('off')}
          disabled={reset.isPending || disable.isPending}
        >
          <Link2Off aria-hidden /> Turn off
        </Button>
      </div>

      <ConfirmDialog
        open={confirm === 'reset'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Make a new link?"
        description="The current link stops working straight away. You’ll need to add the new one to your calendar apps again."
        confirmLabel="Make new link"
        pending={reset.isPending}
        onConfirm={() =>
          reset.mutate(undefined, {
            onSuccess: () => {
              setConfirm(null)
              toast({ title: 'New link ready', description: 'Add it to your calendar apps again.' })
            },
            onError: (err) =>
              toast({ title: 'Couldn’t make a new link', description: friendlyMessage(err), variant: 'error' }),
          })
        }
      />
      <ConfirmDialog
        open={confirm === 'off'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Turn off the calendar link?"
        description="Calendar apps stop getting updates. To clear the tasks they already show, remove the Taskflow calendar in each app. You can make a new link any time."
        confirmLabel="Turn off"
        destructive
        pending={disable.isPending}
        onConfirm={() =>
          disable.mutate(undefined, {
            onSuccess: () => {
              setConfirm(null)
              toast({ title: 'Calendar link turned off' })
            },
            onError: (err) => toast({ title: 'Couldn’t turn it off', description: friendlyMessage(err), variant: 'error' }),
          })
        }
      />
    </div>
  )
}
