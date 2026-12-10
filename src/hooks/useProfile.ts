import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { profileService, type ProfileUpdate } from '@/services/profile.service'
import { useAuth } from './useAuth'

export const profileKeys = {
  mine: (userId: string) => ['profile', userId] as const,
}

export function useProfile() {
  const { user } = useAuth()
  return useQuery({
    queryKey: profileKeys.mine(user?.id ?? 'anonymous'),
    queryFn: () => profileService.getMine(user!.id),
    enabled: !!user,
  })
}

export function useUpdateProfile() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (changes: ProfileUpdate) => {
      if (!user) throw new Error('Not signed in')
      return profileService.updateMine(user.id, changes)
    },
    onSuccess: (profile) => {
      qc.setQueryData(profileKeys.mine(profile.id), profile)
    },
  })
}
