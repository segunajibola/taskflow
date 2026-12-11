import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'

import type { SoundRef } from '@/lib/sounds/catalog'
import { player, type PlayResult } from '@/lib/sounds/player'
import { soundSettings, type SoundSettings } from '@/lib/sounds/settings'
import { songStore, type StoredSong } from '@/lib/sounds/song-store'

export function useSoundSettings(): [SoundSettings, (patch: Partial<SoundSettings>) => void] {
  const settings = useSyncExternalStore(soundSettings.subscribe, soundSettings.get)
  return [settings, soundSettings.set]
}

/** Songs on this device; null while loading. */
export function useSongs(): StoredSong[] | null {
  return useSyncExternalStore(songStore.subscribe, songStore.snapshot)
}

export function useSongIds(): ReadonlySet<string> {
  const songs = useSongs()
  return useMemo(() => new Set((songs ?? []).map((s) => s.id)), [songs])
}

export function usePlayerState() {
  return useSyncExternalStore(player.subscribe, player.getState)
}

const PREVIEW_MS = 8000

/** Play/stop a short preview of a sound at the device volume. */
export function useSoundPreview() {
  const state = usePlayerState()
  const [settings] = useSoundSettings()
  const [result, setResult] = useState<PlayResult | null>(null)
  const playing = state?.owner === 'preview' ? state.ref : null

  const toggle = useCallback(
    async (ref: SoundRef) => {
      if (playing === ref) {
        player.stop()
        return
      }
      player.unlock()
      const r = await player.play(ref, { volume: Math.max(settings.volume, 0.05), maxMs: PREVIEW_MS, owner: 'preview' })
      setResult(r)
    },
    [playing, settings.volume],
  )

  return { playing, toggle, failed: result === 'failed' || result === 'blocked' }
}
