import { useEffect, useState } from 'react'

import { isIos, isStandalone } from '@/utils/platform'

// Chrome/Edge/Android fire this event when the app can be installed.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallState =
  | { kind: 'installed' }
  | { kind: 'ios' } // must use Share -> Add to Home Screen manually
  | { kind: 'available'; install: () => Promise<void> }
  | { kind: 'unavailable' } // browser doesn't offer it (or already dismissed)

export function useInstallPrompt(): InstallState {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(isStandalone)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return { kind: 'installed' }
  if (isIos()) return { kind: 'ios' }
  if (deferred) {
    return {
      kind: 'available',
      install: async () => {
        await deferred.prompt()
        await deferred.userChoice
        setDeferred(null)
      },
    }
  }
  return { kind: 'unavailable' }
}
