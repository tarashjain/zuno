'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  continueBollywoodBeats,
  finishBollywoodBeatsSpin,
  getBollywoodBeatsSong,
  recordBollywoodBeatsResult,
  resetBollywoodBeatsGame,
  spinBollywoodBeatsWheel,
  startBollywoodBeatsGame,
  startBollywoodBeatsTimer,
  type BeatsTeam,
  type BollywoodBeatsPublic,
  type BollywoodSongItem,
} from '@/app/actions/bollywood-beats'
import { getSpinRotation, SPIN_DURATION_MS } from '@/lib/bollywood-beats'
import { shuffle } from '@/lib/shuffle'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import BollywoodBeatsWheel from './BollywoodBeatsWheel'
import { BTN, GameAlert, GameHero, GameOverCard } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }

const ERA_META: Record<string, { label: string; color: string; light: string }> = {
  '1950s-80s': { label: '1950s–80s', color: '#a77935', light: '#e8c77e' },
  '1990s':     { label: '1990s',     color: '#87485a', light: '#d99aaa' },
  '2000s':     { label: '2000–2009', color: '#356776', light: '#8bb8c0' },
  '2010s':     { label: '2010–Now',  color: '#3d735b', light: '#91bca0' },
}
const TIMER_SECS = 60

export default function BollywoodBeatsBoard({
  session,
  players: initialPlayers = [],
  isHost = true,
  myPlayerId = null,
  initialBoardState = null,
}: {
  session: Session
  players?: Player[]
  isHost?: boolean
  myPlayerId?: number | null
  initialBoardState?: BollywoodBeatsPublic | null
}) {
  const isLocal = session.mode === 'local'
  const { boardState, replaceBoardState, players } = useLiveBoard<BollywoodBeatsPublic | null, Player>(
    session.id,
    initialBoardState?.kind === 'bollywood-beats' ? initialBoardState : null,
    initialPlayers
  )

  // Local setup form state (used before host starts match)
  const [teamAName, setTeamAName] = useState('Team A')
  const [teamBName, setTeamBName] = useState('Team B')
  const [assignments, setAssignments] = useState<Record<number, BeatsTeam | null>>(() =>
    Object.fromEntries(initialPlayers.map(p => [p.id, null]))
  )
  const [maxRounds, setMaxRounds] = useState('')

  // Active turn UI state
  const [secretSong, setSecretSong] = useState<BollywoodSongItem | null>(null)
  const [cardOpened, setCardOpened] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Wheel animation state (synced to boardState.spin.key across all clients)
  const [spinning, setSpinning] = useState(false)
  const [rotation, setRotation] = useState(0)
  const [spinDuration, setSpinDuration] = useState(SPIN_DURATION_MS)
  const [landedEra, setLandedEra] = useState<string | null>(null)
  const [landedSlot, setLandedSlot] = useState<number | null>(null)
  const lastSpinKeyRef = useRef<string | null>(null)
  const rotationRef = useRef(0)
  const spinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const revealTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingLandingRef = useRef<(() => void) | null>(null)
  const timedOutKeyRef = useRef<string | null>(null)

  const playerNames = useMemo(() => new Map(players.map(p => [p.id, p.guestName])), [players])

  const activeActorId = useMemo(() => {
    if (!boardState) return null
    const list = boardState.currentTeam === 'A' ? boardState.teamOrder.A : boardState.teamOrder.B
    if (list.length === 0) return null
    const idx = boardState.currentTeam === 'A' ? boardState.actorIdxA : boardState.actorIdxB
    return list[idx % list.length]
  }, [boardState])

  const actorName = activeActorId !== null ? (playerNames.get(activeActorId) ?? '—') : '—'
  const isActiveActor = myPlayerId !== null && myPlayerId === activeActorId
  const canControlTurn = isLocal ? isHost : (isActiveActor || isHost)
  const canSeeSong = isLocal ? isHost : isActiveActor

  useEffect(() => () => {
    if (spinTimeoutRef.current !== null) clearTimeout(spinTimeoutRef.current)
    if (revealTimeoutRef.current !== null) clearTimeout(revealTimeoutRef.current)
    pendingLandingRef.current = null
  }, [])

  const finishSpinAnimation = useCallback(() => {
    const land = pendingLandingRef.current
    pendingLandingRef.current = null
    if (spinTimeoutRef.current !== null) {
      clearTimeout(spinTimeoutRef.current)
      spinTimeoutRef.current = null
    }
    land?.()
  }, [])

  // Trigger wheel spin animation whenever a new spin arrives via action or poll
  useEffect(() => {
    const spin = boardState?.spin
    if (!spin) {
      lastSpinKeyRef.current = null
      setSpinning(false)
      setLandedEra(null)
      setLandedSlot(null)
      return
    }
    if (spin.key === lastSpinKeyRef.current) return
    lastSpinKeyRef.current = spin.key

    const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = reducedMotion ? 0 : SPIN_DURATION_MS
    setSpinDuration(duration)
    setSpinning(true)
    setLandedEra(null)
    setLandedSlot(null)

    const nextRot = getSpinRotation(rotationRef.current, spin.slot, spin.jitter)
    rotationRef.current = nextRot
    setRotation(nextRot)

    pendingLandingRef.current = () => {
      setLandedEra(spin.era)
      setLandedSlot(spin.slot)
      revealTimeoutRef.current = setTimeout(() => {
        revealTimeoutRef.current = null
        setSpinning(false)
        if (canControlTurn && boardState?.phase === 'spin') {
          finishBollywoodBeatsSpin(session.id)
            .then(replaceBoardState)
            .catch(() => undefined)
        }
      }, reducedMotion ? 200 : 850)
    }

    if (spinTimeoutRef.current !== null) clearTimeout(spinTimeoutRef.current)
    spinTimeoutRef.current = setTimeout(finishSpinAnimation, duration === 0 ? 0 : duration + 150)
  }, [boardState?.spin, boardState?.phase, canControlTurn, finishSpinAnimation, replaceBoardState, session.id])

  // Reset private song state when leaving reveal/acting
  useEffect(() => {
    if (boardState?.phase !== 'reveal' && boardState?.phase !== 'acting') {
      setSecretSong(null)
      setCardOpened(false)
    }
  }, [boardState?.phase, boardState?.stateKey])

  // Synced 60s countdown tick during acting phase
  useEffect(() => {
    if (boardState?.phase !== 'acting' || !boardState.actingEndsAt) return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(interval)
  }, [boardState?.phase, boardState?.actingEndsAt])

  const timeLeft = boardState?.phase === 'acting' && boardState.actingEndsAt
    ? Math.max(0, Math.ceil((boardState.actingEndsAt - now) / 1000))
    : TIMER_SECS

  // Auto-record missed once timer hits 0 on the controlling device
  useEffect(() => {
    if (boardState?.phase !== 'acting' || timeLeft > 0 || !canControlTurn) return
    if (timedOutKeyRef.current === boardState.stateKey) return
    timedOutKeyRef.current = boardState.stateKey
    recordBollywoodBeatsResult(session.id, false)
      .then(replaceBoardState)
      .catch(() => undefined)
  }, [boardState?.phase, boardState?.stateKey, canControlTurn, replaceBoardState, session.id, timeLeft])

  const run = async (fn: () => Promise<BollywoodBeatsPublic | null>) => {
    setLoading(true)
    setError(null)
    try {
      replaceBoardState(await fn())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  const openSongCard = async () => {
    setLoading(true)
    setError(null)
    try {
      const song = await getBollywoodBeatsSong(session.id)
      setSecretSong(song)
      setCardOpened(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your song.')
    } finally {
      setLoading(false)
    }
  }

  // ─── SETUP ────────────────────────────────────────────────────────────────
  if (!boardState) {
    const teamAPlayers = players.filter(p => assignments[p.id] === 'A')
    const teamBPlayers = players.filter(p => assignments[p.id] === 'B')
    const canStart = teamAPlayers.length > 0 && teamBPlayers.length > 0

    const toggle = (id: number) =>
      setAssignments(prev => ({ ...prev, [id]: prev[id] === 'A' ? 'B' : prev[id] === 'B' ? null : 'A' }))

    const randomize = () => {
      const ids = shuffle(players.map(p => p.id))
      const next: Record<number, BeatsTeam | null> = {}
      ids.forEach((id, i) => { next[id] = i < Math.ceil(ids.length / 2) ? 'A' : 'B' })
      setAssignments(next)
    }

    const handleStart = () => {
      const clean: Record<string, BeatsTeam> = {}
      for (const p of players) {
        if (assignments[p.id]) clean[String(p.id)] = assignments[p.id]!
      }
      void run(() => startBollywoodBeatsGame(session.id, {
        teamAName,
        teamBName,
        assignments: clean,
        maxRounds: parseInt(maxRounds, 10) || 0,
      }))
    }

    return (
      <div className="max-w-lg mx-auto">
        <GameHero
          emoji="🎵"
          title="Bollywood Beats"
          description="Assign players to two teams, spin the era wheel, and act out Bollywood songs without speaking or humming."
        />

        {isHost ? (
          <>
            <div className="grid grid-cols-2 gap-3 mb-5">
              {(['A', 'B'] as BeatsTeam[]).map(t => (
                <div key={t} className="flex items-center gap-2 px-3 py-2 rounded-xl border-2 bg-white"
                  style={{ borderColor: t === 'A' ? '#3b82f6' : '#ec4899' }}>
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ background: t === 'A' ? '#3b82f6' : '#ec4899' }} />
                  <input
                    value={t === 'A' ? teamAName : teamBName}
                    onChange={e => t === 'A' ? setTeamAName(e.target.value) : setTeamBName(e.target.value)}
                    className="font-black bg-transparent outline-none w-full text-sm"
                  />
                </div>
              ))}
            </div>

            {players.length === 0 ? (
              <div className="text-center py-8 text-[var(--muted)] text-sm font-semibold border-2 border-dashed border-[var(--border)] rounded-2xl mb-5">
                No players in the room yet. Add players from the lobby.
              </div>
            ) : (
              <div className="space-y-2 mb-5">
                {players.map(p => {
                  const team = assignments[p.id]
                  const color = team === 'A' ? '#3b82f6' : team === 'B' ? '#ec4899' : undefined
                  const label = team === 'A' ? teamAName : team === 'B' ? teamBName : 'Unassigned'
                  return (
                    <button key={p.id} onClick={() => toggle(p.id)}
                      className="w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 transition-all font-semibold text-sm"
                      style={{ borderColor: color ?? 'var(--border)', background: color ? `${color}18` : 'var(--surface)' }}>
                      <span className="font-bold">{p.guestName}</span>
                      <span className="text-xs font-black px-2.5 py-0.5 rounded-full text-white"
                        style={{ background: color ?? 'var(--muted)' }}>{label}</span>
                    </button>
                  )
                })}
              </div>
            )}

            <button onClick={randomize} disabled={players.length < 2} className={`w-full mb-5 ${BTN.secondary}`}>
              🎲 Randomize Teams
            </button>

            <div className="flex items-center gap-3 mb-5">
              <label className="text-sm font-bold text-[var(--muted)] whitespace-nowrap">Rounds per team</label>
              <input
                type="text" inputMode="numeric" value={maxRounds}
                onChange={e => { if (/^\d*$/.test(e.target.value)) setMaxRounds(e.target.value) }}
                placeholder="∞ (play all cards)"
                className="flex-1 border-2 border-[var(--border)] rounded-xl px-3 py-2 text-sm font-semibold bg-[var(--paper)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <button onClick={handleStart} disabled={loading || !canStart} className={`w-full text-lg py-3.5 ${BTN.primary}`}>
              {loading ? 'Starting…' : 'Start Game →'}
            </button>
            {!canStart && players.length > 0 && (
              <p className="text-center text-xs text-[var(--muted)] mt-2">Assign at least one player to each team to start.</p>
            )}
          </>
        ) : (
          <p className="text-center py-8 font-bold text-[var(--muted)]">Waiting for the host to set teams and start…</p>
        )}
        <div className="mt-4"><GameAlert message={error} /></div>
      </div>
    )
  }

  const teamName = boardState.currentTeam === 'A' ? boardState.teamAName : boardState.teamBName
  const activeEra = landedEra ?? boardState.spin?.era ?? null

  // ─── SPIN ─────────────────────────────────────────────────────────────────
  if (boardState.phase === 'spin') {
    const emptyEra = !spinning && boardState.spin && !boardState.spin.hasSong
    return (
      <div className="flex flex-col items-center gap-5">
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-0.5">{teamName}&rsquo;s turn</p>
          <h2 className="text-2xl font-black">{actorName} is acting</h2>
          <div className="flex gap-6 mt-2 justify-center">
            <span className="text-sm font-bold">🃏 {boardState.teamAName}: <span className="text-[var(--accent)]">{boardState.teamACards}</span></span>
            <span className="text-sm font-bold">🃏 {boardState.teamBName}: <span className="text-[var(--accent)]">{boardState.teamBCards}</span></span>
          </div>
        </div>

        <section className="w-full max-w-md flex flex-col items-center rounded-[2rem] border border-[var(--border)] bg-[#f7f3eb] px-4 py-7 sm:px-8">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#897348]">A spin through the decades</p>
          <BollywoodBeatsWheel
            rotation={rotation}
            duration={spinDuration}
            moving={spinning && landedEra === null}
            selectedSlot={landedSlot}
            onFinish={finishSpinAnimation}
          />
          <div className="min-h-12 flex items-center justify-center text-center" role="status" aria-live="polite">
            {activeEra && ERA_META[activeEra] ? (
              <p className="text-sm font-semibold" style={{ color: ERA_META[activeEra].color }}>
                {ERA_META[activeEra].label}{spinning ? ' · Your era awaits' : emptyEra ? ' · No songs left here. Spin again.' : ' · Your era awaits'}
              </p>
            ) : (
              <p className="text-sm text-[var(--muted)]">{spinning ? 'Finding your next classic…' : 'Four eras. Let chance set the scene.'}</p>
            )}
          </div>
          {canControlTurn ? (
            <button
              onClick={() => void run(() => spinBollywoodBeatsWheel(session.id))}
              disabled={spinning || loading}
              className="w-full rounded-xl bg-[var(--accent)] px-8 py-3.5 text-base font-bold text-white shadow-sm transition-colors hover:bg-[#cf3d17] disabled:cursor-wait disabled:bg-[#c6bca9] disabled:text-[#514938]"
            >
              {spinning ? (landedEra ? 'Era selected' : 'Spinning…') : 'Spin the wheel'}
            </button>
          ) : (
            <p className="text-xs font-bold text-[var(--muted)]">Waiting for {actorName} to spin the wheel…</p>
          )}
        </section>
        <GameAlert message={error} />
      </div>
    )
  }

  // ─── REVEAL ───────────────────────────────────────────────────────────────
  if (boardState.phase === 'reveal') {
    const meta = activeEra ? ERA_META[activeEra] : null
    return (
      <div className="flex flex-col items-center gap-6 text-center max-w-sm mx-auto">
        {meta && (
          <div className="px-4 py-1.5 rounded-full text-sm font-black text-white" style={{ background: meta.color }}>
            {meta.label}
          </div>
        )}

        {canSeeSong ? (
          cardOpened && secretSong ? (
            <>
              <div className="w-full bg-[var(--surface)] border-4 rounded-3xl p-8" style={{ borderColor: meta?.color ?? 'var(--border)' }}>
                <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-3">Your song</p>
                <h2 className="text-3xl font-black leading-tight mb-2">{secretSong.title}</h2>
                <p className="text-[var(--muted)] font-semibold">({secretSong.movie})</p>
              </div>
              <p className="text-sm text-[var(--muted)]">Memorise it, then start when ready. No speaking or humming!</p>
              <button
                onClick={() => void run(() => startBollywoodBeatsTimer(session.id))}
                disabled={loading}
                className={`w-full text-xl py-4 ${BTN.primary}`}
              >
                ▶ Start Timer
              </button>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-black">{isLocal ? `Pass to ${actorName}` : 'Your Song Is Ready'}</h2>
              <p className="text-[var(--muted)]">
                {isLocal
                  ? `Everyone else look away while ${actorName} reads their song.`
                  : 'Tap below to privately view your song card before starting the 60s timer.'}
              </p>
              <button onClick={openSongCard} disabled={loading} className={`w-full text-xl py-4 ${BTN.dark}`}>
                {loading ? 'Loading…' : '👁 Reveal Card'}
              </button>
            </>
          )
        ) : (
          <div className="w-full bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-6 space-y-2">
            <h2 className="text-2xl font-black">{actorName} is checking their song…</h2>
            <p className="text-sm font-semibold text-[var(--muted)]">Get ready to guess as soon as the timer starts!</p>
          </div>
        )}
        <GameAlert message={error} />
      </div>
    )
  }

  // ─── ACTING (60s synced countdown) ────────────────────────────────────────
  if (boardState.phase === 'acting') {
    const pct = timeLeft / TIMER_SECS
    const color = pct > 0.5 ? '#10b981' : pct > 0.25 ? '#f59e0b' : '#ef4444'
    return (
      <div className="flex flex-col items-center gap-7 text-center max-w-md mx-auto">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-1">{teamName} — {actorName} is acting</p>
          {canSeeSong && secretSong && (
            <p className="text-sm font-bold text-[var(--accent)]">🎬 {secretSong.title}</p>
          )}
        </div>
        <div className="relative w-44 h-44">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="45" fill="none" stroke="var(--border)" strokeWidth="8" />
            <circle cx="50" cy="50" r="45" fill="none" stroke={color} strokeWidth="8"
              strokeDasharray={`${2 * Math.PI * 45}`}
              strokeDashoffset={`${2 * Math.PI * 45 * (1 - pct)}`}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 0.3s linear, stroke 0.5s' }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-5xl font-black tabular-nums" style={{ color }}>{timeLeft}</span>
          </div>
        </div>
        {canControlTurn ? (
          <div className="flex gap-3 w-full">
            <button onClick={() => void run(() => recordBollywoodBeatsResult(session.id, true))} disabled={loading} className={`flex-1 py-4 text-lg ${BTN.success}`}>
              ✅ Got It!
            </button>
            <button onClick={() => void run(() => recordBollywoodBeatsResult(session.id, false))} disabled={loading} className={`flex-1 py-4 text-lg ${BTN.danger}`}>
              💀 Missed
            </button>
          </div>
        ) : (
          <p className="text-sm font-bold text-[var(--muted)]">Shout out your guesses before time runs out!</p>
        )}
        <GameAlert message={error} />
      </div>
    )
  }

  // ─── RESULT ───────────────────────────────────────────────────────────────
  if (boardState.phase === 'result') {
    const gotIt = boardState.lastResult?.gotIt ?? false
    return (
      <div className="flex flex-col items-center gap-6 text-center max-w-sm mx-auto">
        <div className="text-6xl">{gotIt ? '🎉' : '😬'}</div>
        <h2 className="text-3xl font-black">{gotIt ? `${teamName} got it!` : 'Missed!'}</h2>
        {boardState.lastResult && (
          <p className="text-[var(--muted)] font-semibold">
            {boardState.lastResult.title} — <em>{boardState.lastResult.movie}</em>
          </p>
        )}
        <div className="flex gap-6 mt-1">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">{boardState.teamAName}</p>
            <p className="text-4xl font-black font-mono text-[var(--accent)]">{boardState.teamACards}</p>
          </div>
          <div className="text-3xl font-black text-[var(--muted)] self-center">vs</div>
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">{boardState.teamBName}</p>
            <p className="text-4xl font-black font-mono text-[var(--accent)]">{boardState.teamBCards}</p>
          </div>
        </div>
        {canControlTurn ? (
          <button onClick={() => void run(() => continueBollywoodBeats(session.id))} disabled={loading} className={`w-full text-lg py-3.5 ${BTN.primary}`}>
            Next Turn →
          </button>
        ) : (
          <p className="text-sm font-bold text-[var(--muted)]">Waiting for the next turn…</p>
        )}
        <GameAlert message={error} />
      </div>
    )
  }

  // ─── GAMEOVER ─────────────────────────────────────────────────────────────
  const winner = boardState.teamACards > boardState.teamBCards
    ? boardState.teamAName
    : boardState.teamBCards > boardState.teamACards
      ? boardState.teamBName
      : null

  return (
    <div className="max-w-md mx-auto">
      <GameOverCard
        emoji={winner ? '🏆' : '🤝'}
        title={winner ? `${winner} wins!` : "It's a tie!"}
      >
        <div className="w-full bg-white/10 rounded-xl divide-y divide-white/10 text-left">
          {[{ name: boardState.teamAName, cards: boardState.teamACards }, { name: boardState.teamBName, cards: boardState.teamBCards }]
            .sort((a, b) => b.cards - a.cards)
            .map((t, i) => (
              <div key={t.name} className="flex items-center justify-between px-5 py-3.5">
                <span className="font-black">{i === 0 && winner ? '🏆 ' : ''}{t.name}</span>
                <span className="text-xl font-mono font-black text-[var(--accent)]">{t.cards} cards</span>
              </div>
            ))}
        </div>
        {isHost && (
          <button onClick={() => void run(() => resetBollywoodBeatsGame(session.id))} disabled={loading} className={`w-full ${BTN.primary}`}>
            Play Again
          </button>
        )}
      </GameOverCard>
    </div>
  )
}
