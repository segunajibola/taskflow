import { WifiOff } from 'lucide-react'

import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export function OfflineBanner() {
  const online = useOnlineStatus()
  if (online) return null
  return (
    <div
      role="status"
      className="bg-muted text-muted-foreground flex items-center justify-center gap-2 px-4 py-1.5 text-xs"
    >
      <WifiOff className="size-3.5" aria-hidden />
      You're offline. Showing your last synced tasks; changes need a connection.
    </div>
  )
}
