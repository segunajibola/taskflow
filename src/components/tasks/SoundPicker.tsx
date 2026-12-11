import { Music, Play, Square } from 'lucide-react'

import { NativeSelect } from '@/components/ui/native-select'
import { useSongs, useSoundPreview, useSoundSettings } from '@/hooks/useSounds'
import { BUILT_IN_TONES, isSoundRef, resolveSound, songIdOf, soundName, type SoundRef } from '@/lib/sounds/catalog'

interface SoundPickerProps {
  id: string
  /** '' = default sound */
  value: string
  onChange: (value: string) => void
  /** offer "Default (…)" — the device default sound */
  allowDefault?: boolean
}

/** Choose a reminder sound: default, silent, a built-in tone or one of your songs. */
export function SoundPicker({ id, value, onChange, allowDefault = true }: SoundPickerProps) {
  const songs = useSongs() ?? []
  const [settings] = useSoundSettings()
  const preview = useSoundPreview()
  const songIds = new Set(songs.map((s) => s.id))
  const missingSong = songIdOf(value) && !songIds.has(songIdOf(value)!)

  // What the preview button plays for the current choice.
  const effective: SoundRef = resolveSound(isSoundRef(value) ? value : null, settings.defaultSound, songIds)
  const isPlaying = preview.playing === effective

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} className="flex-1">
          {allowDefault && <option value="">Default ({soundName(settings.defaultSound, songs)})</option>}
          <option value="none">Silent</option>
          <optgroup label="Built-in tones">
            {BUILT_IN_TONES.map((t) => (
              <option key={t.id} value={`tone:${t.id}`}>
                {t.name}
              </option>
            ))}
          </optgroup>
          {songs.length > 0 && (
            <optgroup label="Your songs (this device)">
              {songs.map((s) => (
                <option key={s.id} value={`song:${s.id}`}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          )}
          {missingSong && <option value={value}>Song from another device</option>}
        </NativeSelect>
        <button
          type="button"
          onClick={() => void preview.toggle(effective)}
          disabled={effective === 'none'}
          aria-label={isPlaying ? 'Stop preview' : 'Preview sound'}
          title={isPlaying ? 'Stop preview' : 'Preview sound'}
          className="hover:bg-accent focus-visible:ring-ring/50 flex size-10 shrink-0 items-center justify-center rounded-lg border outline-none focus-visible:ring-[3px] disabled:opacity-40"
        >
          {isPlaying ? <Square className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
        </button>
      </div>
      {missingSong && (
        <p className="text-muted-foreground text-xs">
          That song was added on another device. Here, the default sound plays instead.
        </p>
      )}
      {songs.length === 0 && (
        <p className="text-muted-foreground flex items-center gap-1 text-xs">
          <Music className="size-3.5" aria-hidden />
          Add your own songs in Settings → Reminder sounds.
        </p>
      )}
      {preview.failed && (
        <p className="text-destructive text-xs" role="alert">
          Couldn’t play that sound on this device.
        </p>
      )}
    </div>
  )
}
