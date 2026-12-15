import { BarChart3, CalendarDays, Home, ListChecks, Settings, Users, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

/** The four main sections (bottom tab bar on mobile). */
export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/progress', label: 'Progress', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
]

/** Desktop sidebar also links straight to the full, searchable list. */
export const SIDEBAR_ITEMS: NavItem[] = [
  NAV_ITEMS[0]!,
  { to: '/tasks', label: 'All tasks', icon: ListChecks },
  ...NAV_ITEMS.slice(1, 3),
  { to: '/people', label: 'People', icon: Users },
  NAV_ITEMS[3]!,
]
