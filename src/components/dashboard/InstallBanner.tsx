import { Download, Share, X } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'

const DISMISS_KEY = 'taskflow-install-dismissed'

/** A one-time nudge to install the app (Android/desktop prompt, or iPhone steps). */
export function InstallBanner() {
  const install = useInstallPrompt()
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return true
    }
  })

  if (dismissed || (install.kind !== 'available' && install.kind !== 'ios')) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // ignore
    }
    setDismissed(true)
  }

  return (
    <div className="bg-card relative flex items-start gap-3 rounded-xl border p-4 pr-10">
      <img src="/pwa-192x192.png" alt="" className="size-10 rounded-lg" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">Install Taskflow</p>
        {install.kind === 'available' ? (
          <>
            <p className="text-muted-foreground mt-0.5">Open it like an app and get reminders.</p>
            <Button size="sm" className="mt-3" onClick={() => void install.install()}>
              <Download aria-hidden /> Install
            </Button>
          </>
        ) : (
          <p className="text-muted-foreground mt-0.5">
            In Safari, tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> then{' '}
            <strong className="text-foreground">Add to Home Screen</strong>. Needed for reminders on iPhone.
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismiss}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute top-2 right-2 rounded-md p-1.5 outline-none focus-visible:ring-[3px]"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}
