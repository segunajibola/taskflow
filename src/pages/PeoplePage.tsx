import { BellOff, BellRing, Check, CheckCircle2, Circle, Copy, Link2, Loader2, Send, Share2, UserMinus, Users, X } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '@/components/layout/PageHeader'
import { SendTaskDialog } from '@/components/people/SendTaskDialog'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useNow } from '@/hooks/useNow'
import {
  useCancelInvite,
  useConnections,
  useCreateInvite,
  useNudge,
  useOpenInvites,
  useRemoveConnection,
  useSentTasks,
  useSetMuted,
} from '@/hooks/usePeople'
import { useTimeZone } from '@/hooks/useTimeZone'
import { useToast } from '@/hooks/useToast'
import { inviteUrl, type Connection, type SentTask } from '@/services/people.service'
import { friendlyMessage } from '@/utils/auth-errors'
import { POINTS } from '@/lib/rewards/catalog'
import { dayKey, formatDayKey, formatDue } from '@/utils/dates'

const NUDGE_GAP_MS = 60 * 60_000

export default function PeoplePage() {
  const connections = useConnections()
  const [sendTo, setSendTo] = useState<Connection | null>(null)

  return (
    <>
      <PageHeader title="People" />
      <div className="flex flex-col gap-8">
        <Invite />

        <section aria-labelledby="people-connections">
          <h2 id="people-connections" className="text-muted-foreground mb-2 px-1 text-xs font-medium tracking-wide uppercase">
            Your people
          </h2>
          {connections.isPending ? (
            <div className="bg-card flex flex-col gap-3 rounded-xl border p-4">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-1/3" />
            </div>
          ) : connections.isError ? (
            <ErrorState title="Couldn’t load your people" error={connections.error} onRetry={() => void connections.refetch()} />
          ) : connections.data.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No one yet"
              description="Share your invite link. Once they open it, you can send each other tasks."
            />
          ) : (
            <ul className="bg-card divide-y rounded-xl border">
              {connections.data.map((c) => (
                <Person key={c.friend_id} person={c} onSend={() => setSendTo(c)} />
              ))}
            </ul>
          )}
        </section>

        <SentTasks />
      </div>
      <SendTaskDialog to={sendTo} onOpenChange={(open) => !open && setSendTo(null)} />
    </>
  )
}

