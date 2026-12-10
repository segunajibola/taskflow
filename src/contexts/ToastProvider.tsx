import { X } from 'lucide-react'
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { ToastContext, type ToastItem, type ToastOptions } from './toast-context'

/** Small, dependency-free toasts (used for "Undo" and save errors). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(1)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id))
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
  }, [])

  const toast = useCallback(
    (options: ToastOptions) => {
      const id = nextId.current++
      // Keep at most 3 on screen.
      setItems((list) => [...list.slice(-2), { ...options, id }])
      timers.current.set(id, setTimeout(() => dismiss(id), options.duration ?? 5000))
    },
    [dismiss],
  )

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.variant === 'error' ? 'alert' : 'status'}
            className={cn(
              'bg-foreground text-background animate-in fade-in slide-in-from-bottom-2 pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl py-2.5 pr-2 pl-4 shadow-lg',
              t.variant === 'error' && 'bg-destructive text-white',
            )}
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              {t.description && <p className="text-xs opacity-80">{t.description}</p>}
            </div>
            {t.action && (
              <button
                type="button"
                className="rounded-md px-2.5 py-1.5 text-sm font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-current focus-visible:outline-none"
                onClick={() => {
                  t.action?.onClick()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              className="rounded-md p-1.5 opacity-70 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-current focus-visible:outline-none"
              onClick={() => dismiss(t.id)}
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
