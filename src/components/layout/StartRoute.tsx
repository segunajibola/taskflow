import { lazy, useState } from 'react'
import { Navigate } from 'react-router'

import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { useAuth } from '@/hooks/useAuth'
import { isKnownDevice } from '@/lib/known-device'
import { isStandalone } from '@/utils/platform'
import { decideStart } from '@/utils/route-guards'

const LandingPage = lazy(() => import('@/pages/LandingPage'))

/**
 * "/": first-time visitors see the landing page; everyone else goes straight
 * into the app (dashboard, or log in). See decideStart in utils/route-guards.
 */
export function StartRoute() {
  const auth = useAuth()
  const [knownDevice] = useState(isKnownDevice)
  const [installed] = useState(isStandalone)

  const decision = decideStart({ loading: auth.loading, authenticated: auth.user !== null, knownDevice, installed })
  if (decision.kind === 'wait') return <FullScreenLoader />
  if (decision.kind === 'redirect') return <Navigate to={decision.to} replace />
  return <LandingPage />
}