function Invite() {
  const create = useCreateInvite()
  const open = useOpenInvites()
  const cancel = useCancelInvite()
  const { toast } = useToast()
  const tz = useTimeZone()
  const [fresh, setFresh] = useState<string | null>(null)

  const make = () =>
    create.mutate(undefined, {
      onSuccess: (token) => setFresh(token),
      onError: (err) => toast({ title: 'Couldn’t create a link', description: err.message, variant: 'error' }),
    })

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      toast({ title: 'Invite link copied' })
    } catch {
      toast({ title: 'Couldn’t copy', description: 'Select the link and copy it by hand.', variant: 'error' })
    }
  }

  const share = async (link: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join me on Taskflow', text: 'Connect with me on Taskflow so we can send each other tasks:', url: link })
        return
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
      }
    }
    await copy(link)
  }

  const invites = open.data ?? []
  const freshLink = fresh && invites.some((i) => i.token === fresh) ? inviteUrl(fresh) : null

  return (
    <section className="bg-card flex flex-col gap-3 rounded-xl border p-4 text-sm" aria-labelledby="people-invite">
      <h2 id="people-invite" className="font-medium">
        Invite someone
      </h2>
      <p className="text-muted-foreground">
        Send them a link. When they open it, you’re connected and can send each other tasks and reminders. Each link
        works for one person and doesn’t expire. You get {POINTS.inviteBonus} points when someone new you invited
        finishes their first task.
      </p>

      {freshLink && (
        <>
          <div className="flex gap-2">
            <input
              id="invite-link"
              aria-label="Invite link"
              readOnly
              value={freshLink}
              onFocus={(e) => e.currentTarget.select()}
              className="bg-muted min-w-0 flex-1 truncate rounded-md border px-3 py-2 font-mono text-xs"
            />
            <Button variant="outline" size="icon" aria-label="Copy invite link" onClick={() => void copy(freshLink)}>
              <Copy aria-hidden />
            </Button>
          </div>
          <Button className="self-start" onClick={() => void share(freshLink)}>
            <Share2 aria-hidden /> Share link
          </Button>
        </>
      )}
      <Button variant={freshLink ? 'outline' : 'default'} className="self-start" onClick={make} disabled={create.isPending}>
        {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Link2 aria-hidden />}
        {freshLink ? 'Create another link' : 'Create invite link'}
      </Button>

      {invites.filter((i) => i.token !== fresh).length > 0 && (
        <div className="mt-1 border-t pt-3">
          <p className="text-muted-foreground mb-1 text-xs font-medium">Unused links</p>
          <ul className="flex flex-col">
            {invites
              .filter((i) => i.token !== fresh)
              .map((i) => (
                <li key={i.token} className="flex items-center gap-2 py-1">
                  <span className="text-muted-foreground min-w-0 flex-1 truncate font-mono text-xs">…/invite/{i.token.slice(0, 8)}…</span>
                  <span className="text-muted-foreground hidden text-xs sm:inline">
                    {formatDayKey(dayKey(new Date(i.created_at), tz), dayKey(new Date(), tz))}
                  </span>
                  <Button variant="ghost" size="icon" aria-label="Share this link" onClick={() => void share(inviteUrl(i.token))}>
                    <Share2 aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Cancel this link"
                    className="hover:text-destructive"
                    disabled={cancel.isPending}
                    onClick={() =>
                      cancel.mutate(i.token, {
                        onSuccess: () => toast({ title: 'Link cancelled', description: 'Nobody can use it now.' }),
                        onError: (err) => toast({ title: 'Couldn’t cancel', description: friendlyMessage(err), variant: 'error' }),
                      })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function Person({ person, onSend }: { person: Connection; onSend: () => void }) {
  const setMuted = useSetMuted()
  const remove = useRemoveConnection()
  const { toast } = useToast()
  const [confirm, setConfirm] = useState(false)
  const labelId = `mute-${person.friend_id}`

  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold" aria-hidden>
          {person.name.slice(0, 1).toUpperCase()}
        </span>
        <p className="min-w-0 flex-1 truncate font-medium">{person.name}</p>
        <Button size="sm" onClick={onSend}>
          <Send aria-hidden /> Send a task
        </Button>
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
        <label id={labelId} className="flex items-center gap-2">
          {person.muted ? <BellOff className="size-4" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
          Allow reminders from {person.name}
        </label>
        <div className="flex items-center gap-1">
          <Switch
            aria-labelledby={labelId}
            checked={!person.muted}
            disabled={setMuted.isPending}
            onCheckedChange={(on) =>
              setMuted.mutate(
                { friendId: person.friend_id, muted: !on },
                { onError: (err) => toast({ title: 'Couldn’t save', description: friendlyMessage(err), variant: 'error' }) },
              )
            }
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove ${person.name}`}
            className="text-muted-foreground hover:text-destructive"
            onClick={() => setConfirm(true)}
          >
            <UserMinus aria-hidden />
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Remove ${person.name}?`}
        description="Neither of you will be able to send the other tasks or reminders. Tasks already sent stay on each list."
        confirmLabel="Remove"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(person.friend_id, {
            onSuccess: () => {
              setConfirm(false)
              toast({ title: `${person.name} removed` })
            },
            onError: (err) => toast({ title: 'Couldn’t remove', description: friendlyMessage(err), variant: 'error' }),
          })
        }
      />
    </li>
  )
}

function SentTasks() {
  const sent = useSentTasks()
  if (sent.isPending || sent.isError || sent.data.length === 0) return null
  return (
    <section aria-labelledby="people-sent">
      <h2 id="people-sent" className="text-muted-foreground mb-2 px-1 text-xs font-medium tracking-wide uppercase">
        Tasks you sent
      </h2>
      <ul className="bg-card divide-y rounded-xl border">
        {sent.data.map((t) => (
          <SentRow key={t.id} task={t} />
        ))}
      </ul>
    </section>
  )
}

function SentRow({ task }: { task: SentTask }) {
  const tz = useTimeZone()
  const now = useNow()
  const nudge = useNudge()
  const { toast } = useToast()
  const [justNudged, setJustNudged] = useState(false)

  const last = task.last_nudged_at ? new Date(task.last_nudged_at).getTime() : 0
  const waitMs = last + NUDGE_GAP_MS - now.getTime()
  const canNudge = !task.done && waitMs <= 0 && !justNudged

  return (
    <li className="flex items-center gap-3 px-4 py-3 text-sm">
      {task.done ? (
        <CheckCircle2 className="text-status-completed size-5 shrink-0" aria-label="Done" />
      ) : (
        <Circle className="text-muted-foreground size-5 shrink-0" aria-label="Not done yet" />
      )}
      <div className="min-w-0 flex-1">
        <p className={task.done ? 'text-muted-foreground truncate line-through' : 'truncate font-medium'}>{task.title}</p>
        <p className="text-muted-foreground truncate text-xs">
          To {task.recipient_name}
          {task.due_at ? ` · ${formatDue(task.due_at, tz, now)}` : ''}
          {task.done ? ' · Done' : ''}
        </p>
      </div>
      {!task.done &&
        (canNudge ? (
          <Button
            size="sm"
            variant="outline"
            disabled={nudge.isPending}
            onClick={() =>
              nudge.mutate(task.id, {
                onSuccess: (r) => {
                  setJustNudged(true)
                  toast({
                    title: `Reminded ${task.recipient_name}`,
                    description: r.delivered > 0 ? 'Their phone was notified.' : 'Their phone couldn’t be notified: they haven’t turned on notifications.',
                  })
                },
                onError: (err) => toast({ title: 'Couldn’t send the reminder', description: err.message, variant: 'error' }),
              })
            }
          >
            {nudge.isPending && nudge.variables === task.id ? <Loader2 className="animate-spin" aria-hidden /> : <BellRing aria-hidden />}
            Nudge
          </Button>
        ) : (
          <span className="text-muted-foreground flex items-center gap-1 text-xs">
            <Check className="size-3.5" aria-hidden />
            Nudged
            {waitMs > 0 && ` · again in ${Math.min(60, Math.max(1, Math.ceil(waitMs / 60_000)))} min`}
          </span>
        ))}
    </li>
  )
}
