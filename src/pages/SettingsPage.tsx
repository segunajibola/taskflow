import { BarChart3, Check, ChevronRight, Download, Loader2, LogOut, Monitor, Moon, Share, Sun, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'

import { PageHeader } from '@/components/layout/PageHeader'
import { CalendarSync } from '@/components/settings/CalendarSync'
import { CategoryManager } from '@/components/settings/CategoryManager'
import { NotificationSettings } from '@/components/settings/NotificationSettings'
import { ReminderSounds } from '@/components/settings/ReminderSounds'
import { ProfileForm } from '@/components/settings/ProfileForm'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import type { Theme } from '@/contexts/theme-context'
import { useIsAdmin } from '@/hooks/useAdmin'
import { useAuth } from '@/hooks/useAuth'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { useProfile } from '@/hooks/useProfile'
import { usePendingChanges } from '@/hooks/useTasks'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'
import { friendlyMessage } from '@/utils/auth-errors'

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export default function SettingsPage() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const profile = useProfile()
  const { theme, setTheme } = useTheme()
  const install = useInstallPrompt()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const pendingChanges = usePendingChanges()

  const handleLogout = async () => {
    setSigningOut(true)
    setSignOutError(null)
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (err) {
      setSignOutError(friendlyMessage(err))
      setSigningOut(false)
    }
  }

  return (
    <>
      <PageHeader title="Settings" />

      <div className="flex flex-col gap-8">
        <Section title="Profile">
          {profile.isPending ? (
            <div className="flex flex-col gap-5 p-4" aria-label="Loading profile">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-11 w-full" />
                </div>
              ))}
            </div>
          ) : profile.isError ? (
            <div className="p-2">
              <ErrorState
                title="Couldn't load your profile"
                error={profile.error}
                onRetry={() => void profile.refetch()}
              />
            </div>
          ) : profile.data ? (
            <ProfileForm profile={profile.data} email={user?.email ?? ''} />
          ) : (
            <p className="text-muted-foreground p-4 text-sm">
              Your profile record is missing. Please contact support.
            </p>
          )}
        </Section>

        <Section title="People">
          <Link
            to="/people"
            className="hover:bg-accent focus-visible:ring-ring/50 flex items-center gap-3 rounded-xl px-4 py-3 text-sm outline-none focus-visible:ring-[3px]"
          >
            <Users className="text-muted-foreground size-5 shrink-0" aria-hidden />
            <span className="flex-1">
              <span className="block font-medium">Invite people and send tasks</span>
              <span className="text-muted-foreground block text-xs">Send someone a task, nudge them, see when it’s done</span>
            </span>
            <ChevronRight className="text-muted-foreground size-4" aria-hidden />
          </Link>
        </Section>

        <OwnerSection />

        <Section title="Notifications">
          <NotificationSettings />
        </Section>

        <Section title="Reminder sounds">
          <ReminderSounds />
        </Section>

        <Section title="Calendar">
          <CalendarSync />
        </Section>

        <Section title="Categories">
          <CategoryManager />
        </Section>

        <Section title="Appearance">
          <div className="p-2">
            <div role="radiogroup" aria-label="Theme" className="bg-muted grid grid-cols-3 gap-1 rounded-lg p-1">
              {THEMES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className={cn(
                    'flex h-9 items-center justify-center gap-2 rounded-md text-sm transition-colors',
                    'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
                    theme === value
                      ? 'bg-background text-foreground font-medium shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </Section>

        <Section title="Install app">
          <div className="px-4 py-3 text-sm">
            {install.kind === 'installed' && (
              <p className="flex items-center gap-2">
                <Check className="text-status-completed size-4" aria-hidden />
                Taskflow is installed on this device.
              </p>
            )}
            {install.kind === 'available' && (
              <div className="flex items-center justify-between gap-4">
                <p className="text-muted-foreground">Add Taskflow to your home screen for quick access.</p>
                <Button size="sm" onClick={() => void install.install()}>
                  <Download aria-hidden />
                  Install
                </Button>
              </div>
            )}
            {install.kind === 'ios' && (
              <div className="text-muted-foreground flex flex-col gap-2">
                <p>
                  On iPhone and iPad, install from <strong className="text-foreground">Safari</strong>.
                  You'll need this for reminders: iOS only allows notifications for apps added to the
                  Home Screen.
                </p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    Tap the Share button <Share className="inline size-4 align-text-bottom" aria-label="Share" />
                  </li>
                  <li>Choose <strong className="text-foreground">Add to Home Screen</strong></li>
                  <li>Open Taskflow from your Home Screen</li>
                </ol>
              </div>
            )}
            {install.kind === 'unavailable' && (
              <p className="text-muted-foreground">
                Use your browser's menu and choose "Install app" or "Add to Home screen".
              </p>
            )}
          </div>
        </Section>

        <div className="flex flex-col gap-2">
          <Button variant="outline" onClick={() => void handleLogout()} disabled={signingOut}>
            {signingOut ? <Loader2 className="animate-spin" aria-hidden /> : <LogOut aria-hidden />}
            Log out
          </Button>
          {pendingChanges > 0 && (
            <p className="text-muted-foreground text-xs">
              {pendingChanges} change{pendingChanges === 1 ? " hasn't" : "s haven't"} synced yet. Logging out tries to
              send {pendingChanges === 1 ? 'it' : 'them'} first; if you're offline, {pendingChanges === 1 ? 'it' : 'they'} will be lost.
            </p>
          )}
          {signOutError && <p className="text-destructive text-xs" role="alert">{signOutError}</p>}
        </div>
      </div>
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-muted-foreground mb-2 px-1 text-xs font-medium tracking-wide uppercase">
        {title}
      </h2>
      <div className="bg-card divide-y rounded-xl border">{children}</div>
    </section>
  )
}


/** Only shown to accounts in app_admins. */
function OwnerSection() {
  const isAdmin = useIsAdmin()
  if (!isAdmin.data) return null
  return (
    <Section title="Owner">
      <Link
        to="/admin"
        className="hover:bg-accent focus-visible:ring-ring/50 flex items-center gap-3 rounded-xl px-4 py-3 text-sm outline-none focus-visible:ring-[3px]"
      >
        <BarChart3 className="text-muted-foreground size-5 shrink-0" aria-hidden />
        <span className="flex-1">
          <span className="block font-medium">Usage stats</span>
          <span className="text-muted-foreground block text-xs">Sign-ups, active people and feature use. Only you can see this.</span>
        </span>
        <ChevronRight className="text-muted-foreground size-4" aria-hidden />
      </Link>
    </Section>
  )
}
