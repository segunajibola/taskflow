import { CloudUpload, WifiOff } from 'lucide-react'

import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { usePendingChanges } from '@/hooks/useTasks'

const plural = (n: number) => `${n} change${n === 1 ? '' : 's'}`

/** Offline notice, and how many changes are still waiting to sync. */
export function OfflineBanner() {
  const online = useOnlineStatus()
  const pending = usePendingChanges()

  if (online && pending === 0) return null
  return (
    <div
      role="status"
      className="bg-muted text-muted-foreground flex items-center justify-center gap-2 px-4 py-1.5 text-center text-xs"
    >
      {online ? (
        <>
          <CloudUpload className="size-3.5 shrink-0" aria-hidden />
          Syncing {plural(pending)}…
        </>
      ) : (
        <>
          <WifiOff className="size-3.5 shrink-0" aria-hidden />
          {pending > 0
            ? `You're offline. ${plural(pending)} saved on this device; they'll sync when you're back online.`
            : "You're offline. You can keep working; changes will sync when you're back online."}
        </>
      )}
    </div>
  )
}
