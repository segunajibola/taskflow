import { useContext } from 'react'

import { TaskUIContext, type TaskUIContextValue } from '@/contexts/task-ui-context'

export function useTaskUI(): TaskUIContextValue {
  const ctx = useContext(TaskUIContext)
  if (!ctx) throw new Error('useTaskUI must be used inside <TaskUIProvider>')
  return ctx
}
