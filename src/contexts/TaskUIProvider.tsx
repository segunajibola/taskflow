import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'

import { TaskDetailsDialog } from '@/components/tasks/TaskDetailsDialog'
import { TaskFormDialog } from '@/components/tasks/TaskFormDialog'
import { useTasks } from '@/hooks/useTasks'
import { useTimeZone } from '@/hooks/useTimeZone'
import { TaskUIContext, type NewTaskDefaults } from './task-ui-context'

type DialogState =
  | { kind: 'closed' }
  | { kind: 'create'; defaults?: NewTaskDefaults }
  | { kind: 'edit'; taskId: string }
  | { kind: 'details'; taskId: string }

/** Hosts the Add / Edit / Details dialogs so any screen can open them. */
export function TaskUIProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DialogState>({ kind: 'closed' })
  const tasks = useTasks()
  const tz = useTimeZone()
  const [params, setParams] = useSearchParams()

  const openCreate = useCallback((defaults?: NewTaskDefaults) => setState({ kind: 'create', defaults }), [])
  const openEdit = useCallback((taskId: string) => setState({ kind: 'edit', taskId }), [])
  const openDetails = useCallback((taskId: string) => setState({ kind: 'details', taskId }), [])
  const close = useCallback((open: boolean) => {
    if (!open) setState({ kind: 'closed' })
  }, [])

  // Notification taps open /dashboard?task=<id>; ?new=1 opens the Add form
  // (used by the app's home-screen shortcut).
  const linkedTask = params.get('task')
  const wantsNew = params.get('new')
  useEffect(() => {
    if (!linkedTask && !wantsNew) return
    if (linkedTask) {
      // Wait for tasks to load; then open it if it still exists.
      if (tasks.isPending) return
      // Syncing from an external source (the URL a notification opened).
      // oxlint-disable-next-line react/set-state-in-effect
      if (tasks.data?.some((t) => t.id === linkedTask)) openDetails(linkedTask)
    } else {
      // oxlint-disable-next-line react/set-state-in-effect
      openCreate()
    }
    const next = new URLSearchParams(params)
    next.delete('task')
    next.delete('new')
    setParams(next, { replace: true })
  }, [linkedTask, wantsNew, tasks.isPending, tasks.data, params, setParams, openDetails, openCreate])

  const value = useMemo(() => ({ openCreate, openEdit, openDetails }), [openCreate, openEdit, openDetails])

  const selected =
    state.kind === 'edit' || state.kind === 'details'
      ? tasks.data?.find((t) => t.id === state.taskId)
      : undefined

  return (
    <TaskUIContext.Provider value={value}>
      {children}
      <TaskFormDialog
        open={state.kind === 'create' || (state.kind === 'edit' && !!selected)}
        onOpenChange={close}
        task={state.kind === 'edit' ? selected : undefined}
        defaults={state.kind === 'create' ? state.defaults : undefined}
        tz={tz}
      />
      <TaskDetailsDialog
        task={state.kind === 'details' ? selected : undefined}
        open={state.kind === 'details'}
        onOpenChange={close}
        onEdit={openEdit}
        tz={tz}
      />
    </TaskUIContext.Provider>
  )
}
