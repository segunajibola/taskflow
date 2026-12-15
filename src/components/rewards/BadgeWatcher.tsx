import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useAuth } from '@/hooks/useAuth'
import { rewardsKey, useBadges } from '@/hooks/useRewards'
import { useToast } from '@/hooks/useToast'
import { badgeById, newBadges } from '@/lib/rewards/catalog'

const seenKey = (userId: string) => `taskflow-badges-seen:${userId}`

/**
 * Keeps points/badges fresh after tasks change, and shows a message when a
 * new badge is earned. Mounted once in the app shell.
 */
export function BadgeWatcher() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const badges = useBadges()
  const { toast } = useToast()
  const userId = user?.id

  // Points are awarded by the database when a completion reaches it, so
  // refresh shortly after the task list changes.
  useEffect(() => {
    if (!userId) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = qc.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.query.queryKey[0] !== 'tasks') return
      clearTimeout(timer)
      timer = setTimeout(() => void qc.invalidateQueries({ queryKey: rewardsKey(userId) }), 2000)
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [qc, userId])

  const earned = badges.data
  useEffect(() => {
    if (!userId || !earned) return
    const ids = earned.map((b) => b.badge)
    let seen: string[] | null = null
    try {
      const raw = localStorage.getItem(seenKey(userId))
      seen = raw ? (JSON.parse(raw) as string[]) : null
    } catch {
      seen = null
    }
    // First time on this device: remember what's there without a flood of messages.
    if (seen) {
      for (const id of newBadges(ids, seen)) {
        const b = badgeById(id)
        if (b) toast({ title: `🏅 Badge earned: ${b.name}`, description: b.description })
      }
    }
    try {
      localStorage.setItem(seenKey(userId), JSON.stringify(ids))
    } catch {
      // storage blocked: messages may repeat, nothing else breaks
    }
  }, [earned, userId, toast])

  return null
}
