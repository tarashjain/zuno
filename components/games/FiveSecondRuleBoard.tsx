'use client'
import { useEffect, useMemo, useState } from 'react'
import { submitScore } from '@/app/actions/score'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { BTN, GameCard, ScoreStrip, StatusBanner } from '@/components/games/GameUI'

type Word = { id: number; word: string }
type ScoreEntry = { points: number; round: number; notes?: string | null }
type Player = { id: number; guestName: string; scores: ScoreEntry[] }
type Session = { id: string }

type Phase = 'idle' | 'countdown' | 'result'
type FiveSecondState = {
  currentPlayerIndex: number
  round: number
  phase: Phase
  phraseId: number | null
  roundStartedAt: number | null // Date.now() ms when the countdown began — shared so every device's timer stays in sync
}

const ROUND_SECONDS = 5

const DEFAULT_STATE: FiveSecondState = {
  currentPlayerIndex: 0,
  round: 1,
  phase: 'idle',
  phraseId: null,
  roundStartedAt: null,
}

export default function FiveSecondRuleBoard({
  session,
  players: initialPlayers,
  words,
  initialBoardState,
}: {
  session: Session
  players: Player[]
  words: Word[]
  initialBoardState?: FiveSecondState | null
}) {
  const hydratedState: FiveSecondState = initialBoardState && typeof initialBoardState === 'object' && 'round' in initialBoardState && 'phase' in initialBoardState
    ? initialBoardState
    : DEFAULT_STATE
  const { boardState, setBoardState, players, setPlayers } = useLiveBoard<FiveSecondState, Player>(
    session.id,
    hydratedState,
    initialPlayers
  )
  const [saving, setSaving] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const wordsById = useMemo(() => new Map(words.map(w => [w.id, w])), [words])
  const totalsById = useMemo(
    () => new Map(players.map(p => [p.id, p.scores.reduce((s, x) => s + x.points, 0)])),
    [players]
  )

  const currentPlayer = players[boardState.currentPlayerIndex] ?? players[0]
  const phrase = boardState.phraseId !== null ? wordsById.get(boardState.phraseId) ?? null : null

  // Tick locally while a round is counting down so every device's clock stays smooth,
  // but the countdown's origin (roundStartedAt) is shared, so everyone sees the same time left.
  useEffect(() => {
    if (boardState.phase !== 'countdown') return
    const interval = setInterval(() => setNow(Date.now()), 50)
    return () => clearInterval(interval)
  }, [boardState.phase])

  const elapsed = boardState.roundStartedAt ? (now - boardState.roundStartedAt) / 1000 : 0
  const timeLeft = Math.max(0, ROUND_SECONDS - elapsed)
  const effectivePhase: Phase = boardState.phase === 'countdown' && elapsed >= ROUND_SECONDS ? 'result' : boardState.phase

  const startRound = () => {
    if (words.length === 0 || !currentPlayer) return
    const next = words[Math.floor(Math.random() * words.length)]
    setBoardState({
      ...boardState,
      phase: 'countdown',
      phraseId: next.id,
      roundStartedAt: Date.now(),
    })
  }

  const scoreRound = async (madeIt: boolean) => {
    if (!currentPlayer || !phrase || saving) return
    setSaving(true)
    const points = madeIt ? 1 : 0
    const notes = `"${phrase.word}" — ${madeIt ? 'named 3 in time' : 'ran out of time'}`

    try {
      await submitScore(session.id, currentPlayer.id, points, boardState.round, notes)

      setPlayers(prev =>
        prev.map(p => (p.id === currentPlayer.id ? { ...p, scores: [...p.scores, { points, round: boardState.round, notes }] } : p))
      )
      setBoardState({
        currentPlayerIndex: (boardState.currentPlayerIndex + 1) % players.length,
        round: boardState.round + 1,
        phase: 'idle',
        phraseId: null,
        roundStartedAt: null,
      })
    } finally {
      setSaving(false)
    }
  }

  if (players.length === 0) {
    return (
      <div className="text-center py-16 bg-white border-2 border-[var(--border)] rounded-xl">
        <div className="text-4xl mb-3">⏱️</div>
        <p className="font-bold text-[var(--muted)]">No players joined yet.</p>
      </div>
    )
  }

  if (words.length === 0) {
    return (
      <div className="text-center py-16 bg-white border-2 border-[var(--border)] rounded-xl">
        <div className="text-4xl mb-3">⏱️</div>
        <p className="font-bold text-[var(--muted)]">No category cards seeded for this game yet.</p>
      </div>
    )
  }

  const pct = (timeLeft / ROUND_SECONDS) * 100

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <StatusBanner
        eyebrow={`⏱️ Round ${boardState.round} · General`}
        title={`Hot Seat: ${currentPlayer?.guestName ?? '—'}`}
        subtitle="Name 3 things in the category before the 5-second timer runs out."
      />

      {effectivePhase === 'idle' && (
        <button
          onClick={startRound}
          disabled={saving}
          className={`w-full text-lg py-4 ${BTN.primary}`}
        >
          ⏱️ Start — {currentPlayer?.guestName} is up
        </button>
      )}

      {effectivePhase === 'countdown' && phrase && (
        <div className="space-y-4">
          <GameCard tone="ink" className="p-6 text-center">
            <p className="text-xs font-bold uppercase tracking-widest opacity-60 mb-3">Name 3…</p>
            <p className="text-2xl font-extrabold mb-6">{phrase.word}</p>
            <div className="text-5xl font-mono font-black tabular-nums mb-4">{timeLeft.toFixed(1)}s</div>
            <div className="w-full h-3 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-[width] duration-75 ease-linear"
                style={{ width: `${pct}%` }}
              />
            </div>
          </GameCard>
          <div className="flex gap-3">
            <button onClick={() => scoreRound(true)} disabled={saving} className={`flex-1 ${BTN.success}`}>
              ✅ Got it (+1)
            </button>
            <button onClick={() => scoreRound(false)} disabled={saving} className={`flex-1 ${BTN.danger}`}>
              ❌ Missed
            </button>
          </div>
        </div>
      )}

      {effectivePhase === 'result' && phrase && (
        <div className="space-y-4">
          <GameCard className="text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-2">Time&rsquo;s up!</p>
            <p className="text-xl font-extrabold mb-1">{phrase.word}</p>
            <p className="text-sm text-[var(--muted)] font-semibold">
              Did {currentPlayer?.guestName} name 3 before time ran out?
            </p>
          </GameCard>
          <div className="flex gap-3">
            <button onClick={() => scoreRound(true)} disabled={saving} className={`flex-1 ${BTN.success}`}>
              ✅ Got it (+1)
            </button>
            <button onClick={() => scoreRound(false)} disabled={saving} className={`flex-1 ${BTN.danger}`}>
              ❌ Missed
            </button>
          </div>
        </div>
      )}

      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2.5">Scoreboard</p>
        <ScoreStrip
          items={players.map(p => ({
            id: p.id,
            name: p.guestName,
            score: totalsById.get(p.id) ?? 0,
            badge: p.id === currentPlayer?.id ? 'Hot Seat' : undefined,
            highlighted: p.id === currentPlayer?.id,
          }))}
        />
      </div>
    </div>
  )
}
