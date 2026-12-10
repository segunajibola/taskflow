import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { TaskPriority } from '@/types/task'
import { PRIORITY_META } from './task-meta'

interface TaskCheckboxProps {
  checked: boolean
  priority: TaskPriority
  title: string
  disabled?: boolean
  onToggle: () => void
}

/** Round checkbox; the ring colour hints at priority (Things / Todoist style). */
export function TaskCheckbox({ checked, priority, title, disabled, onToggle }: TaskCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? `Mark "${title}" as not done` : `Mark "${title}" as done`}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      // 44px touch target around a 20px circle
      className="group/check -m-3 flex size-11 shrink-0 items-center justify-center rounded-full outline-none disabled:opacity-50"
    >
      <span
        className={cn(
          'flex size-5 items-center justify-center rounded-full border-2 transition-colors',
          'group-focus-visible/check:ring-ring/50 group-focus-visible/check:ring-[3px]',
          checked
            ? 'border-status-completed bg-status-completed text-white'
            : cn(PRIORITY_META[priority].ring, 'group-hover/check:bg-accent'),
        )}
      >
        {checked && <Check className="size-3" strokeWidth={3} aria-hidden />}
      </span>
    </button>
  )
}
