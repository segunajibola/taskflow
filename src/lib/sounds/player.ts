// Plays reminder sounds in the open app: a built-in tone (Web Audio) or one
// of the user's songs (an <audio> element). Fades in gently, loops until
// stopped, and stops by itself after `maxMs`.
//
// Browsers only allow sound after the user has touched the page at least
// once. Until then play() reports 'blocked' and the reminder screen offers a
// "Play sound" button instead.
import { songIdOf, toneIdOf, type SoundRef } from './catalog'
import { songStore } from './song-store'
import { scheduleTone } from './tones'

export type PlayResult = 'playing' | 'blocked' | 'silent' | 'failed'

export interface PlayerState {
  ref: SoundRef
  /** who started it, e.g. 'alarm' or 'preview' */
  owner: string
}

interface PlayOptions {
  volume: number
  maxMs: number
  owner: string
}

const FADE_IN_S = 2.5
const FADE_OUT_S = 0.4

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

type AudioContextCtor = typeof AudioContext

class SoundPlayer {
  private ctx: AudioContext | null = null
  private stopCurrent: (() => void) | null = null
  private generation = 0
  private state: PlayerState | null = null
  private listeners = new Set<() => void>()

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx
    const Ctor =
      (window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }).AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
    if (!Ctor) return null
    this.ctx = new Ctor()
    return this.ctx
  }

  /** Call from a tap/click/keypress so later sounds are allowed to play. */
  unlock() {
    const ctx = this.context()
    if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): PlayerState | null => this.state

  private setState(state: PlayerState | null) {
    this.state = state
    for (const l of this.listeners) l()
  }

  stop() {
    this.generation++
    this.stopCurrent?.()
    this.stopCurrent = null
    if (this.state) this.setState(null)
  }

  /** Stops only if `owner` started the current sound. */
  stopOwner(owner: string) {
    if (this.state?.owner === owner) this.stop()
  }

  async play(ref: SoundRef, opts: PlayOptions): Promise<PlayResult> {
    this.stop()
    const gen = this.generation
    if (ref === 'none' || opts.volume <= 0) return 'silent'

    const tone = toneIdOf(ref)
    let stopper: (() => void) | null = null
    let result: PlayResult
    if (tone) {
      ;[result, stopper] = await this.startTone(tone, opts.volume, gen)
    } else if (songIdOf(ref)) {
      ;[result, stopper] = await this.startSong(songIdOf(ref)!, opts.volume, gen)
    } else {
      return 'failed'
    }
    if (result !== 'playing' || !stopper) return result

    const limit = setTimeout(() => {
      if (this.generation === gen) this.stop()
    }, opts.maxMs)
    this.stopCurrent = () => {
      clearTimeout(limit)
      stopper()
    }
    this.setState({ ref, owner: opts.owner })
    return 'playing'
  }

  private async startTone(
    tone: NonNullable<ReturnType<typeof toneIdOf>>,
    volume: number,
    gen: number,
  ): Promise<[PlayResult, (() => void) | null]> {
    const ctx = this.context()
    if (!ctx) return ['failed', null]
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => undefined), sleep(400)])
    if (gen !== this.generation) return ['silent', null]
    if (ctx.state !== 'running') return ['blocked', null]

    const master = ctx.createGain()
    const now = ctx.currentTime
    master.gain.setValueAtTime(0.0001, now)
    master.gain.linearRampToValueAtTime(Math.max(0.0001, volume * 0.6), now + FADE_IN_S)
    master.connect(ctx.destination)

    // Schedule phrases a little ahead so timing stays smooth.
    let next = now + 0.05
    let timer: ReturnType<typeof setTimeout> | undefined
    const pump = () => {
      while (next < ctx.currentTime + 1) next += scheduleTone(ctx, master, tone, next)
      timer = setTimeout(pump, 250)
    }
    pump()

    return [
      'playing',
      () => {
        clearTimeout(timer)
        const t = ctx.currentTime
        master.gain.cancelScheduledValues(t)
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t)
        master.gain.linearRampToValueAtTime(0.0001, t + FADE_OUT_S)
        setTimeout(() => master.disconnect(), FADE_OUT_S * 1000 + 200)
      },
    ]
  }

  private async startSong(id: string, volume: number, gen: number): Promise<[PlayResult, (() => void) | null]> {
    const blob = await songStore.getBlob(id)
    if (!blob) return ['failed', null]
    if (gen !== this.generation) return ['silent', null]

    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    audio.loop = true
    audio.volume = 0
    try {
      await audio.play()
    } catch (err) {
      URL.revokeObjectURL(url)
      return [(err as { name?: string } | null)?.name === 'NotAllowedError' ? 'blocked' : 'failed', null]
    }
    if (gen !== this.generation) {
      audio.pause()
      URL.revokeObjectURL(url)
      return ['silent', null]
    }

    const target = Math.min(1, Math.max(0, volume))
    const started = performance.now()
    const fade = setInterval(() => {
      const p = Math.min(1, (performance.now() - started) / (FADE_IN_S * 1000))
      audio.volume = target * p
      if (p >= 1) clearInterval(fade)
    }, 100)

    return [
      'playing',
      () => {
        clearInterval(fade)
        const from = audio.volume
        const t0 = performance.now()
        const out = setInterval(() => {
          const p = Math.min(1, (performance.now() - t0) / (FADE_OUT_S * 1000))
          audio.volume = from * (1 - p)
          if (p >= 1) {
            clearInterval(out)
            audio.pause()
            audio.removeAttribute('src')
            URL.revokeObjectURL(url)
          }
        }, 50)
      },
    ]
  }
}

export const player = new SoundPlayer()

/** Whether this browser can actually decode `blob` (checked before saving a song). */
export function canDecodeAudio(blob: Blob, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const audio = new Audio()
    audio.preload = 'metadata'
    const done = (ok: boolean) => {
      clearTimeout(timer)
      audio.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(ok)
    }
    // Some phones never report metadata for local files; don't block on that.
    const timer = setTimeout(() => done(true), timeoutMs)
    audio.onloadedmetadata = () => done(true)
    audio.onerror = () => done(false)
    audio.src = url
  })
}
