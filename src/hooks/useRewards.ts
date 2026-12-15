import { useQuery } from '@tanstack/react-query'

import { rewardsService } from '@/services/rewards.service'
import { useAuth } from './useAuth'

export const rewardsKey = (userId: string) => ['rewards', userId] as const

export function usePoints() {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...rewardsKey(user?.id ?? 'anonymous'), 'totals'],
    queryFn: () => rewardsService.totals(),
    enabled: !!user,
  })
}

export function usePointsHistory(limit = 10) {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...rewardsKey(user?.id ?? 'anonymous'), 'history', limit],
    queryFn: () => rewardsService.history(limit),
    enabled: !!user,
  })
}

export function useBadges() {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...rewardsKey(user?.id ?? 'anonymous'), 'badges'],
    queryFn: () => rewardsService.badges(),
    enabled: !!user,
  })
}
