import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

import { handlePossibleSessionError } from '@/services/session.service'
import { isSessionError } from '@/utils/auth-errors'

export const queryClient = new QueryClient({
  // Any failed request that means "your login expired" is handled in one place.
  queryCache: new QueryCache({ onError: handlePossibleSessionError }),
  mutationCache: new MutationCache({ onError: handlePossibleSessionError }),
  defaultOptions: {
    queries: {
      // Treat data as fresh for 30s to avoid refetching on every screen change.
      staleTime: 30_000,
      // Re-sync when the app comes back to the foreground (important for PWAs
      // that sit in the background on a phone for hours).
      refetchOnWindowFocus: true,
      retry: (failureCount, error) => {
        // Don't retry permission / expired-session errors; retry network blips.
        const status = (error as { status?: number } | null)?.status
        if (status === 403 || isSessionError(error)) return false
        return failureCount < 2
      },
    },
  },
})
