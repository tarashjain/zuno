'use client'
import { useEffect, useMemo, useState } from 'react'
import {
  endTabooTurn,
  finishTabooGame,
  getTabooCard,
  nextTabooTurn,
  randomizeTabooTeams,
  resetTabooGame,
  setTabooTeams,
  startTabooMatch,
  startTabooTurn,
  tabooCardAction,
  type TabooPublic,
  type TabooTeam,
} from '@/app/actions/taboo'
import type { TabooCard } from '@/lib/taboo-cards'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { BTN, GameAlert, GameHero, GameOverCard } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }

const TEAM_LABEL: Record<TabooTeam, string> = { red: '🔴 Red', blue: '🔵 Blue' }
const DURATIONS = [30, 60, 90] as const

export default function TabooBoard({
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
  initialBoardState?: TabooPublic | null
}) {
  const isLocal = session.mode === 'local'
  const { boardState, replaceBoardState, players } = useLiveBoard<TabooPublic | null, Player>(
    session.id,
    initialBoardState?.kind === 'taboo' ? initialBoardState : null,
    initialPlayers
  )
  const [card, setCard] = useState<TabooCard | null>(null)
  const [duration, setDuration] = useState<number>(initialBoardState?.turnSeconds ?? 60)
  const [now, setNow] = useState(() => Date.now())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const phase = boardState?.phase ?? 'setup'
  const playerTeams = boardState?.playerTeams ?? {}
  const myTeam = myPlayerId !== null ? playerTeams[String(myPlayerId)] : undefined
  const isClueGiver = myPlayerId !== null && boardState?.clueGiverId === myPlayerId
  const isOpposingWatcher = !isLocal && myTeam !== undefined && boardState?.turn !== undefined && myTeam !== boardState.turn
  const canSeeCard = phase === 'playing' && (isLocal ? isHost : (isClueGiver || isOpposingWatcher))
  const canScoreCard = phase === 'playing' && (isLocal ? isHost : (isClueGiver || isOpposingWatcher || isHost))

  const playerNames = useMemo(() => new Map(players.map(p => [p.id, p.guestName])), [players])
  const clueGiverName = boardState?.clueGiverId ? (playerNames.get(boardState.clueGiverId) ?? '—') : '—'

  // Sync live countdown while playing
  useEffect(() => {
    if (phase !== 'playing' || !boardState?.turnEndsAt) return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(interval)
  }, [phase, boardState?.turnEndsAt])

  // Fetch secret card for eligible viewers whenever card changes
  useEffect(() => {
    if (!canSeeCard) { setCard(null); return }
    let cancelled = false
    getTabooCard(session.id)
      .then(res => { if (!cancelled) setCard(res.card) })
      .catch(() => { if (!cancelled) setCard(null) })
    return () => { cancelled = true }
  }, [canSeeCard, boardState?.turnKey, session.id])

  const timeLeft = boardState?.turnEndsAt ? Math.max(0, Math.ceil((boardState.turnEndsAt - now) / 1000)) : 0
  const timeExpired = phase === 'playing' && boardState?.turnEndsAt !== null && timeLeft === 0

  const run = async (fn: () => Promise<TabooPublic>) => {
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

  const handleStartTurn = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await startTabooTurn(session.id)
      replaceBoardState(res.state)
      setCard(res.card)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start turn.')
    } finally {
      setLoading(false)
    }
  }

  const handleCardAction = async (action: 'correct' | 'taboo' | 'skip') => {
    if (loading) return
    setLoading(true)
    setError(null)
    try {
      const res = await tabooCardAction(session.id, action)
      replaceBoardState(res.state)
      setCard(res.card)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update card.')
    } finally {
      setLoading(false)
    }
  }

  if (phase === 'setup') {
    const redCount = players.filter(p => playerTeams[String(p.id)] === 'red').length
    const blueCount = players.filter(p => playerTeams[String(p.id)] === 'blue').length
    const canStart = redCount >= 1 && blueCount >= 1

    const toggleTeam = (playerId: number) => {
      const next: Record<string, TabooTeam> = { ...playerTeams }
      next[String(playerId)] = next[String(playerId)] === 'red' ? 'blue' : 'red'
      void run(() => setTabooTeams(session.id, next, duration))
    }

    return (
      <div className="max-w-md mx-auto">
        <GameHero
          emoji="🚫"
          title="Taboo"
          description="Split into two teams. Describe the word on your card without saying any of the 5 forbidden words — if you slip up, the other team buzzes and scores!"
        />

        {isHost && (
          <div className="mb-4 flex items-center justify-between bg-white border-2 border-[var(--border)] rounded-2xl px-4 py-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Turn Timer</span>
            <div className="flex gap-1.5">
              {DURATIONS.map(sec => (
                <button
                  key={sec}
                  onClick={() => setDuration(sec)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border ${duration === sec ? 'bg-[var(--accent)] text-white border-[var(--accent)]' : 'bg-[var(--surface2)] border-[var(--border)]'}`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        )}

        {isHost && (
          <button
            onClick={() => run(() => randomizeTabooTeams(session.id, duration))}
            disabled={loading || players.length < 2}
            className={`w-full mb-5 ${BTN.secondary}`}
          >
            🎲 Randomize Teams
          </button>
        )}

        <div className="space-y-2 mb-6">
          {players.map(p => {
            const team = playerTeams[String(p.id)]
            return (
              <div key={p.id} className="flex items-center justify-between gap-2 bg-white border-2 border-[var(--border)] rounded-xl px-3 py-2.5">
                <span className="font-extrabold truncate">{p.guestName}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${team === 'red' ? 'bg-red-500 text-white' : team === 'blue' ? 'bg-blue-500 text-white' : 'bg-[var(--surface2)] text-[var(--muted)]'}`}>
                    {team ? TEAM_LABEL[team] : 'Unassigned'}
                  </span>
                  {isHost && (
                    <button
                      onClick={() => toggleTeam(p.id)}
                      disabled={loading}
                      className="text-xs font-bold px-2.5 py-1 rounded-full border-2 border-[var(--border)] hover:border-[var(--accent)]"
                    >
                      {team ? 'Switch' : 'Assign'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {isHost ? (
          <button
            onClick={() => run(() => startTabooMatch(session.id, duration))}
            disabled={loading || !canStart}
            className="w-full py-3 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110 disabled:opacity-50 transition-all shadow-[0_2px_0_#b83208]"
          >
            🚫 Start Taboo →
          </button>
        ) : (
          <p className="text-center text-sm font-bold text-[var(--muted)]">Waiting for the host to set teams…</p>
        )}
        <div className="mt-4"><GameAlert message={error} /></div>
      </div>
    )
  }

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* Scoreboard */}
      <div className="grid grid-cols-2 gap-3">
        {(['red', 'blue'] as TabooTeam[]).map(team => (
          <div
            key={team}
            className={`rounded-2xl border-2 p-4 text-center bg-white ${boardState?.turn === team && phase !== 'over' ? (team === 'red' ? 'border-red-500 bg-red-50/40' : 'border-blue-500 bg-blue-50/40') : 'border-[var(--border)]'}`}
          >
            <div className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">{TEAM_LABEL[team]}</div>
            <div className="text-3xl font-black font-mono mt-1 text-[var(--ink)]">{boardState?.scores[team] ?? 0}</div>
          </div>
        ))}
      </div>

      {/* READY PHASE */}
      {phase === 'ready' && boardState && (
        <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-6 text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Round {boardState.roundNumber} · {TEAM_LABEL[boardState.turn]}&rsquo;s Turn</p>
          <h2 className="text-2xl font-black">Clue Giver: {clueGiverName}</h2>
          <p className="text-sm font-semibold text-[var(--muted)]">
            {isLocal
              ? `Hand the device to ${clueGiverName} (with an opponent watching for forbidden words).`
              : `${TEAM_LABEL[boardState.turn]} guesses while the other team watches for forbidden words!`}
          </p>
          {(isHost || isClueGiver) ? (
            <button
              onClick={handleStartTurn}
              disabled={loading}
              className="w-full py-3.5 bg-[var(--accent)] text-white rounded-xl font-bold text-lg hover:brightness-110 disabled:opacity-50 shadow-[0_2px_0_#b83208]"
            >
              ▶ Start {boardState.turnSeconds}s Turn
            </button>
          ) : (
            <p className="text-sm font-bold text-[var(--muted)]">Waiting for {clueGiverName} to start the timer…</p>
          )}
        </div>
      )}

      {/* PLAYING PHASE */}
      {phase === 'playing' && boardState && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-[var(--ink)] text-[var(--paper)] rounded-2xl px-5 py-3">
            <span className="text-xs font-bold uppercase tracking-widest opacity-80">{clueGiverName} · {TEAM_LABEL[boardState.turn]}</span>
            <span className={`text-2xl font-mono font-black ${timeLeft <= 10 ? 'text-red-400 animate-pulse' : 'text-[var(--accent)]'}`}>
              {timeLeft}s
            </span>
          </div>

          {canSeeCard && card ? (
            <div className="bg-white border-2 border-[var(--ink)] rounded-2xl overflow-hidden shadow-sm">
              <div className="bg-[var(--accent)] text-white px-5 py-4 text-center">
                <p className="text-[10px] font-bold uppercase tracking-[0.25em] opacity-80 mb-1">
                  {isOpposingWatcher ? 'Watch for Taboo Words!' : 'Describe This Word'}
                </p>
                <h2 className="text-3xl font-black tracking-tight">{card.word}</h2>
              </div>
              <div className="p-5">
                <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] text-center mb-3">Forbidden Words</p>
                <ul className="space-y-2 text-center">
                  {card.forbidden.map(word => (
                    <li key={word} className="py-2 px-3 rounded-xl bg-[var(--surface2)] font-extrabold text-sm text-[var(--ink)] border border-[var(--border)]">
                      🚫 {word}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-8 text-center">
              <div className="text-4xl mb-3">🗣️</div>
              <h2 className="text-xl font-black mb-2">Guess what {clueGiverName} is describing!</h2>
              <p className="text-sm font-semibold text-[var(--muted)]">Shout out answers before the clock runs out.</p>
            </div>
          )}

          {canScoreCard && !timeExpired && (
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => handleCardAction('correct')}
                disabled={loading}
                className="py-3.5 bg-[#16a34a] text-white rounded-xl font-bold text-sm hover:brightness-110 disabled:opacity-50 shadow-[0_2px_0_#166534]"
              >
                ✅ Got It (+1)
              </button>
              <button
                onClick={() => handleCardAction('taboo')}
                disabled={loading}
                className="py-3.5 bg-[#dc2626] text-white rounded-xl font-bold text-sm hover:brightness-110 disabled:opacity-50 shadow-[0_2px_0_#991b1b]"
              >
                🚨 Taboo!
              </button>
              <button
                onClick={() => handleCardAction('skip')}
                disabled={loading}
                className="py-3.5 bg-[var(--surface2)] border-2 border-[var(--border)] rounded-xl font-bold text-sm hover:border-[var(--ink)] disabled:opacity-50"
              >
                ⏭️ Skip
              </button>
            </div>
          )}

          {canScoreCard && (
            <button
              onClick={() => run(() => endTabooTurn(session.id))}
              disabled={loading}
              className={`w-full py-3 rounded-xl font-bold text-sm transition-all ${timeExpired ? 'bg-[var(--accent)] text-white shadow-[0_2px_0_#b83208]' : 'bg-[var(--cream)] border-2 border-[var(--border)] hover:border-[var(--ink)]'}`}
            >
              {timeExpired ? '⏱️ Time’s Up — View Turn Summary →' : 'End Turn Early'}
            </button>
          )}
        </div>
      )}

      {/* SUMMARY PHASE */}
      {phase === 'summary' && boardState && (
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-6 text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Turn Complete</p>
          <h2 className="text-2xl font-black">{clueGiverName}&rsquo;s Recap</h2>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-green-50 border border-green-200 p-3">
              <div className="text-2xl font-black text-green-700">{boardState.turnStats.correct}</div>
              <div className="text-xs font-bold text-green-800">Got It</div>
            </div>
            <div className="rounded-xl bg-red-50 border border-red-200 p-3">
              <div className="text-2xl font-black text-red-600">{boardState.turnStats.taboo}</div>
              <div className="text-xs font-bold text-red-700">Taboo</div>
            </div>
            <div className="rounded-xl bg-[var(--surface2)] border border-[var(--border)] p-3">
              <div className="text-2xl font-black text-[var(--muted)]">{boardState.turnStats.skipped}</div>
              <div className="text-xs font-bold text-[var(--muted)]">Skipped</div>
            </div>
          </div>
          {isHost && (
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={() => run(() => nextTabooTurn(session.id))}
                disabled={loading}
                className="flex-1 py-3 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110 disabled:opacity-50 shadow-[0_2px_0_#b83208]"
              >
                Next Team →
              </button>
              <button
                onClick={() => run(() => finishTabooGame(session.id))}
                disabled={loading}
                className="px-4 py-3 bg-[var(--surface2)] border-2 border-[var(--border)] rounded-xl font-bold hover:border-[var(--ink)]"
              >
                Finish Game
              </button>
            </div>
          )}
        </div>
      )}

      {/* GAME OVER */}
      {phase === 'over' && boardState && (
        <GameOverCard title={boardState.winner === 'tie' ? "It's a Tie!" : `${TEAM_LABEL[boardState.winner!]} Team Wins!`}>
          {isHost && (
            <button onClick={() => run(() => resetTabooGame(session.id))} disabled={loading} className={`w-full ${BTN.primary}`}>
              Play Again
            </button>
          )}
        </GameOverCard>
      )}

      <GameAlert message={error} />
    </div>
  )
}
