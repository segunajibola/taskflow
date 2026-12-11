// Built-in reminder tones, generated with the Web Audio API (no audio files).
// Each tone is a short, soft phrase; the player repeats it until stopped.
import type { ToneId } from './catalog'

type Ctx = BaseAudioContext

/** A bell-like note: a sine plus a quieter inharmonic partial, long decay. */
function bell(ctx: Ctx, out: AudioNode, freq: number, at: number, dur: number, level = 1) {
  for (const [ratio, gain] of [
    [1, 0.5],
    [2.76, 0.12],
    [5.4, 0.04],
  ] as const) {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq * ratio
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(gain * level, at + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur / ratio ** 0.5)
    osc.connect(g).connect(out)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  }
}

/** A short wooden "tok": sine with a fast-decaying 4th harmonic. */
function mallet(ctx: Ctx, out: AudioNode, freq: number, at: number, level = 1) {
  for (const [ratio, gain, dur] of [
    [1, 0.55, 0.7],
    [4, 0.12, 0.12],
  ] as const) {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq * ratio
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(gain * level, at + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    osc.connect(g).connect(out)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  }
}

/** A bird-like chirp: a quick pitch glide. */
function chirp(ctx: Ctx, out: AudioNode, from: number, to: number, at: number, dur = 0.09, level = 1) {
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(from, at)
  osc.frequency.exponentialRampToValueAtTime(to, at + dur)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.22 * level, at + dur * 0.3)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  osc.connect(g).connect(out)
  osc.start(at)
  osc.stop(at + dur + 0.02)
}

/** A slow, warm chord that swells in and out. */
function swell(ctx: Ctx, out: AudioNode, freqs: number[], at: number, dur: number) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1400
  filter.connect(out)
  freqs.forEach((freq, i) => {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = i % 2 ? 'sine' : 'triangle'
    osc.frequency.value = freq
    osc.detune.value = (i - 1.5) * 4
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.11, at + dur * 0.45)
    g.gain.linearRampToValueAtTime(0.0001, at + dur)
    osc.connect(g).connect(filter)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  })
}

// Note frequencies (Hz).
const N = {
  C4: 261.63, E4: 329.63, G4: 392, B4: 493.88, D5: 587.33, E5: 659.25,
  G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.51,
}

/**
 * Schedules one phrase of `tone` starting at `at` (AudioContext time) and
 * returns how long it lasts, in seconds, including the pause before it repeats.
 */
export function scheduleTone(ctx: Ctx, out: AudioNode, tone: ToneId, at: number): number {
  switch (tone) {
    case 'chime':
      bell(ctx, out, N.E5, at, 2.2)
      bell(ctx, out, N.B5, at + 0.35, 2.4, 0.8)
      return 3.4
    case 'bells':
      ;[N.C6, N.A5, N.E6, N.G5, N.D6].forEach((f, i) => bell(ctx, out, f, at + [0, 0.45, 0.8, 1.4, 1.9][i]!, 2.6, 0.55))
      return 4.4
    case 'marimba':
      ;[N.G4, N.B4, N.D5, N.G5, N.D5, N.B4].forEach((f, i) => mallet(ctx, out, f, at + i * 0.22))
      return 2.8
    case 'birdsong':
      chirp(ctx, out, 2800, 3600, at)
      chirp(ctx, out, 3000, 4200, at + 0.13)
      chirp(ctx, out, 2600, 3400, at + 0.26)
      chirp(ctx, out, 3600, 2400, at + 1.1, 0.14, 0.8)
      chirp(ctx, out, 3800, 2600, at + 1.3, 0.14, 0.8)
      return 3.2
    case 'calm':
      swell(ctx, out, [N.C4, N.E4, N.G4, N.B4], at, 5)
      return 5.6
  }
}
