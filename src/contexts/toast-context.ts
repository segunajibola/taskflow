import { createContext } from 'react'

export interface ToastOptions {
  title: string
  description?: string
  variant?: 'default' | 'error'
  /** e.g. { label: 'Undo', onClick } */
  action?: { label: string; onClick: () => void }
  /** ms; default 5000 */
  duration?: number
}

export interface ToastItem extends ToastOptions {
  id: number
}

export interface ToastContextValue {
  toast: (options: ToastOptions) => void
  dismiss: (id: number) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)
