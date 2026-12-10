import { createContext } from 'react'

export interface NewTaskDefaults {
  /** day key 'YYYY-MM-DD' to pre-fill */
  dueDate?: string
  categoryId?: string
}

export interface TaskUIContextValue {
  openCreate: (defaults?: NewTaskDefaults) => void
  openEdit: (taskId: string) => void
  openDetails: (taskId: string) => void
}

export const TaskUIContext = createContext<TaskUIContextValue | null>(null)
