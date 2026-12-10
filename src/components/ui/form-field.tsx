import type { ReactNode } from 'react'

import { Label } from './label'

interface FormFieldProps {
  id: string
  label: string
  error?: string
  hint?: ReactNode
  /** extra content on the label row, e.g. a "Forgot password?" link */
  labelAction?: ReactNode
  children: ReactNode
}

/**
 * Label + input + hint/error. Give the input `aria-describedby={`${id}-error`}`
 * (when there is an error) so screen readers announce it with the field.
 */
export function FormField({ id, label, error, hint, labelAction, children }: FormFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {labelAction}
      </div>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
