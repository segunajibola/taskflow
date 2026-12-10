import { NavLink } from 'react-router'

import { cn } from '@/lib/utils'
import { AddTaskButton } from './AddTaskButton'
import { NAV_ITEMS } from './nav-items'

/** Mobile navigation: 4 tabs with the Add Task button floating in the middle. */
export function BottomNav() {
  const left = NAV_ITEMS.slice(0, 2)
  const right = NAV_ITEMS.slice(2)

  return (
    <nav
      aria-label="Main"
      className="bg-background/90 supports-[backdrop-filter]:bg-background/75 fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur-md md:hidden pb-safe"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-2">
        {left.map((item) => (
          <NavTab key={item.to} {...item} />
        ))}
        <div className="flex justify-center">
          <AddTaskButton variant="fab" className="-translate-y-4" />
        </div>
        {right.map((item) => (
          <NavTab key={item.to} {...item} />
        ))}
      </div>
    </nav>
  )
}

function NavTab({ to, label, icon: Icon }: (typeof NAV_ITEMS)[number]) {
  return (
    <NavLink
      to={to}
      end={to === '/dashboard'}
      className={({ isActive }) =>
        cn(
          'flex h-full flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition-colors',
          'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
          isActive ? 'text-foreground' : 'text-muted-foreground',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden />
          {label}
        </>
      )}
    </NavLink>
  )
}
