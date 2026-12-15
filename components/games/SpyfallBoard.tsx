'use client'
import { useEffect, useMemo, useState } from 'react'
import {
  getSpyfallSecret,
  guessSpyfallLocation,
  revealSpyfallRound,
  startSpyfallRound,
  type SpyfallPublic,
} from '@/app/actions/spyfall'
import { SPYFALL_LOCATIONS } from '@/lib/spyfall-locations'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { BTN, GameAlert, GameHero } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }
type CardSecret =
  | { isSpy: true }
  | { isSpy: false; locationName: string; locationEmoji: string; role: string }

const TIMERS = [5, 6, 8, 10] as const

export default function SpyfallBoard({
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
  initialBoardState?: SpyfallPublic | null
}) {
  const isLocal = session.mode === 'local'
  const { boardState, replaceBoardState, players } = useLiveBoard<SpyfallPublic | null, Player>(
    session.id,
    initialBoardState?.kind === 'spyfall' ? initialBoardState : null,
    initialPlayers
  )
  const [revealedPlayerId, setRevealedPlayerId] = useState<number | null>(null)
  const [secrets, setSecrets] = useState<Record<number, CardSecret>>({})
  const [crossedOff, setCrossedOff] = useState<Record<string, boolean>>({})
  const [duration, setDuration] = useState<number>(8)
  const [guessLocationId, setGuessLocationId] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setRevealedPlayerId(null)
    setSecrets({})
    setCrossedOff({})
    setGuessLocationId('')
  }, [boardState?.roundKey])

  useEffect(() => {
    if (boardState?.phase !== 'playing') return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(interval)
  }, [boardState?.phase, boardState?.roundKey])

  const firstAskerName = useMemo(
    () => players.find(p => p.id === boardState?.firstAskerId)?.guestName ?? '—',
    [players, boardState?.firstAskerId]
  )

  const visiblePlayers = isLocal ? players : players.filter(p => p.id === myPlayerId)
  const mySecret = myPlayerId !== null ? secrets[myPlayerId] : undefined
  const canGuessLocation = boardState?.phase === 'playing' && (
    (isLocal && isHost) || mySecret?.isSpy === true
  )

  const run = async (fn: () => Promise<SpyfallPublic>) => {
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

  const toggleCard = async (playerId: number) => {
    if (revealedPlayerId === playerId) {
      setRevealedPlayerId(null)
      return
    }
    setError(null)
    setRevealedPlayerId(playerId)
    if (secrets[playerId]) return
    try {
      const secret = await getSpyfallSecret(session.id, playerId)
      setSecrets(prev => ({ ...prev, [playerId]: secret }))
    } catch (e) {
      setRevealedPlayerId(null)
      setError(e instanceof Error ? e.message : 'Could not load your Spyfall card.')
    }
  }

  if (!boardState) {
    const canStart = players.length >= 3
    return (
      <div className="max-w-md mx-auto">
        <GameHero
          emoji="🕵️"
          title="Spyfall"
          description="Everyone gets the same secret location and a role — except one Spy who must bluff and figure out where everyone is!"
        />

        {isHost && (
          <div className="mb-5 flex items-center justify-between bg-white border-2 border-[var(--border)] rounded-2xl px-4 py-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Round Timer</span>
            <div className="flex gap-1.5">
              {TIMERS.map(mins => (
                <button
                  key={mins}
                  onClick={() => setDuration(mins)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border ${duration === mins ? 'bg-[var(--accent)] text-white border-[var(--accent)]' : 'bg-[var(--surface2)] border-[var(--border)]'}`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>
        )}

        {!canStart && (
          <p className="text-center text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4">
            Add at least 3 players to start Spyfall.
          </p>
        )}

        {isHost ? (
          <button
            onClick={() => run(() => startSpyfallRound(session.id, duration))}
            disabled={loading || !canStart}
            className={`w-full ${BTN.primary}`}
          >
            🕵️ Deal Spyfall Round →
          </button>
        ) : (
          <p className="text-center py-8 font-bold text-[var(--muted)]">Waiting for the host to start the round…</p>
        )}
        <div className="mt-4"><GameAlert message={error} /></div>
      </div>
    )
  }

  const secsLeft = Math.max(0, Math.ceil((boardState.roundEndsAt - now) / 1000))
  const mins = Math.floor(secsLeft / 60)
  const secs = secsLeft % 60

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Timer + starter header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--ink)] text-[var(--paper)] rounded-2xl px-5 py-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest opacity-70">First Question</p>
          <p className="font-black text-lg">{firstAskerName} asks first</p>
        </div>
        {boardState.phase === 'playing' && (
          <div className={`text-3xl font-mono font-black ${secsLeft <= 30 ? 'text-red-400 animate-pulse' : 'text-[var(--accent)]'}`}>
            {mins}:{String(secs).padStart(2, '0')}
          </div>
        )}
      </div>

      {/* Secret card reveal buttons */}
      {boardState.phase === 'playing' && (
        <>
          <div className="space-y-3">
            {visiblePlayers.map(player => {
              const secret = secrets[player.id]
              const isRevealed = revealedPlayerId === player.id
              return (
                <div key={player.id} className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-lg truncate">{player.guestName}</span>
                    {isRevealed && (
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        Viewing
                      </span>
                    )}
                  </div>
                  {isRevealed && (
                    <div className={`rounded-xl p-4 text-center space-y-1.5 ${
                      secret?.isSpy
                        ? 'bg-red-50 border-2 border-red-300 text-red-900'
                        : 'bg-[var(--cream)] border-2 border-[var(--accent)] text-[var(--ink)]'
                    }`}>
                      {!secret ? (
                        <p className="text-base font-bold text-[var(--muted)] py-1">Loading card…</p>
                      ) : secret.isSpy ? (
                        <>
                          <p className="text-2xl font-black">🕵️ You are the SPY!</p>
                          <p className="text-sm font-semibold">Ask subtle questions and deduce the secret location.</p>
                        </>
                      ) : (
                        <>
                          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
                            Secret Location
                          </p>
                          <p className="text-2xl sm:text-3xl font-black text-[var(--accent)]">
                            {secret.locationEmoji} {secret.locationName}
                          </p>
                          <p className="text-sm font-semibold text-[var(--muted)] pt-1">
                            Your Role: <strong className="text-[var(--ink)]">{secret.role}</strong>
                          </p>
                        </>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleCard(player.id)}
                    className={`w-full px-5 py-3.5 rounded-xl text-base font-extrabold select-none transition-all ${
                      isRevealed
                        ? 'bg-[var(--accent)] text-white shadow-[0_2px_0_#b83208]'
                        : 'bg-[var(--ink)] text-[var(--paper)] hover:brightness-110'
                    }`}
                  >
                    {isRevealed ? '🙈 Tap to Hide Card' : '👁️ Tap to Reveal Card'}
                  </button>
                </div>
              )
            })}
          </div>

          {/* Spy guess box */}
          {canGuessLocation && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-3">
              <p className="text-sm font-black text-amber-900">🎯 Spy Final Location Guess</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={guessLocationId}
                  onChange={e => setGuessLocationId(e.target.value)}
                  className="flex-1 rounded-xl border-2 border-amber-300 bg-white px-3 py-2.5 text-sm font-bold"
                >
                  <option value="">Choose location to guess…</option>
                  {SPYFALL_LOCATIONS.map(loc => (
                    <option key={loc.id} value={loc.id}>{loc.emoji} {loc.name}</option>
                  ))}
                </select>
                <button
                  onClick={() => guessLocationId && void run(() => guessSpyfallLocation(session.id, guessLocationId))}
                  disabled={!guessLocationId || loading}
                  className="px-4 py-2.5 bg-[var(--accent)] text-white rounded-xl font-bold text-sm disabled:opacity-40"
                >
                  Submit Spy Guess
                </button>
              </div>
            </div>
          )}

          {isHost && (
            <button
              onClick={() => run(() => revealSpyfallRound(session.id))}
              disabled={loading}
              className="w-full py-3 bg-[var(--cream)] border-2 border-[var(--border)] rounded-xl font-bold hover:border-[var(--ink)] transition-colors"
            >
              Reveal Spy & Location
            </button>
          )}
        </>
      )}

      {/* REVEALED PHASE */}
      {boardState.phase === 'revealed' && boardState.reveal && (
        <div className="bg-[var(--ink)] text-[var(--paper)] rounded-2xl p-6 text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest opacity-70">Round Revealed</p>
          <h2 className="text-3xl font-black">
            {boardState.reveal.locationEmoji} {boardState.reveal.locationName}
          </h2>
          <p className="text-sm font-semibold">
            The Spy was <strong className="text-[var(--accent)]">{boardState.reveal.spyName}</strong>
            {boardState.reveal.guessedLocationName && (
              <>
                {' · '}Guessed <strong>{boardState.reveal.guessedLocationName}</strong>{' '}
                ({boardState.reveal.spyWon ? '✅ Spy Wins!' : '❌ Wrong — Group Wins!'})
              </>
            )}
          </p>
          <ul className="bg-white/10 rounded-xl divide-y divide-white/10 text-left">
            {boardState.reveal.roles.map(r => (
              <li key={r.playerId} className="flex items-center justify-between px-4 py-2.5 text-sm font-bold">
                <span>{r.guestName}</span>
                <span className="opacity-85">{r.role}</span>
              </li>
            ))}
          </ul>
          {isHost && (
            <button
              onClick={() => run(() => startSpyfallRound(session.id, duration))}
              disabled={loading}
              className="w-full py-3 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110"
            >
              🔄 New Round
            </button>
          )}
        </div>
      )}

      {/* Interactive location reference checklist */}
      <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-3">
          Possible Locations (tap to cross off locally)
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {SPYFALL_LOCATIONS.map(loc => {
            const crossed = !!crossedOff[loc.id]
            return (
              <button
                key={loc.id}
                type="button"
                onClick={() => setCrossedOff(prev => ({ ...prev, [loc.id]: !prev[loc.id] }))}
                className={`text-left px-2.5 py-2 rounded-lg text-xs font-bold border transition-colors ${crossed ? 'bg-[var(--surface2)] text-[var(--muted)] line-through opacity-50 border-transparent' : 'bg-[var(--paper)] border-[var(--border)] hover:border-[var(--accent)]'}`}
              >
                {loc.emoji} {loc.name}
              </button>
            )
          })}
        </div>
      </div>

      <GameAlert message={error} />
    </div>
  )
}
