import { Loader2, Music, Play, Plus, Square, Trash2, Volume1, Volume2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'

import { SoundPicker } from '@/components/tasks/SoundPicker'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Switch } from '@/components/ui/switch'
import { useSongs, useSoundPreview, useSoundSettings } from '@/hooks/useSounds'
import { useToast } from '@/hooks/useToast'
import { isSoundRef, songIdOf, songRef } from '@/lib/sounds/catalog'
import { canDecodeAudio } from '@/lib/sounds/player'
import { formatSize, MAX_SONGS, songStore, type StoredSong } from '@/lib/sounds/song-store'

/** Settings → Reminder sounds. Everything here is stored on this device only. */
export function ReminderSounds() {
  const [settings, setSettings] = useSoundSettings()
  const songs = useSongs()
  const preview = useSoundPreview()
  const { toast } = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<StoredSong | null>(null)
  const [removePending, setRemovePending] = useState(false)
  const volumeId = useId()

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setAddError(null)
    setAdding(true)
    try {
      if (!(await canDecodeAudio(file))) throw new Error('This device can’t play that file. Try an MP3 or M4A.')
      const song = await songStore.add(file)
      toast({ title: 'Song added', description: `“${song.name}” can now be chosen for reminders.` })
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Couldn’t add that song.')
    } finally {
      setAdding(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const confirmRemove = async () => {
    if (!removing) return
    setRemovePending(true)
    try {
      if (preview.playing === songRef(removing.id)) await preview.toggle(songRef(removing.id))
      await songStore.remove(removing.id)
      if (songIdOf(settings.defaultSound) === removing.id) setSettings({ defaultSound: 'tone:chime' })
      toast({ title: 'Song removed' })
      setRemoving(null)
    } catch {
      toast({ title: 'Couldn’t remove the song', variant: 'error' })
    } finally {
      setRemovePending(false)
    }
  }

  const count = songs?.length ?? 0

  return (
    <div className="divide-y" id="reminder-sounds">
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div>
          <p className="text-sm font-medium" id="sound-enabled-label">
            Play a sound in the app
          </p>
          <p className="text-muted-foreground text-xs">
            When a reminder is due while Taskflow is open on screen. A reminder screen shows either way.
          </p>
        </div>
        <Switch
          aria-labelledby="sound-enabled-label"
          checked={settings.enabled}
          onCheckedChange={(enabled) => setSettings({ enabled })}
        />
      </div>

      <div className="flex flex-col gap-2 px-4 py-3">
        <label htmlFor="sound-default" className="text-sm font-medium">
          Default sound
        </label>
        <SoundPicker
          id="sound-default"
          value={settings.defaultSound}
          allowDefault={false}
          onChange={(v) => isSoundRef(v) && setSettings({ defaultSound: v })}
        />
        <p className="text-muted-foreground text-xs">Used by tasks set to “Default”. You can pick a different sound per task.</p>
      </div>

      <div className="flex flex-col gap-2 px-4 py-3">
        <label htmlFor={volumeId} className="text-sm font-medium">
          Volume
        </label>
        <div className="flex items-center gap-3">
          <Volume1 className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <input
            id={volumeId}
            type="range"
            min={5}
            max={100}
            step={5}
            value={Math.round(settings.volume * 100)}
            onChange={(e) => setSettings({ volume: Number(e.target.value) / 100 })}
            className="accent-primary h-2 flex-1 cursor-pointer"
            aria-valuetext={`${Math.round(settings.volume * 100)} percent`}
          />
          <Volume2 className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">{Math.round(settings.volume * 100)}%</span>
        </div>
        <p className="text-muted-foreground text-xs">Sounds fade in gently and stop by themselves after a minute.</p>
      </div>

      {/* ---------------- Your songs ---------------- */}
      <div className="flex flex-col gap-3 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <Music className="text-muted-foreground size-4" aria-hidden /> Your songs
            </p>
            <p className="text-muted-foreground text-xs">
              Kept on this device only, never uploaded. {count} of {MAX_SONGS}, up to 15 MB each.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={adding || count >= MAX_SONGS || songs === null}
            onClick={() => fileInput.current?.click()}
          >
            {adding ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />} Add song
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="audio/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.webm"
            className="hidden"
            aria-label="Choose a song file"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>

        {addError && (
          <p className="text-destructive text-xs" role="alert">
            {addError}
          </p>
        )}

        {songs && songs.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {songs.map((s) => {
              const ref = songRef(s.id)
              const playing = preview.playing === ref
              return (
                <li key={s.id} className="bg-muted/40 flex items-center gap-2 rounded-lg border px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => void preview.toggle(ref)}
                    aria-label={playing ? `Stop “${s.name}”` : `Play “${s.name}”`}
                    className="hover:bg-accent focus-visible:ring-ring/50 flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px]"
                  >
                    {playing ? <Square className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{s.name}</p>
                    <p className="text-muted-foreground text-xs">{formatSize(s.size)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRemoving(s)}
                    aria-label={`Remove “${s.name}”`}
                    className="text-muted-foreground hover:text-destructive focus-visible:ring-ring/50 flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px]"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="px-4 py-3">
        <p className="text-sm font-medium">When the app is closed</p>
        <p className="text-muted-foreground text-xs">
          Your phone plays its own notification sound; apps can’t choose it. To change it on Android, long-press a
          Taskflow notification, tap the settings icon, then Sound. One sound applies to all Taskflow reminders.
        </p>
      </div>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this song?"
        description={
          removing ? `“${removing.name}” will be deleted from this device. Tasks that use it will play the default sound.` : undefined
        }
        confirmLabel="Remove"
        destructive
        pending={removePending}
        onConfirm={() => void confirmRemove()}
      />
    </div>
  )
}
