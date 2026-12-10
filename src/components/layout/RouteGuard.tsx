import { Navigate, Outlet, useLocation } from 'react-router'

import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { useAuth } from '@/hooks/useAuth'
import { decideAccess, type RouteAccess } from '@/utils/route-guards'

/**
 * Wraps a group of routes and applies the access rules in utils/route-guards.
 * Signed-out users are sent to /login (remembering where they were going);
 * signed-in users are kept away from the login/register pages.
 */
export function RouteGuard({ access }: { access: RouteAccess }) {
  const auth = useAuth()
  const location = useLocation()
  const returnTo = (location.state as { from?: string } | null)?.from

  const decision = decideAccess(
    access,
    { loading: auth.loading, authenticated: auth.user !== null, isRecovery: auth.isRecovery },
    returnTo,
  )

  if (decision.kind === 'wait') return <FullScreenLoader />
  if (decision.kind === 'redirect') {
    const from = access === 'protected' ? location.pathname + location.search : undefined
    return <Navigate to={decision.to} replace state={from ? { from } : undefined} />
  }
  return <Outlet />
}
