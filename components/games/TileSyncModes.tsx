'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  claimRushTarget,
  finishRushMatch,
  resolveDuelRound,
  submitDuelTap,
  submitEchoTap,
  updateHoldPad,
} from '@/app/actions/tilesync'
import {
  getIdentity,
  HOLD_TOTAL_STAGES,
  RUSH_DURATION_MS,
  type HoldPad,
  type TileSyncAssignment,
  type TileSyncPublic,
} from '@/lib/tilesync'

export function playSynthTone(
  freq: number,
  durationMs: number,
  muted: boolean,
  type: OscillatorType = 'sine'
) {
  if (muted || typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.16, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + durationMs / 1000)
    setTimeout(() => void ctx.close().catch(() => undefined), durationMs + 80)
  } catch {
    // Web Audio may be blocked until first user gesture
  }
}

export function pulseVibrate(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern)
    } catch {
      // Ignore on unsupported devices
    }
  }
}

function CountdownOverlay({ secondsLeft }: { secondsLeft: number }) {
  return (
    <div className="min-h-[320px] rounded-3xl bg-[var(--ink)] text-[var(--paper)] border-2 border-[var(--ink)] flex flex-col items-center justify-center p-6 text-center select-none">
      <p className="text-xs font-extrabold uppercase tracking-widest opacity-70 mb-2">
        Place Phones Flat on the Table
      </p>
      <div className="text-7xl font-black text-[var(--accent)] tabular-nums animate-pulse">
        {Math.max(1, secondsLeft)}
      </div>
      <p className="text-sm font-bold opacity-80 mt-3">Hands ready…</p>
    </div>
  )
}

function findAssignment(assignments: TileSyncAssignment[], playerId: number) {
  return assignments.find(a => a.playerId === playerId)
}

