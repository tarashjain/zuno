'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { startWavelengthRound, getWavelengthSecret, revealWavelengthRound, startTeamGuessing, setWavelengthPointer } from '@/app/actions/wavelength'
import { BTN, GameAlert, GameCard, GameHero, StatusBanner } from '@/components/games/GameUI'

type Player = { id: number; guestName: string; scores: { points: number; round: number }[] }
type Session = { id: string; mode: string }
type PublicState = {
  kind: 'wavelength'
  roundKey: string
  spectrum: [string, string]
  psychicId: number
  phase: 'psychic-set' | 'team-guess' | 'revealed'
  clue?: string | null
  pointer?: number | null
  target?: number | null
  teams?: Record<string, 'A' | 'B'>
} | null

// Scoring bands, as radii around the target (matches the physical game's rings).
const BANDS = [
  { radius: 4, points: 4, color: 'bg-emerald-400' },
  { radius: 12, points: 3, color: 'bg-yellow-300' },
  { radius: 25, points: 2, color: 'bg-orange-300' },
]

function clampedRange(center: number, radius: number) {
  const lo = Math.max(0, center - radius)
  const hi = Math.min(100, center + radius)
  return { left: `${lo}%`, width: `${Math.max(0, hi - lo)}%` }
}

export default function WavelengthBoard({
  session,
  players: initialPlayers,
  isHost,
  myPlayerId,
  initialBoardState = null,
}: {
  session: Session
  players: Player[]
  isHost: boolean
  myPlayerId: number | null
  initialBoardState?: PublicState
}) {
  const hydratedState = initialBoardState?.kind === 'wavelength' ? initialBoardState : null
  const { boardState, replaceBoardState, players } = useLiveBoard<PublicState, Player>(session.id, hydratedState, initialPlayers)
  const [secret, setSecret] = useState<{ target: number } | null>(null)
  const [clue, setClue] = useState('')
  const [localPointer, setLocalPointer] = useState(hydratedState?.pointer ?? 50)
  const [peek, setPeek] = useState(false) // local mode: show/hide the secret target on the bar
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const draggingRef = useRef(false)
  const pointerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingPointerRef = useRef<number | null>(null)
  const pointerSeqRef = useRef(0)

  const isLocal = session.mode === 'local'
  const isPsychic = boardState?.psychicId === myPlayerId
  const myTeam = boardState?.teams && myPlayerId ? boardState.teams[String(myPlayerId)] : null
  const psychicTeam = boardState?.teams ? boardState.teams[String(boardState.psychicId)] : null
  const canMovePointer = isLocal || (!!myPlayerId && !isPsychic && myTeam !== null && myTeam === psychicTeam)

  useEffect(() => () => {
    if (pointerTimerRef.current !== null) clearTimeout(pointerTimerRef.current)
  }, [])

  // Reset all per-round local UI state whenever a new round starts.
  useEffect(() => {
    if (pointerTimerRef.current !== null) {
      clearTimeout(pointerTimerRef.current)
      pointerTimerRef.current = null
    }
    pendingPointerRef.current = null
    draggingRef.current = false
    setSecret(null)
    setClue('')
    setPeek(false)
  }, [boardState?.roundKey])

  useEffect(() => {
    if (boardState?.pointer != null && !draggingRef.current && pendingPointerRef.current === null) {
      setLocalPointer(boardState.pointer)
    }
  }, [boardState?.pointer])

  const commitPointer = useCallback(async (v: number) => {
    if (pointerTimerRef.current !== null) {
      clearTimeout(pointerTimerRef.current)
      pointerTimerRef.current = null
    }
    pendingPointerRef.current = null
    const seq = ++pointerSeqRef.current
    try {
      const next = await setWavelengthPointer(session.id, v)
      if (seq === pointerSeqRef.current) replaceBoardState(next)
    } catch (e) {
      if (seq === pointerSeqRef.current) setError(e instanceof Error ? e.message : 'Could not move the pointer')
    }
  }, [replaceBoardState, session.id])

  const schedulePointer = (v: number) => {
    setLocalPointer(v)
    pendingPointerRef.current = v
    if (pointerTimerRef.current !== null) clearTimeout(pointerTimerRef.current)
    pointerTimerRef.current = setTimeout(() => {
      void commitPointer(v)
    }, 200)
  }

  const flushPointer = () => {
    draggingRef.current = false
    if (pendingPointerRef.current !== null) {
      void commitPointer(pendingPointerRef.current)
    }
  }

  const newRound = async () => {
    setLoading(true)
    setError(null)
    try {
      const state = await startWavelengthRound(session.id)
      replaceBoardState(state)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start round')
    } finally { setLoading(false) }
  }

  const revealSecret = async (playerId: number) => {
    try {
      const s = await getWavelengthSecret(session.id, playerId)
      setSecret(s)
      setPeek(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not fetch secret')
    }
  }

  const startGuessing = async () => {
    setLoading(true)
    setError(null)
    try {
      const state = await startTeamGuessing(session.id, clue)
      replaceBoardState(state)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start guessing phase')
    } finally { setLoading(false) }
  }

  const revealResult = async () => {
    setLoading(true)
    setError(null)
    try {
      if (pendingPointerRef.current !== null) {
        await commitPointer(pendingPointerRef.current)
      }
      const res = await revealWavelengthRound(session.id)
      replaceBoardState(res.state)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reveal')
    } finally { setLoading(false) }
  }

  if (!boardState) {
    const notEnoughPlayers = isLocal ? initialPlayers.length < 2 : initialPlayers.length < 4
    return (
      <div className="max-w-md mx-auto">
        <GameHero
          emoji="📡"
          title="Wavelength"
          description="One player is the Psychic. They secretly see a target on the spectrum, give a one-word clue, and their team dials the pointer to match it."
        />

        {notEnoughPlayers && (
          <p className="text-center text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4">
            {isLocal
              ? 'Add at least 2 players so they can be split into two teams.'
              : 'Share-code Wavelength needs at least 4 players, split into two teams.'}
          </p>
        )}

        {isHost ? (
          <button
            onClick={newRound}
            disabled={loading || notEnoughPlayers}
            className={`w-full ${BTN.primary}`}
          >
            {loading ? 'Starting…' : '📡 Start First Round →'}
          </button>
        ) : (
          <p className="text-center py-8 font-bold text-[var(--muted)]">Waiting for the host to start the round…</p>
        )}
        <div className="mt-4"><GameAlert message={error} /></div>
      </div>
    )
  }

  // What target value (if any) should be drawn on the bar right now.
  const showTarget = boardState.phase === 'revealed'
    ? true
    : isLocal
      ? peek && secret !== null
      : isPsychic && secret !== null
  const targetValue = showTarget ? (boardState.phase === 'revealed' ? boardState.target ?? 0 : secret?.target ?? 0) : null

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <StatusBanner
        eyebrow={boardState.phase === 'psychic-set' ? '🎲 Psychic Setting Target' : boardState.phase === 'team-guess' ? '🎯 Team Guessing' : '✓ Revealed'}
        title={`Psychic: ${players.find(p => p.id === boardState.psychicId)?.guestName ?? '—'}`}
        subtitle={psychicTeam ? `Team ${psychicTeam} is guessing this round` : undefined}
      />

      {/* Teams */}
      {boardState.teams && (
        <GameCard className="p-4">
          <div className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2.5">Teams</div>
          <div className="grid grid-cols-2 gap-2">
            {players.map(p => {
              const team = boardState.teams?.[String(p.id)]
              const active = team === psychicTeam
              return (
                <div
                  key={p.id}
                  className={`text-xs font-bold px-3 py-2 rounded-xl border-2 ${active ? 'border-[var(--accent)] bg-[var(--cream)] text-[var(--ink)]' : 'border-[var(--border)] bg-[var(--paper)] text-[var(--muted)]'}`}
                >
                  {p.guestName} <span className="opacity-70">· Team {team ?? '—'}</span>
                </div>
              )
            })}
          </div>
        </GameCard>
      )}

      {/* Spectrum Bar */}
      <GameCard className="p-6">
        <div className="flex justify-between mb-4 text-sm md:text-base font-black">
          <span>{boardState.spectrum[0]}</span>
          <span>{boardState.spectrum[1]}</span>
        </div>

        <div className="relative h-8 mb-4">
          {/* base track */}
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-4 rounded-full bg-[var(--surface2)] border border-[var(--border)]" />

          {/* scoring zones around the target */}
          {targetValue !== null && BANDS.slice().reverse().map(band => (
            <div
              key={band.points}
              className={`absolute top-1/2 -translate-y-1/2 h-4 rounded-full ${band.color}`}
              style={clampedRange(targetValue ?? 0, band.radius)}
            />
          ))}

          {/* exact target marker */}
          {targetValue !== null && (
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-7 bg-[var(--ink)] rounded-full"
              style={{ left: `${targetValue}%` }}
            />
          )}

          {/* pointer marker */}
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 transition-[left] duration-150"
            style={{ left: `${localPointer}%` }}
          >
            <div className="w-5 h-5 rounded-full bg-[var(--accent)] border-2 border-white shadow-md" />
          </div>
        </div>

        {boardState.phase === 'team-guess' && (
          <>
            <input
              type="range"
              min={0}
              max={100}
              value={localPointer}
              disabled={!canMovePointer}
              onPointerDown={() => { draggingRef.current = true }}
              onPointerUp={flushPointer}
              onPointerCancel={flushPointer}
              onKeyUp={flushPointer}
              onBlur={flushPointer}
              onChange={(e) => schedulePointer(Number(e.target.value))}
              className="w-full h-2 accent-[var(--accent)] disabled:opacity-40"
            />
            <div className="text-center mt-2 font-bold tabular-nums">Pointer: {localPointer}</div>
            {!canMovePointer && (
              <p className="text-center text-xs font-bold text-[var(--muted)] mt-1">
                Only Team {psychicTeam ?? '—'} can move the pointer.
              </p>
            )}
          </>
        )}
      </GameCard>

      {/* Phase-specific content */}
      <div className="space-y-4">
        {/* LOCAL: single-screen peek + clue */}
        {isLocal && boardState.phase === 'team-guess' && (
          <GameCard tone="cream" className="space-y-3">
            <div className="font-extrabold text-[var(--ink)]">🕵️ Psychic&rsquo;s turn to set up</div>
            <button
              onClick={() => (peek ? setPeek(false) : revealSecret(boardState.psychicId))}
              className={`w-full ${BTN.dark}`}
            >
              {peek ? '🙈 Hide Target' : '👁️ Peek Target'}
            </button>
            <div>
              <label className="block text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-1.5">Clue (one word)</label>
              <input
                type="text"
                value={clue}
                onChange={(e) => setClue(e.target.value)}
                placeholder="e.g., Lukewarm"
                className="w-full px-3 py-2.5 border-2 border-[var(--border)] bg-white rounded-xl font-bold text-lg text-center outline-none focus:border-[var(--accent)]"
              />
            </div>
          </GameCard>
        )}

        {/* SHARE-CODE: Psychic sets target and clue before revealing to the team */}
        {!isLocal && boardState.phase === 'psychic-set' && isPsychic && (
          <div className="space-y-4">
            <GameCard tone="cream" className="space-y-3">
              <div className="font-black text-lg">🎲 You are the Psychic</div>
              <div className="text-sm font-semibold text-[var(--muted)]">
                Secretly view the target, then give a one-word clue that points to that spot on the spectrum.
              </div>
              <button
                onClick={() => myPlayerId && revealSecret(myPlayerId)}
                disabled={!!secret}
                className={`w-full ${BTN.dark}`}
              >
                {secret ? `Target seen: ${secret.target}` : '👁️ View Secret Target'}
              </button>
            </GameCard>

            <GameCard>
              <label className="block text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">Your clue (one word)</label>
              <input
                type="text"
                value={clue}
                onChange={(e) => setClue(e.target.value)}
                placeholder="e.g., Lukewarm"
                className="w-full px-3 py-2.5 border-2 border-[var(--border)] bg-[var(--paper)] rounded-xl font-bold text-lg text-center outline-none focus:border-[var(--accent)]"
              />
            </GameCard>

            <button
              onClick={startGuessing}
              disabled={!secret || !clue.trim() || loading}
              className={`w-full ${BTN.primary}`}
            >
              {loading ? 'Starting…' : '▶ Give Clue & Start Guessing'}
            </button>
          </div>
        )}

        {!isLocal && boardState.phase === 'psychic-set' && !isPsychic && (
          <GameCard tone="cream" className="text-center font-bold text-[var(--muted)]">
            Waiting for the Psychic to set up the round…
          </GameCard>
        )}

        {!isLocal && boardState.phase === 'team-guess' && boardState.clue && (
          <GameCard className="text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-1">Psychic&rsquo;s Clue</p>
            <p className="text-3xl font-black text-[var(--accent)] break-words">&ldquo;{boardState.clue}&rdquo;</p>
          </GameCard>
        )}

        {!isLocal && boardState.phase === 'team-guess' && !isPsychic && canMovePointer && (
          <GameCard tone="cream">
            <div className="font-black mb-1">🎯 Team {myTeam}, it&rsquo;s your turn!</div>
            <div className="text-sm font-semibold text-[var(--muted)]">Discuss the clue and drag the pointer to where you think the target is.</div>
          </GameCard>
        )}

        {!isLocal && boardState.phase === 'team-guess' && !isPsychic && !canMovePointer && (
          <GameCard tone="cream">
            <div className="font-black">👀 Team {psychicTeam ?? '—'} is discussing their guess…</div>
            <div className="text-sm font-semibold text-[var(--muted)] mt-1">Watch the spectrum dial as they narrow it down.</div>
          </GameCard>
        )}

        {!isLocal && boardState.phase === 'team-guess' && isPsychic && (
          <GameCard tone="cream">
            <div className="font-black">👀 Waiting for your team&rsquo;s guess</div>
            <div className="text-sm font-semibold text-[var(--muted)] mt-1">Keep a straight face while they debate!</div>
          </GameCard>
        )}

        {/* Reveal Phase */}
        {boardState.phase === 'revealed' && (
          <GameCard tone="ink" className="text-center space-y-4">
            <div className="text-4xl">🎉</div>
            <div>
              <div className="text-2xl font-black">Round Complete</div>
              {boardState.clue && (
                <p className="text-sm font-semibold opacity-80 mt-1">Clue: &ldquo;{boardState.clue}&rdquo;</p>
              )}
            </div>
            {boardState.target !== null && boardState.target !== undefined && (
              <div className="grid grid-cols-3 gap-2 bg-white/10 rounded-xl p-3 text-xs font-bold">
                <div><div className="opacity-65 uppercase">Target</div><div className="text-xl font-mono mt-0.5">{boardState.target}</div></div>
                <div><div className="opacity-65 uppercase">Guess</div><div className="text-xl font-mono mt-0.5">{boardState.pointer}</div></div>
                <div><div className="opacity-65 uppercase">Distance</div><div className="text-xl font-mono mt-0.5">{Math.abs((boardState.pointer ?? 50) - boardState.target)}</div></div>
              </div>
            )}
            {isHost && (
              <button
                onClick={newRound}
                disabled={loading}
                className={`w-full ${BTN.primary}`}
              >
                {loading ? 'Starting…' : '▶ Next Round'}
              </button>
            )}
          </GameCard>
        )}
      </div>

      {/* Host reveal control */}
      {isHost && boardState.phase === 'team-guess' && (
        <button
          onClick={revealResult}
          disabled={loading}
          className={`w-full ${BTN.primary}`}
        >
          {loading ? 'Revealing…' : '✓ Reveal Results'}
        </button>
      )}

      <GameAlert message={error} />
    </div>
  )
}
