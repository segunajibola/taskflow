import { Loader2 } from 'lucide-react'
import { Suspense, useEffect, type ReactNode } from 'react'
import { Outlet, useNavigate } from 'react-router'

import { ReminderAlarm } from '@/components/reminders/ReminderAlarm'
import { BadgeWatcher } from '@/components/rewards/BadgeWatcher'
import { TaskUIProvider } from '@/contexts/TaskUIProvider'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { pendingInvite } from '@/services/people.service'
import { BottomNav } from './BottomNav'
import { OfflineBanner } from './OfflineBanner'
import { Sidebar } from './Sidebar'

export function AppShell() {
  return (
    <TaskUIProvider>
      <Shortcuts>
        <div className="flex min-h-dvh">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="pt-safe md:pt-0">
              <OfflineBanner />
            </div>
            {/* Bottom padding leaves room for the mobile tab bar. */}
            <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-28 md:px-8 md:pt-10 md:pb-12">
              <Suspense
                fallback={
                  <div className="flex justify-center py-20" role="status">
                    <Loader2 className="text-muted-foreground size-5 animate-spin" aria-hidden />
                    <span className="sr-only">Loading</span>
                  </div>
                }
              >
                <Outlet />
              </Suspense>
            </main>
          </div>
          <BottomNav />
        </div>
        <PendingInvite />
        <BadgeWatcher />
        {/* Rings with a sound when a reminder is due while the app is open. */}
        <ReminderAlarm />
      </Shortcuts>
    </TaskUIProvider>
  )
}

function Shortcuts({ children }: { children: ReactNode }) {
  useKeyboardShortcuts()
  return children
}

/** An invite link opened before logging in: finish it now they are in. */
function PendingInvite() {
  const navigate = useNavigate()
  useEffect(() => {
    const token = pendingInvite.get()
    if (token) navigate(`/invite/${token}`, { replace: true })
  }, [navigate])
  return null
}