/* ─────────────────────────── 1. RUSH MODE ─────────────────────────── */
export function RushSurface({
  sessionId,
  state,
  myPlayerId,
  isHost,
  syncedNow,
  muted,
  onState,
  onError,
}: {
  sessionId: string
  state: TileSyncPublic
  myPlayerId: number | null
  isHost: boolean
  syncedNow: number
  muted: boolean
  onState: (next: TileSyncPublic) => void
  onError: (msg: string) => void
}) {
  const [localClaimed, setLocalClaimed] = useState<Record<number, boolean>>({})
  const [slotPop, setSlotPop] = useState<Record<number, { text: string; bad: boolean; seq: number } | null>>({})
  const [flash, setFlash] = useState<{ text: string; bad: boolean } | null>(null)
  const claimedIdsRef = useRef<Set<number>>(new Set())
  const popSeqRef = useRef(0)
  const finishedRef = useRef(false)

  useEffect(() => {
    setLocalClaimed({})
    setSlotPop({})
    claimedIdsRef.current = new Set()
    finishedRef.current = false
  }, [state.startAtMs])

  const durationMs = state.rushDurationMs ?? RUSH_DURATION_MS
  const elapsedMs = syncedNow - state.startAtMs
  const remainingMs = Math.max(0, durationMs - Math.max(0, elapsedMs))
  const isCountingDown = elapsedMs < 0

  useEffect(() => {
    if (elapsedMs < durationMs || finishedRef.current) return
    finishedRef.current = true
    const delay = isHost ? 100 : 800
    const timer = setTimeout(() => {
      finishRushMatch(sessionId)
        .then(onState)
        .catch(() => undefined)
    }, delay)
    return () => clearTimeout(timer)
  }, [elapsedMs, durationMs, isHost, sessionId, onState])

  const phoneId = myPlayerId ?? state.assignments[0]?.playerId ?? 0
  const activeTargets = useMemo(() => {
    if (elapsedMs < 0) return []
    const claimed = state.rushClaimed ?? {}
    return (state.rushTargets ?? []).filter(t => {
      if (t.phonePlayerId !== phoneId) return false
      if (claimed[String(t.id)] || localClaimed[t.id]) return false
      return elapsedMs >= t.spawnOffsetMs && elapsedMs < t.spawnOffsetMs + t.durationMs
    })
  }, [elapsedMs, state.rushTargets, state.rushClaimed, phoneId, localClaimed])

  if (isCountingDown) {
    return <CountdownOverlay secondsLeft={Math.ceil(-elapsedMs / 1000)} />
  }

  const handleTap = async (targetId: number, slot: number, ownerPlayerId: number, isHazard?: boolean) => {
    // Synchronous guard ensures instant single-fire across pointerdown + click on every mobile browser
    if (claimedIdsRef.current.has(targetId)) return
    claimedIdsRef.current.add(targetId)
    setLocalClaimed(prev => ({ ...prev, [targetId]: true }))

    const owner = findAssignment(state.assignments, ownerPlayerId)
    const idMeta = getIdentity(owner?.identityIndex ?? 0)
    const seq = ++popSeqRef.current
    if (isHazard) {
      playSynthTone(140, 220, muted, 'sawtooth')
      pulseVibrate([60, 40, 60])
      setSlotPop(prev => ({ ...prev, [slot]: { text: '💀 -1', bad: true, seq } }))
      setFlash({ text: '💀 BOMB! -1 pt', bad: true })
    } else {
      playSynthTone(idMeta.freq, 130, muted, 'triangle')
      pulseVibrate(25)
      setSlotPop(prev => ({ ...prev, [slot]: { text: `${idMeta.symbol} +1`, bad: false, seq } }))
      setFlash({ text: `${idMeta.symbol} +1 for ${owner?.guestName ?? idMeta.name}!`, bad: false })
    }
    setTimeout(() => {
      setSlotPop(prev => (prev[slot]?.seq === seq ? { ...prev, [slot]: null } : prev))
    }, 380)
    setTimeout(() => setFlash(null), 650)

    try {
      const updated = await claimRushTarget(sessionId, targetId)
      onState(updated)
    } catch {
      try {
        const retried = await claimRushTarget(sessionId, targetId)
        onState(retried)
      } catch (e) {
        onError(e instanceof Error ? e.message : 'Could not record tap.')
      }
    }
  }

  const secs = Math.ceil(remainingMs / 1000)
  const mins = Math.floor(secs / 60)
  const remSecs = secs % 60

  return (
    <div className="space-y-3 select-none">
      <div className="flex items-center justify-between bg-[var(--ink)] text-[var(--paper)] rounded-2xl px-4 py-3">
        <span className="text-xs font-extrabold uppercase tracking-widest opacity-80">⚡ Rush Mode</span>
        <span className={`text-2xl font-mono font-black tabular-nums ${secs <= 10 ? 'text-red-400 animate-pulse' : 'text-[var(--accent)]'}`}>
          {mins}:{String(remSecs).padStart(2, '0')}
        </span>
      </div>

      {flash && (
        <div
          className={`text-center py-2 px-3 rounded-xl text-sm font-black ${
            flash.bad ? 'bg-red-100 text-red-700 border border-red-300' : 'bg-green-100 text-green-800 border border-green-300'
          }`}
        >
          {flash.text}
        </div>
      )}

      {/* 2 side-by-side Rush tiles (Left & Right) */}
      <div className="grid grid-cols-2 gap-3 min-h-[280px] sm:min-h-[320px]">
        {[0, 1].map(slot => {
          const target = activeTargets.find(t => t.slot === slot)
          const pop = slotPop[slot]
          if (!target) {
            return (
              <div
                key={slot}
                className={`rounded-3xl border-2 border-dashed flex flex-col items-center justify-center min-h-[280px] sm:min-h-[320px] transition-colors ${
                  pop
                    ? pop.bad
                      ? 'border-red-400 bg-red-50'
                      : 'border-emerald-400 bg-emerald-50'
                    : 'border-[var(--border)] bg-[var(--surface2)]/60'
                }`}
              >
                {pop ? (
                  <span
                    className={`text-3xl sm:text-4xl font-black animate-bounce ${
                      pop.bad ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {pop.text}
                  </span>
                ) : (
                  <span className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] opacity-50">
                    Ready
                  </span>
                )}
              </div>
            )
          }
          const owner = findAssignment(state.assignments, target.ownerPlayerId)
          const idMeta = getIdentity(owner?.identityIndex ?? 0)
          const pctLeft = Math.max(
            0,
            Math.min(100, ((target.spawnOffsetMs + target.durationMs - elapsedMs) / target.durationMs) * 100)
          )

          return (
            <button
              key={target.id}
              type="button"
              onPointerDown={e => {
                e.preventDefault()
                void handleTap(target.id, slot, target.ownerPlayerId, target.isHazard)
              }}
              onClick={() => void handleTap(target.id, slot, target.ownerPlayerId, target.isHazard)}
              style={{
                backgroundColor: target.isHazard ? '#111827' : idMeta.bg,
                color: target.isHazard ? '#f87171' : idMeta.text,
                borderColor: target.isHazard ? '#ef4444' : idMeta.ring,
                touchAction: 'manipulation',
              }}
              className="relative overflow-hidden rounded-3xl border-4 min-h-[280px] sm:min-h-[320px] flex flex-col items-center justify-center p-4 shadow-lg active:scale-95 transition-transform select-none cursor-pointer"
            >
              <span className="text-6xl sm:text-7xl leading-none font-black">
                {target.isHazard ? '💀' : idMeta.symbol}
              </span>
              <span className="text-sm font-extrabold uppercase tracking-wider mt-3 truncate max-w-full">
                {target.isHazard ? 'DON’T TAP!' : (owner?.guestName ?? idMeta.name)}
              </span>
              <div className="absolute bottom-0 left-0 right-0 h-2.5 bg-black/25">
                <div className="h-full bg-white/85 transition-none" style={{ width: `${pctLeft}%` }} />
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ─────────────────────────── 2. ECHO MODE ─────────────────────────── */
export function EchoSurface({
  sessionId,
  state,
  myPlayerId,
  syncedNow,
  muted,
  onState,
  onError,
}: {
  sessionId: string
  state: TileSyncPublic
  myPlayerId: number | null
  syncedNow: number
  muted: boolean
  onState: (next: TileSyncPublic) => void
  onError: (msg: string) => void
}) {
  const lastChimedStepRef = useRef<string>('')
  const [tapFlash, setTapFlash] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const phoneId = myPlayerId ?? state.assignments[0]?.playerId ?? 0
  const myAssignment = findAssignment(state.assignments, phoneId)
  const myIdentity = getIdentity(myAssignment?.identityIndex ?? 0)
  const elapsedMs = syncedNow - state.startAtMs
  const inputStartMs = state.echoInputStartMs ?? state.startAtMs + 4000
  const isCountingDown = elapsedMs < 0
  const isWatching = !isCountingDown && syncedNow < inputStartMs

  const activeStep = useMemo(() => {
    if (!isWatching) return null
    return (
      (state.echoSteps ?? []).find(
        s => elapsedMs >= s.litOffsetMs && elapsedMs < s.litOffsetMs + s.durationMs
      ) ?? null
    )
  }, [isWatching, state.echoSteps, elapsedMs])

  const isMyPhoneLit = activeStep?.phonePlayerId === phoneId

  useEffect(() => {
    if (!isMyPhoneLit || !activeStep) return
    const key = `${state.startAtMs}-${activeStep.stepIndex}`
    if (lastChimedStepRef.current === key) return
    lastChimedStepRef.current = key
    playSynthTone(myIdentity.freq, 260, muted, 'sine')
    pulseVibrate(35)
  }, [isMyPhoneLit, activeStep, state.startAtMs, myIdentity.freq, muted])

  if (isCountingDown) {
    return <CountdownOverlay secondsLeft={Math.ceil(-elapsedMs / 1000)} />
  }

  const totalSteps = (state.echoSteps ?? []).length
  const progress = state.echoProgress ?? 0
  const lives = state.echoLives ?? 3

  const handleTap = async () => {
    if (isWatching || submitting) return
    setSubmitting(true)
    setTapFlash(true)
    playSynthTone(myIdentity.freq, 180, muted, 'triangle')
    pulseVibrate(30)
    setTimeout(() => setTapFlash(false), 260)
    try {
      const updated = await submitEchoTap(sessionId, phoneId)
      if ((updated.echoLives ?? lives) < lives) {
        playSynthTone(135, 320, muted, 'sawtooth')
        pulseVibrate([80, 50, 80])
      }
      onState(updated)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not submit tap.')
    } finally {
      setSubmitting(false)
    }
  }

  const lit = isMyPhoneLit || tapFlash

  return (
    <div className="space-y-3 select-none touch-none">
      <div className="flex items-center justify-between bg-[var(--ink)] text-[var(--paper)] rounded-2xl px-4 py-3 text-xs font-extrabold uppercase tracking-widest">
        <span>
          {isWatching ? '👀 Watch the Table…' : `👆 Repeat (${progress} / ${totalSteps})`}
        </span>
        <span>{'❤️'.repeat(lives)}{'🖤'.repeat(Math.max(0, 3 - lives))}</span>
      </div>

      <button
        type="button"
        disabled={isWatching || submitting}
        onPointerDown={() => void handleTap()}
        style={{
          backgroundColor: lit ? myIdentity.bg : '#18181b',
          color: lit ? myIdentity.text : '#e4e4e7',
          borderColor: myIdentity.bg,
          boxShadow: lit ? `0 0 40px ${myIdentity.bg}` : 'none',
        }}
        className="w-full min-h-[340px] rounded-3xl border-4 flex flex-col items-center justify-center p-6 transition-all duration-100 touch-none select-none disabled:cursor-default"
      >
        <span className={`text-7xl font-black transition-transform duration-100 ${lit ? 'scale-125' : 'scale-100 opacity-50'}`}>
          {myIdentity.symbol}
        </span>
        <span className="text-xl font-black mt-4">
          {myAssignment?.guestName ?? myIdentity.name}
        </span>
        <span className="text-xs font-bold uppercase tracking-widest mt-2 opacity-80">
          {isWatching
            ? isMyPhoneLit
              ? '✨ LIGHT UP!'
              : 'Watch which phones glow…'
            : 'Tap when it’s this phone’s turn!'}
        </span>
      </button>
    </div>
  )
}

/* ─────────────────────────── 3. HOLD MODE ─────────────────────────── */
function HoldPadCard({
  pad,
  assignments,
  muted,
  onAction,
}: {
  pad: HoldPad
  assignments: TileSyncAssignment[]
  muted: boolean
  onAction: (padId: string, action: 'holding' | 'completed' | 'released-early') => Promise<void>
}) {
  const [progress, setProgress] = useState(0)
  const [holdingLocal, setHoldingLocal] = useState(false)
  const holdStartRef = useRef<number | null>(null)
  const completedRef = useRef(false)
  const rafRef = useRef<number | null>(null)

  const owner = findAssignment(assignments, pad.ownerPlayerId)
  const idMeta = getIdentity(owner?.identityIndex ?? 0)
  const isCompleted = pad.status === 'completed'

  useEffect(() => {
    if (isCompleted) {
      setProgress(1)
      setHoldingLocal(false)
      completedRef.current = true
    } else {
      completedRef.current = false
    }
  }, [isCompleted, pad.id])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const startHold = () => {
    if (isCompleted || holdingLocal) return
    setHoldingLocal(true)
    holdStartRef.current = Date.now()
    completedRef.current = false
    playSynthTone(idMeta.freq, 120, muted, 'sine')
    pulseVibrate(20)
    void onAction(pad.id, 'holding')

    const tick = () => {
      if (holdStartRef.current === null || completedRef.current) return
      const pct = Math.min(1, (Date.now() - holdStartRef.current) / pad.holdMs)
      setProgress(pct)
      if (pct >= 1) {
        completedRef.current = true
        holdStartRef.current = null
        setHoldingLocal(false)
        playSynthTone(idMeta.freq * 1.5, 220, muted, 'triangle')
        pulseVibrate([40, 30, 60])
        void onAction(pad.id, 'completed')
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  const releaseHold = () => {
    if (!holdingLocal) return
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    const heldFor = holdStartRef.current !== null ? Date.now() - holdStartRef.current : 0
    holdStartRef.current = null
    setHoldingLocal(false)
    if (!completedRef.current) {
      setProgress(0)
      if (heldFor >= 180) {
        playSynthTone(140, 260, muted, 'sawtooth')
        pulseVibrate([80, 40, 80])
        void onAction(pad.id, 'released-early')
      }
    }
  }

  const radius = 56
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - (isCompleted ? 1 : progress))

  return (
    <button
      type="button"
      onPointerDown={startHold}
      onPointerUp={releaseHold}
      onPointerCancel={releaseHold}
      onPointerLeave={releaseHold}
      onContextMenu={e => e.preventDefault()}
      style={{
        backgroundColor: isCompleted ? '#15803d' : holdingLocal ? idMeta.bg : '#18181b',
        borderColor: isCompleted ? '#22c55e' : idMeta.bg,
        color: isCompleted ? '#ffffff' : holdingLocal ? idMeta.text : '#ffffff',
      }}
      className="w-full min-h-[220px] rounded-3xl border-4 flex flex-col items-center justify-center p-5 transition-colors touch-none select-none"
    >
      <div className="relative w-32 h-32 flex items-center justify-center">
        <svg className="w-32 h-32 -rotate-90" viewBox="0 0 132 132">
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="10"
          />
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke={isCompleted ? '#bbf7d0' : '#ffffff'}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span className="absolute text-5xl font-black">
          {isCompleted ? '✓' : idMeta.symbol}
        </span>
      </div>
      <span className="text-base font-black mt-3">
        {owner?.guestName ?? idMeta.name} ({idMeta.name})
      </span>
      <span className="text-xs font-bold uppercase tracking-widest opacity-80 mt-1">
        {isCompleted ? 'Ring Locked!' : holdingLocal ? 'Keep Holding…' : 'Press & Hold Until Full'}
      </span>
    </button>
  )
}

export function HoldSurface({
  sessionId,
  state,
  myPlayerId,
  syncedNow,
  muted,
  onState,
  onError,
}: {
  sessionId: string
  state: TileSyncPublic
  myPlayerId: number | null
  syncedNow: number
  muted: boolean
  onState: (next: TileSyncPublic) => void
  onError: (msg: string) => void
}) {
  const elapsedMs = syncedNow - state.startAtMs
  if (elapsedMs < 0) {
    return <CountdownOverlay secondsLeft={Math.ceil(-elapsedMs / 1000)} />
  }

  const phoneId = myPlayerId ?? state.assignments[0]?.playerId ?? 0
  const allPads = state.holdPads ?? []
  const myPads = allPads.filter(p => p.phonePlayerId === phoneId)
  const lockedCount = allPads.filter(p => p.status === 'completed').length
  const lives = state.holdLives ?? 3

  const handlePadAction = async (
    padId: string,
    action: 'holding' | 'completed' | 'released-early'
  ) => {
    try {
      const updated = await updateHoldPad(sessionId, padId, action)
      onState(updated)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not update hold pad.')
    }
  }

  return (
    <div className="space-y-3 select-none touch-none">
      <div className="flex items-center justify-between bg-[var(--ink)] text-[var(--paper)] rounded-2xl px-4 py-3 text-xs font-extrabold uppercase tracking-widest">
        <span>
          🤝 Stage {state.holdStage ?? state.round} / {HOLD_TOTAL_STAGES} · {lockedCount}/{allPads.length} Locked
        </span>
        <span>{'❤️'.repeat(lives)}{'🖤'.repeat(Math.max(0, 3 - lives))}</span>
      </div>

      <div className={`grid gap-3 ${myPads.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        {myPads.map(pad => (
          <HoldPadCard
            key={pad.id}
            pad={pad}
            assignments={state.assignments}
            muted={muted}
            onAction={handlePadAction}
          />
        ))}
      </div>
    </div>
  )
}

/* ─────────────────────────── 4. DUEL MODE ─────────────────────────── */
export function DuelSurface({
  sessionId,
  state,
  myPlayerId,
  isHost,
  syncedNow,
  muted,
  onState,
  onError,
}: {
  sessionId: string
  state: TileSyncPublic
  myPlayerId: number | null
  isHost: boolean
  syncedNow: number
  muted: boolean
  onState: (next: TileSyncPublic) => void
  onError: (msg: string) => void
}) {
  const [localResult, setLocalResult] = useState<{ sent: boolean; reactionMs: number | null }>({
    sent: false,
    reactionMs: null,
  })
  const goChimedRef = useRef<number>(0)

  useEffect(() => {
    setLocalResult({ sent: false, reactionMs: null })
  }, [state.round, state.startAtMs])

  const goAtMs = state.duelGoAtMs ?? state.startAtMs + 3000
  const isGo = syncedNow >= goAtMs
  const phoneId = myPlayerId ?? state.assignments[0]?.playerId ?? 0
  const myAssignment = findAssignment(state.assignments, phoneId)
  const myIdentity = getIdentity(myAssignment?.identityIndex ?? 0)
  const serverSub = myPlayerId !== null ? state.duelSubmissions?.[String(myPlayerId)] : undefined
  const alreadySubmitted = localResult.sent || Boolean(serverSub)
  const shownReaction = serverSub ? serverSub.reactionMs : localResult.reactionMs

  useEffect(() => {
    if (!isGo || goChimedRef.current === goAtMs) return
    goChimedRef.current = goAtMs
    playSynthTone(880, 180, muted, 'triangle')
    pulseVibrate(40)
  }, [isGo, goAtMs, muted])

  const handleTap = async () => {
    if (alreadySubmitted || myPlayerId === null) return
    const nowSynced = syncedNow
    const reactionMs = nowSynced < goAtMs ? null : Math.max(1, Math.round(nowSynced - goAtMs))
    setLocalResult({ sent: true, reactionMs })

    if (reactionMs === null) {
      playSynthTone(130, 300, muted, 'sawtooth')
      pulseVibrate([100, 40, 100])
    } else {
      playSynthTone(myIdentity.freq * 1.25, 160, muted, 'sine')
      pulseVibrate(30)
    }

    try {
      const updated = await submitDuelTap(sessionId, reactionMs)
      onState(updated)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not submit duel tap.')
    }
  }

  const submittedCount = Object.keys(state.duelSubmissions ?? {}).length
  const totalPlayers = state.assignments.length
  const canHostResolve = isHost && isGo && syncedNow - goAtMs > 3500

  let bg = '#1e293b'
  let fg = '#f8fafc'
  let headline = 'WAIT…'
  let subline = 'Don’t tap until your color flashes!'

  if (alreadySubmitted) {
    if (shownReaction === null) {
      bg = '#991b1b'
      fg = '#ffffff'
      headline = '🚫 FALSE START!'
      subline = 'You tapped before the signal — waiting for others…'
    } else {
      bg = '#15803d'
      fg = '#ffffff'
      headline = `⚡ ${shownReaction} ms`
      subline = `Locked in! (${submittedCount}/${totalPlayers} reacted)`
    }
  } else if (isGo) {
    bg = myIdentity.bg
    fg = myIdentity.text
    headline = 'TAP NOW!'
    subline = `${myIdentity.symbol} React as fast as you can!`
  }

  return (
    <div className="space-y-3 select-none touch-none">
      <div className="flex items-center justify-between bg-[var(--ink)] text-[var(--paper)] rounded-2xl px-4 py-3 text-xs font-extrabold uppercase tracking-widest">
        <span>⚔️ Duel Round {state.round} / 5</span>
        <span>{submittedCount} / {totalPlayers} tapped</span>
      </div>

      <button
        type="button"
        disabled={alreadySubmitted || myPlayerId === null}
        onPointerDown={() => void handleTap()}
        style={{ backgroundColor: bg, color: fg, borderColor: isGo ? myIdentity.ring : '#334155' }}
        className="w-full min-h-[360px] rounded-3xl border-4 flex flex-col items-center justify-center p-6 text-center transition-colors duration-75 touch-none select-none"
      >
        <span className="text-6xl font-black mb-3">
          {alreadySubmitted ? (shownReaction === null ? '🚫' : '⚡') : isGo ? myIdentity.symbol : '⏳'}
        </span>
        <span className="text-4xl sm:text-5xl font-black tracking-tight">{headline}</span>
        <span className="text-sm font-bold opacity-85 mt-3">{subline}</span>
      </button>

      {canHostResolve && (
        <button
          type="button"
          onClick={() => resolveDuelRound(sessionId).then(onState).catch(e => onError(e instanceof Error ? e.message : 'Failed'))}
          className="w-full py-3 bg-[var(--cream)] border-2 border-[var(--border)] rounded-xl font-bold text-sm hover:border-[var(--accent)]"
        >
          Finish Round Now (Skip Slow Taps) →
        </button>
      )}
    </div>
  )
}
