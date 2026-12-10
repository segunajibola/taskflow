import { NavLink } from 'react-router'

import { cn } from '@/lib/utils'
import { AddTaskButton } from './AddTaskButton'
import { SIDEBAR_ITEMS } from './nav-items'

/** Desktop / tablet navigation. */
export function Sidebar() {
  return (
    <aside className="bg-background sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r px-3 py-5 md:flex">
      <div className="mb-6 flex items-center gap-2 px-2">
        <img src="/favicon.svg" alt="" className="size-7 rounded-md" />
        <span className="text-[15px] font-semibold tracking-tight">Taskflow</span>
      </div>

      <AddTaskButton variant="sidebar" className="mb-4" />

      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {SIDEBAR_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/dashboard'}
            className={({ isActive }) =>
              cn(
                'flex h-9 items-center gap-3 rounded-md px-2.5 text-sm transition-colors',
                'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
                isActive
                  ? 'bg-accent text-accent-foreground font-medium'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
              )
            }
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  )
}
