import { useQuery } from '@tanstack/react-query'

import { adminService } from '@/services/admin.service'
import { useAuth } from './useAuth'

/** Whether the signed-in account can open /admin. Only used to show the link; the server checks again. */
export function useIsAdmin() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['admin', user?.id ?? 'anonymous', 'is-admin'],
    queryFn: () => adminService.isAdmin(),
    enabled: !!user,
    staleTime: 10 * 60_000,
  })
}

export function useAdminStats(enabled: boolean) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['admin', user?.id ?? 'anonymous', 'stats'],
    queryFn: () => adminService.stats(),
    enabled: !!user && enabled,
    staleTime: 60_000,
  })
}
