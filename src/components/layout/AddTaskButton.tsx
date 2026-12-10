import { Plus } from 'lucide-react'

import { useTaskUI } from '@/hooks/useTaskUI'
import { cn } from '@/lib/utils'

interface AddTaskButtonProps {
  variant: 'fab' | 'sidebar'
  className?: string
}

/** The main "Add task" action (floating on mobile, in the sidebar on desktop). */
export function AddTaskButton({ variant, className }: AddTaskButtonProps) {
  const { openCreate } = useTaskUI()

  if (variant === 'fab') {
    return (
      <button
        type="button"
        onClick={() => openCreate()}
        aria-label="Add task"
        className={cn(
          'bg-primary text-primary-foreground flex size-14 items-center justify-center rounded-full shadow-lg shadow-black/15 transition-transform active:scale-95',
          'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
          className,
        )}
      >
        <Plus className="size-6" strokeWidth={2.25} aria-hidden />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => openCreate()}
      className={cn(
        'bg-primary text-primary-foreground hover:bg-primary/90 flex h-10 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors',
        'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
        className,
      )}
    >
      <Plus className="size-4" strokeWidth={2.25} aria-hidden />
      Add task
      <kbd className="ml-auto rounded border border-current/30 px-1.5 text-[10px] font-normal opacity-70">N</kbd>
    </button>
  )
}
