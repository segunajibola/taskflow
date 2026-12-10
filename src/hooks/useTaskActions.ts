import { useCallback } from 'react'

import type { TaskWithReminders } from '@/types/task'
import { REPEAT_LABELS } from '@/components/tasks/task-meta'
import { useSetTaskStatus } from './useTasks'
import { useToast } from './useToast'

/** Complete / reopen with an "Undo" toast. */
export function useToggleComplete() {
  const setStatus = useSetTaskStatus()
  const { toast } = useToast()

  return useCallback(
    (task: TaskWithReminders) => {
      if (task.status === 'completed') {
        setStatus.mutate({ id: task.id, status: 'pending' })
        return
      }
      setStatus.mutate(
        { id: task.id, status: 'completed' },
        {
          onSuccess: () =>
            toast({
              title: 'Completed',
              description:
                task.repeat_rule && task.due_at
                  ? `Next one scheduled (${REPEAT_LABELS[task.repeat_rule as keyof typeof REPEAT_LABELS]?.toLowerCase() ?? 'repeats'})`
                  : undefined,
              action: { label: 'Undo', onClick: () => setStatus.mutate({ id: task.id, status: 'pending' }) },
            }),
        },
      )
    },
    [setStatus, toast],
  )
}
