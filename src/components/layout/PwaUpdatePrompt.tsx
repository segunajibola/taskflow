import { useRegisterSW } from 'virtual:pwa-register/react'

import { Button } from '@/components/ui/button'

/**
 * Registers the service worker and shows a small prompt when a new version
 * of the app has been downloaded.
 */
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div
      role="status"
      className="bg-card fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border p-3 pl-4 shadow-lg md:bottom-6"
    >
      <p className="text-sm">A new version is available.</p>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
          Later
        </Button>
        <Button size="sm" onClick={() => void updateServiceWorker(true)}>
          Update
        </Button>
      </div>
    </div>
  )
}
