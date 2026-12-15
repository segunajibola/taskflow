import { UserRound } from 'lucide-react'

import { useSenderName } from '@/hooks/usePeople'

/** "From Ada" on a task card. Rendered only for tasks someone sent you. */
export function SentByLabel({ sentBy }: { sentBy: string }) {
  const name = useSenderName(sentBy)
  return (
    <span className="flex items-center gap-1">
      <UserRound className="size-3.5" aria-hidden />
      From {name}
    </span>
  )
}
