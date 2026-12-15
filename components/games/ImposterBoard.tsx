'use client'
import { useEffect, useState } from 'react'
import { getImposterSecret, revealImposterRound, startImposterRound } from '@/app/actions/secret-games'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { BTN, GameAlert, GameCard, GameHero } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }
type PublicState = { kind: 'imposter'; roundKey: string; revealed: boolean } | null
type PlayerSecret = { word: string; isImposter: boolean }
type Reveal = { imposterName: string; regularWord: string; imposterWord: string }

export default function ImposterBoard({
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
  const { boardState, replaceBoardState, players } = useLiveBoard<PublicState, Player>(
    session.id,
    initialBoardState?.kind === 'imposter' ? initialBoardState : null,
    initialPlayers
  )
  const [revealedPlayerId, setRevealedPlayerId] = useState<number | null>(null)
  const [secrets, setSecrets] = useState<Record<number, PlayerSecret>>({})
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const visiblePlayers = session.mode === 'local'
    ? players
    : players.filter(player => player.id === myPlayerId)

  useEffect(() => {
    if (!boardState?.revealed || !myPlayerId || reveal) return
    getImposterSecret(session.id, myPlayerId)
      .then(result => setReveal(result.reveal))
      .catch(() => undefined)
  }, [boardState?.revealed, myPlayerId, reveal, session.id])

  useEffect(() => {
    setRevealedPlayerId(null)
    setSecrets({})
    setReveal(null)
  }, [boardState?.roundKey])

  const newRound = async () => {
    setLoading(true)
    setError(null)
    try {
      const state = await startImposterRound(session.id)
      replaceBoardState(state)
      setRevealedPlayerId(null)
      setSecrets({})
      setReveal(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start the round.')
    } finally {
      setLoading(false)
    }
  }

  const toggleWord = async (playerId: number) => {
    if (revealedPlayerId === playerId) {
      setRevealedPlayerId(null)
      return
    }
    setError(null)
    setRevealedPlayerId(playerId)
    if (secrets[playerId]) return
    try {
      const result = await getImposterSecret(session.id, playerId)
      setSecrets(current => ({ ...current, [playerId]: { word: result.word, isImposter: result.isImposter } }))
      if (result.reveal) setReveal(result.reveal)
    } catch (caught) {
      setRevealedPlayerId(null)
      setError(caught instanceof Error ? caught.message : 'Could not reveal the word.')
    }
  }

  const revealRound = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await revealImposterRound(session.id)
      replaceBoardState(result.state)
      setReveal(result.reveal)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not reveal the imposter.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-md mx-auto space-y-5">
      {!boardState ? (
        <GameHero
          emoji="🕵️"
          title="Imposter"
          description={session.mode === 'local'
            ? 'Pass this device around. Each player taps to reveal their secret word, then taps to hide before passing.'
            : 'Tap privately to view your secret word. Hidden words are sent only to the correct player.'}
        />
      ) : (
        <GameCard tone="cream" className="p-4 text-sm font-semibold text-[var(--muted)]">
          {session.mode === 'local'
            ? 'Pass this device around. Each player taps to reveal their word, then taps to hide before passing.'
            : 'Tap privately to view your word. Hidden words are sent only to the correct player.'}
        </GameCard>
      )}

      {isHost && (
        <button
          onClick={newRound}
          disabled={loading}
          className={`w-full ${BTN.primary}`}
        >
          {boardState ? '🔄 New Round' : '🕵️ Start First Round →'}
        </button>
      )}

      {!boardState && !isHost && (
        <p className="text-center py-8 font-bold text-[var(--muted)]">Waiting for the host to start the round…</p>
      )}

      {boardState && (
        <>
          <div className="space-y-3">
            {visiblePlayers.map(player => {
              const secret = secrets[player.id]
              const isRevealed = revealedPlayerId === player.id
              return (
                <div key={player.id} className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-lg max-w-full break-words">{player.guestName}</span>
                    {isRevealed && (
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        Viewing
                      </span>
                    )}
                  </div>
                  {isRevealed && (
                    <div className="rounded-xl bg-[var(--cream)] border-2 border-[var(--accent)] px-4 py-4 text-center">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)] mb-1">
                        Your Secret Word
                      </p>
                      <p className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--ink)] break-words">
                        {secret?.word ?? 'Loading…'}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleWord(player.id)}
                    className={`w-full font-extrabold text-base rounded-xl px-5 py-3.5 select-none transition-all text-center ${
                      isRevealed
                        ? 'bg-[var(--accent)] text-white shadow-[0_2px_0_#b83208]'
                        : 'bg-[var(--ink)] text-[var(--paper)] hover:brightness-110'
                    }`}
                  >
                    {isRevealed ? '🙈 Tap to Hide Word' : '👁️ Tap to Reveal Word'}
                  </button>
                </div>
              )
            })}
          </div>

          {visiblePlayers.length === 0 && (
            <p className="text-center py-6 font-semibold text-[var(--muted)]">Join the room as a player to receive a word.</p>
          )}

          <GameCard className="p-4">
            <p className="font-bold mb-1">💬 Now discuss!</p>
            <p className="text-sm text-[var(--muted)] font-semibold">Everyone describes their word without saying it. Vote on who you think is the imposter.</p>
          </GameCard>

          {isHost && !boardState.revealed && (
            <button onClick={revealRound} disabled={loading} className={`w-full ${BTN.secondary}`}>
              Reveal Imposter
            </button>
          )}

          {boardState.revealed && reveal && (
            <GameCard tone="ink" className="text-center space-y-2">
              <p className="text-xs font-bold uppercase tracking-widest opacity-60">The Imposter Was</p>
              <p className="text-3xl font-extrabold">{reveal.imposterName}</p>
              <p className="text-sm opacity-80">Their word: <strong>{reveal.imposterWord}</strong> · Everyone else had: <strong>{reveal.regularWord}</strong></p>
            </GameCard>
          )}
        </>
      )}

      <GameAlert message={error} />
    </div>
  )
}
