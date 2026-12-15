import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { peopleService, type SendTaskInput } from '@/services/people.service'
import { useAuth } from './useAuth'

export const peopleKeys = {
  connections: (userId: string) => ['people', userId, 'connections'] as const,
  sent: (userId: string) => ['people', userId, 'sent'] as const,
  invites: (userId: string) => ['people', userId, 'invites'] as const,
}

export function useConnections() {
  const { user } = useAuth()
  return useQuery({
    queryKey: peopleKeys.connections(user?.id ?? 'anonymous'),
    queryFn: () => peopleService.connections(),
    enabled: !!user,
    staleTime: 60_000,
  })
}

/** friend id -> display name (for "From Ada" labels). */
export function useConnectionNames(): Map<string, string> {
  const connections = useConnections()
  return new Map((connections.data ?? []).map((c) => [c.friend_id, c.name]))
}

export function useSentTasks() {
  const { user } = useAuth()
  return useQuery({
    queryKey: peopleKeys.sent(user?.id ?? 'anonymous'),
    queryFn: () => peopleService.sentTasks(),
    enabled: !!user,
    refetchInterval: 60_000,
  })
}

function useInvalidatePeople() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['people', user?.id ?? 'anonymous'] })
}

export function useOpenInvites() {
  const { user } = useAuth()
  return useQuery({
    queryKey: peopleKeys.invites(user?.id ?? 'anonymous'),
    queryFn: () => peopleService.openInvites(),
    enabled: !!user,
  })
}

export function useCreateInvite() {
  const invalidate = useInvalidatePeople()
  return useMutation({ mutationFn: () => peopleService.createInvite(), onSuccess: invalidate })
}

export function useCancelInvite() {
  const invalidate = useInvalidatePeople()
  return useMutation({ mutationFn: (token: string) => peopleService.cancelInvite(token), onSettled: invalidate })
}

export function useAcceptInvite() {
  const invalidate = useInvalidatePeople()
  return useMutation({ mutationFn: (token: string) => peopleService.acceptInvite(token), onSuccess: invalidate })
}

export function useSetMuted() {
  const invalidate = useInvalidatePeople()
  return useMutation({
    mutationFn: ({ friendId, muted }: { friendId: string; muted: boolean }) => peopleService.setMuted(friendId, muted),
    onSettled: invalidate,
  })
}

export function useRemoveConnection() {
  const invalidate = useInvalidatePeople()
  return useMutation({ mutationFn: (friendId: string) => peopleService.remove(friendId), onSettled: invalidate })
}

export function useSendTask() {
  const invalidate = useInvalidatePeople()
  return useMutation({ mutationFn: (input: SendTaskInput) => peopleService.sendTask(input), onSuccess: invalidate })
}

export function useNudge() {
  const invalidate = useInvalidatePeople()
  return useMutation({ mutationFn: (taskId: string) => peopleService.nudge(taskId), onSettled: invalidate })
}

/** Name of whoever sent a task ("Ada"), or "someone" if you're no longer connected. */
export function useSenderName(sentBy: string | null): string | null {
  const names = useConnectionNames()
  if (!sentBy) return null
  return names.get(sentBy) ?? 'someone'
}
