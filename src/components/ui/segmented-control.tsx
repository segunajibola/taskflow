import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
}

interface SegmentedControlProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: readonly SegmentOption<T>[]
  label: string
  className?: string
  size?: 'sm' | 'default'
}

/** A row of mutually exclusive choices (accessible radio group). */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  size = 'default',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('bg-muted grid gap-1 rounded-lg p-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map(({ value: v, label: l, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-md text-sm transition-colors',
            'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
            size === 'sm' ? 'h-8' : 'h-9',
            value === v
              ? 'bg-background text-foreground font-medium shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {Icon && <Icon className="size-4" aria-hidden />}
          {l}
        </button>
      ))}
    </div>
  )
}
