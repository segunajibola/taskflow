import { createContext } from 'react'

import type { RepeatRule, TaskPriority } from '@/types/task'

export interface NewTaskDefaults {
  title?: string
  /** day key 'YYYY-MM-DD' to pre-fill */
  dueDate?: string
  /** 'HH:mm' */
  dueTime?: string
  repeatRule?: RepeatRule
  priority?: TaskPriority
  categoryId?: string
  /** a category to create on save (typed as #name in quick add) */
  newCategoryName?: string
}

export interface TaskUIContextValue {
  openCreate: (defaults?: NewTaskDefaults) => void
  openEdit: (taskId: string) => void
  openDetails: (taskId: string) => void
}

export const TaskUIContext = createContext<TaskUIContextValue | null>(null)
