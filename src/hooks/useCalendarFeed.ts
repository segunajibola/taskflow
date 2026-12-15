import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { calendarService } from '@/services/calendar.service'
import { useAuth } from './useAuth'

const feedKey = (userId: string) => ['calendar-feed', userId] as const

export function useCalendarFeed() {
  const { user } = useAuth()
  return useQuery({
    queryKey: feedKey(user?.id ?? 'anonymous'),
    queryFn: () => calendarService.getMine(),
    enabled: !!user,
  })
}

export function useResetCalendarFeed() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => calendarService.reset(),
    onSettled: () => qc.invalidateQueries({ queryKey: feedKey(user?.id ?? 'anonymous') }),
  })
}

export function useDisableCalendarFeed() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => calendarService.disable(),
    onSuccess: () => qc.setQueryData(feedKey(user?.id ?? 'anonymous'), null),
    onSettled: () => qc.invalidateQueries({ queryKey: feedKey(user?.id ?? 'anonymous') }),
  })
}
