import { BellOff, BellRing, Loader2, Send, Share, Smartphone, Sunrise, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useProfile, useUpdateProfile } from '@/hooks/useProfile'
import {
  useDisablePush,
  useEnablePush,
  usePushAvailability,
  usePushDevices,
  useRemoveDevice,
  useSendTestPush,
  useThisDeviceEndpoint,
} from '@/hooks/usePush'
import { pushService } from '@/services/push.service'
import { friendlyMessage } from '@/utils/auth-errors'
import { describeDevice } from '@/utils/push-support'

export function NotificationSettings() {
  const profile = useProfile()
  const updateProfile = useUpdateProfile()
  const [availability, refreshAvailability] = usePushAvailability()
  const devices = usePushDevices()
  const thisEndpoint = useThisDeviceEndpoint()
  const enable = useEnablePush()
  const disable = useDisablePush()
  const removeDevice = useRemoveDevice()
  const sendTest = useSendTestPush()
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const configured = pushService.isConfigured()
  const thisDeviceOn = !!thisEndpoint.data && !!devices.data?.some((d) => d.endpoint === thisEndpoint.data)
  const enabledEverywhere = profile.data?.notifications_enabled ?? true

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setMessage(null)
    try {
      await fn()
      if (ok) setMessage({ tone: 'ok', text: ok })
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error && !('code' in err) ? err.message : friendlyMessage(err) })
    } finally {
      refreshAvailability()
    }
  }

  return (
    <div className="divide-y">
      {/* Global preference */}
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div>
          <p className="text-sm font-medium" id="notif-global-label">
            Reminder notifications
          </p>
          <p className="text-muted-foreground text-xs">Applies to all your devices.</p>
        </div>
        {profile.isPending ? (
          <Skeleton className="h-6 w-10 rounded-full" />
        ) : (
          <Switch
            aria-labelledby="notif-global-label"
            checked={enabledEverywhere}
            disabled={updateProfile.isPending || !profile.data}
            onCheckedChange={(checked) =>
              void run(() => updateProfile.mutateAsync({ notifications_enabled: checked }))
            }
          />
        )}
      </div>

      {/* Morning summary */}
      {profile.data && <MorningSummary key={profile.data.id} run={run} />}

      {/* This device */}
      <div className="flex flex-col gap-3 px-4 py-3 text-sm">
        <p className="font-medium">This device</p>
        {!configured ? (
          <p className="text-muted-foreground">
            Push isn't set up on the server yet (missing VAPID key). See the setup guide in the project README.
          </p>
        ) : availability === 'ios_needs_install' ? (
          <div className="text-muted-foreground flex flex-col gap-2">
            <p>
              On iPhone and iPad, Apple only allows notifications for apps on the Home Screen (iOS 16.4 or later).
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                In Safari, tap Share <Share className="inline size-4 align-text-bottom" aria-label="Share" />
              </li>
              <li>
                Choose <strong className="text-foreground">Add to Home Screen</strong>
              </li>
              <li>Open Taskflow from the Home Screen and come back here</li>
            </ol>
          </div>
        ) : availability === 'unsupported' ? (
          <p className="text-muted-foreground">This browser doesn't support push notifications. Try Chrome, Edge, Firefox or Safari.</p>
        ) : availability === 'denied' ? (
          <p className="text-muted-foreground">
            Notifications are blocked for this site. Allow them in your browser's site settings (or your phone's
            notification settings), then come back.
          </p>
        ) : thisDeviceOn ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground flex items-center gap-2">
              <BellRing className="text-status-completed size-4" aria-hidden /> Notifications are on for this device.
            </p>
            <Button variant="outline" size="sm" disabled={disable.isPending} onClick={() => void run(() => disable.mutateAsync(), 'Notifications turned off on this device.')}>
              {disable.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <BellOff aria-hidden />}
              Turn off
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">Get reminders on this device.</p>
            <Button size="sm" disabled={enable.isPending} onClick={() => void run(() => enable.mutateAsync(), 'Notifications are on for this device.')}>
              {enable.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <BellRing aria-hidden />}
              Turn on
            </Button>
          </div>
        )}
      </div>

      {/* All devices */}
      <div className="flex flex-col gap-2 px-4 py-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="font-medium">Your devices</p>
          {(devices.data?.length ?? 0) > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={sendTest.isPending}
              onClick={() =>
                void run(async () => {
                  const r = await sendTest.mutateAsync()
                  setMessage({
                    tone: r.sent > 0 ? 'ok' : 'error',
                    text:
                      r.sent > 0
                        ? `Test sent to ${r.sent} device${r.sent === 1 ? '' : 's'}.${r.removed ? ` Removed ${r.removed} expired.` : ''}`
                        : 'No device accepted the test. Try turning notifications off and on again.',
                  })
                })
              }
            >
              {sendTest.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              Send test
            </Button>
          )}
        </div>
        {devices.isPending ? (
          <Skeleton className="h-8 w-2/3" />
        ) : devices.isError ? (
          <p className="text-destructive text-xs">{friendlyMessage(devices.error)}</p>
        ) : devices.data.length === 0 ? (
          <p className="text-muted-foreground">No devices are receiving notifications.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {devices.data.map((d) => (
              <li key={d.id} className="flex items-center gap-2">
                <Smartphone className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {describeDevice(d.user_agent)}
                  {d.endpoint === thisEndpoint.data && <span className="text-muted-foreground"> (this device)</span>}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${describeDevice(d.user_agent)}`}
                  disabled={removeDevice.isPending}
                  onClick={() => void run(() => removeDevice.mutateAsync(d.id))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {message && (
        <div className="p-3">
          <Alert variant={message.tone === 'error' ? 'destructive' : 'default'}>
            <AlertDescription>{message.text}</AlertDescription>
          </Alert>
        </div>
      )}
    </div>
  )
}

function MorningSummary({ run }: { run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const profile = useProfile()
  const updateProfile = useUpdateProfile()
  const enabled = profile.data?.daily_summary_enabled ?? false
  const savedTime = (profile.data?.daily_summary_time ?? '07:00').slice(0, 5)
  const [time, setTime] = useState(savedTime)
  const notificationsOn = profile.data?.notifications_enabled ?? true

  const saveTime = () => {
    if (!/^\d{2}:\d{2}$/.test(time)) {
      setTime(savedTime)
      return
    }
    if (time !== savedTime) void run(() => updateProfile.mutateAsync({ daily_summary_time: time }), `Morning summary will arrive at ${time}.`)
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium" id="notif-summary-label">
            <Sunrise className="text-muted-foreground size-4" aria-hidden /> Morning summary
          </p>
          <p className="text-muted-foreground text-xs">
            {notificationsOn
              ? "One notification each day with today's tasks and anything overdue. Skipped when there's nothing."
              : 'Turn on reminder notifications to get this.'}
          </p>
        </div>
        <Switch
          aria-labelledby="notif-summary-label"
          checked={enabled && notificationsOn}
          disabled={updateProfile.isPending || !notificationsOn}
          onCheckedChange={(checked) => void run(() => updateProfile.mutateAsync({ daily_summary_enabled: checked }))}
        />
      </div>
      {enabled && notificationsOn && (
        <div className="flex items-center gap-3 text-sm">
          <label htmlFor="notif-summary-time" className="text-muted-foreground">
            Send at
          </label>
          <Input
            id="notif-summary-time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            onBlur={saveTime}
            onKeyDown={(e) => e.key === 'Enter' && saveTime()}
            className="h-9 w-32"
          />
          <span className="text-muted-foreground text-xs">your time zone</span>
        </div>
      )}
    </div>
  )
}
