import { AlertCircle } from 'lucide-react'
import type { ReactNode } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'

/** A form-level error (e.g. "Incorrect email or password"). */
export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <Alert variant="destructive">
      <AlertCircle aria-hidden />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}
