import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { pushService } from '@/services/push.service'
import { pushAvailability, type PushAvailability } from '@/utils/push-support'
import { useAuth } from './useAuth'

export const pushKeys = {
  devices: (userId: string) => ['push-devices', userId] as const,
  thisDevice: (userId: string) => ['push-this-device', userId] as const,
}

export function usePushDevices() {
  const { user } = useAuth()
  return useQuery({
    queryKey: pushKeys.devices(user?.id ?? 'anonymous'),
    queryFn: pushService.listDevices,
    enabled: !!user,
  })
}

/** Endpoint of this browser's subscription (null if not subscribed). */
export function useThisDeviceEndpoint() {
  const { user } = useAuth()
  return useQuery({
    queryKey: pushKeys.thisDevice(user?.id ?? 'anonymous'),
    queryFn: async () => (await pushService.currentSubscription())?.endpoint ?? null,
    enabled: !!user && 'serviceWorker' in navigator,
  })
}

export function usePushAvailability(): [PushAvailability, () => void] {
  const [state, setState] = useState<PushAvailability>(pushAvailability)
  const refresh = useCallback(() => setState(pushAvailability()), [])
  useEffect(() => {
    // Permission can change in browser settings while the app is open.
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])
  return [state, refresh]
}

function useInvalidatePush() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const uid = user?.id ?? 'anonymous'
  return () => {
    void qc.invalidateQueries({ queryKey: pushKeys.devices(uid) })
    void qc.invalidateQueries({ queryKey: pushKeys.thisDevice(uid) })
  }
}

export function useEnablePush() {
  const invalidate = useInvalidatePush()
  return useMutation({ mutationFn: () => pushService.enableOnThisDevice(), onSettled: invalidate })
}

export function useDisablePush() {
  const invalidate = useInvalidatePush()
  return useMutation({ mutationFn: () => pushService.disableOnThisDevice(), onSettled: invalidate })
}

export function useRemoveDevice() {
  const invalidate = useInvalidatePush()
  return useMutation({ mutationFn: (id: string) => pushService.removeDevice(id), onSettled: invalidate })
}

export function useSendTestPush() {
  const invalidate = useInvalidatePush()
  return useMutation({ mutationFn: () => pushService.sendTest(), onSettled: invalidate })
}
