// Short, quiet UI sounds in the spirit of iOS system clicks, synthesised with
// the Web Audio API (no audio files, nothing copied from Apple).
//
// iPad Safari only lets audio start inside a user gesture, and a context
// created later (e.g. after `await checkout()`) stays suspended and silent.
// So one shared AudioContext is created and resumed on the first tap, and
// every sound reuses it.

export type UISound = 'tap' | 'add' | 'remove' | 'success' | 'cancel'

const LS_KEY = 'noko_sound_v1'
let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
let master: GainNode | null = null

export function soundEnabled(): boolean {
  if (typeof window === 'undefined') return false
  try { return localStorage.getItem(LS_KEY) !== 'off' } catch { return true }
}

const CHANGE_EVENT = 'noko-sound-change'

export function setSoundEnabled(on: boolean) {
  try { localStorage.setItem(LS_KEY, on ? 'on' : 'off') } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** For useSyncExternalStore: re-render when the setting changes (any tab). */
export function subscribeSound(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** Call from inside a tap handler. Safe to call repeatedly. */
export function unlockAudio() {
  if (typeof window === 'undefined') return
  try {
    if (!ctx) {
      // 'ambient' = behave like iOS UI sounds: obey the silent switch and mix
      // with music rather than pausing it. Safari 16.4+ only; ignored elsewhere.
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'ambient'

      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new AC({ latencyHint: 'interactive' })
      master = ctx.createGain()
      master.gain.value = 0.9
      master.connect(ctx.destination)

      // 40ms of white noise, reused for the click transients
      noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.04), ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {}
}

// A filtered noise burst: the "click" body of a key press.
function click(t: number, freq: number, q: number, level: number, decay: number) {
  if (!ctx || !noise || !master) return
  const src = ctx.createBufferSource()
  src.buffer = noise
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = freq
  bp.Q.value = q
  const g = ctx.createGain()
  g.gain.setValueAtTime(level, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay)
  src.connect(bp).connect(g).connect(master)
  src.start(t)
  src.stop(t + decay + 0.01)
}

// A short pitched blip with a fast attack and exponential tail.
function tone(t: number, from: number, to: number, level: number, dur: number, type: OscillatorType = 'sine') {
  if (!ctx || !master) return
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(level, t + 0.003)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(master)
  o.start(t)
  o.stop(t + dur + 0.01)
}

// A soft bell note: fundamental plus a quieter overtone, longer tail.
function bell(t: number, freq: number, level: number, dur: number) {
  tone(t, freq, freq, level, dur)
  tone(t, freq * 2.01, freq * 2.01, level * 0.25, dur * 0.6)
}

export function playSound(kind: UISound) {
  if (!soundEnabled()) return
  unlockAudio()
  if (!ctx || ctx.state === 'closed') return
  const t = ctx.currentTime + 0.002

  switch (kind) {
    case 'tap':      // keyboard-style tick: crisp, very short, quiet
      click(t, 3800, 1.2, 0.22, 0.018)
      tone(t, 2400, 1800, 0.035, 0.02)
      break
    case 'add':      // a rounder "tock" for putting a drink in the order
      click(t, 2600, 1.5, 0.18, 0.02)
      tone(t, 1250, 820, 0.12, 0.07)
      break
    case 'remove':   // lower, duller tick for minus / clear
      click(t, 1500, 1.4, 0.16, 0.022)
      tone(t, 620, 420, 0.09, 0.07)
      break
    case 'success':  // two-note rising chime when a sale is charged
      bell(t, 1046.5, 0.12, 0.35)          // C6
      bell(t + 0.09, 1568, 0.10, 0.5)      // G6
      break
    case 'cancel':   // two-note falling, softer
      bell(t, 784, 0.09, 0.25)             // G5
      bell(t + 0.08, 523.25, 0.08, 0.35)   // C5
      break
  }
}

/**
 * Plays a sound for every tap on a button or link in the page. A button can
 * pick its sound with data-sound="add|remove|success|cancel|none"; anything
 * else gets the plain tick. Uses `click`, not `pointerdown`, so scrolling the
 * menu with a finger that lands on a button stays silent.
 */
export function installTapSounds(): () => void {
  const onClick = (e: MouseEvent) => {
    const el = (e.target as Element | null)?.closest<HTMLElement>('button, a[href], [role="button"], [data-sound]')
    if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return
    const kind = el.dataset.sound
    if (kind === 'none') { unlockAudio(); return }
    playSound((kind as UISound) || 'tap')
  }
  // Unlock on the very first touch too, so the first sound isn't lost
  const onFirst = () => unlockAudio()
  document.addEventListener('click', onClick, true)
  document.addEventListener('pointerdown', onFirst, { capture: true, once: true })
  return () => {
    document.removeEventListener('click', onClick, true)
    document.removeEventListener('pointerdown', onFirst, true)
  }
}
