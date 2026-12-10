import type { ReactNode } from 'react'

interface AuthLayoutProps {
  title: string
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
}

/** Shared frame for login, register and password pages. */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 py-10 pt-safe pb-safe">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="size-9 rounded-lg" />
            <span className="text-lg font-semibold tracking-tight">Taskflow</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="text-muted-foreground mt-1.5 text-sm">{description}</p>}
        </div>

        {children}

        {footer && <div className="text-muted-foreground mt-8 text-center text-sm">{footer}</div>}
      </div>
    </div>
  )
}
