// Reminder sound settings for this device (localStorage).
// Per device on purpose: songs live on the device, and a laptop and a phone
// may want different sounds.
import { DEFAULT_SOUND, isSoundRef, type SoundRef } from './catalog'

export interface SoundSettings {
  /** play a sound when a reminder fires while the app is open */
  enabled: boolean
  defaultSound: SoundRef
  /** 0..1 */
  volume: number
}

const KEY = 'taskflow-sound-settings'
const DEFAULTS: SoundSettings = { enabled: true, defaultSound: DEFAULT_SOUND, volume: 0.6 }

function read(): SoundSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<SoundSettings> | null
    if (!raw || typeof raw !== 'object') return DEFAULTS
    return {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULTS.enabled,
      defaultSound: isSoundRef(raw.defaultSound) ? raw.defaultSound : DEFAULTS.defaultSound,
      volume: typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : DEFAULTS.volume,
    }
  } catch {
    return DEFAULTS
  }
}

let current: SoundSettings | null = null
const listeners = new Set<() => void>()

export const soundSettings = {
  get(): SoundSettings {
    current ??= read()
    return current
  },
  set(patch: Partial<SoundSettings>) {
    current = { ...soundSettings.get(), ...patch }
    try {
      localStorage.setItem(KEY, JSON.stringify(current))
    } catch {
      // Storage full or blocked: the change still applies until the app reloads.
    }
    for (const l of listeners) l()
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return
      current = read()
      listener()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', onStorage)
    }
  },
}
