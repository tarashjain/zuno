let sharedCtx: AudioContext | null = null

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (sharedCtx && sharedCtx.state !== 'closed') return sharedCtx
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return null
  sharedCtx = new AudioCtx()
  return sharedCtx
}

export function unlockHostAudio(): void {
  try {
    const ctx = getSharedAudioContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined)
    }
  } catch {
    // Ignore unsupported audio environments
  }
}

export function playHostTone(
  freq: number,
  durationMs: number,
  muted: boolean,
  type: OscillatorType = 'triangle'
): void {
  if (muted || typeof window === 'undefined') return
  try {
    const ctx = getSharedAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined)
    }
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.22, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + durationMs / 1000)
  } catch {
    // Ignore autoplay or Web Audio restrictions
  }
}
