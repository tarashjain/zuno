'use client'
import { useEffect, useMemo, useState } from 'react'
import { submitHundredPointsEntry, completeHundredPointsRound, type HundredPointsPublic } from '@/app/actions/hundred-points'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { BTN, GameAlert, GameOverCard, ScoreStrip, StatusBanner } from '@/components/games/GameUI'

type Player = { id: number; guestName: string; scores: { points: number; round: number; notes?: string | null }[] }
type Session = { id: string; mode: string }

const DEFAULT_STATE: HundredPointsPublic = { kind: 'hundred-points', round: 1, roundKey: 'initial', entries: {}, eliminated: [], winnerIds: null }

export default function HundredPointsBoard({
  session,
  players: initialPlayers,
  isHost,
  myPlayerId,
  initialBoardState,
}: {
  session: Session
  players: Player[]
  isHost: boolean
  myPlayerId: number | null
  initialBoardState?: HundredPointsPublic | null
}) {
  const { boardState, replaceBoardState, players } = useLiveBoard<HundredPointsPublic, Player>(
    session.id,
    initialBoardState?.kind === 'hundred-points' ? initialBoardState : DEFAULT_STATE,
    initialPlayers
  )
  const [myEntryInput, setMyEntryInput] = useState('')
  const [localEntries, setLocalEntries] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isLocal = session.mode === 'local'
  const eliminatedSet = useMemo(() => new Set(boardState.eliminated), [boardState.eliminated])
  const { totals, sortedPlayers, activePlayers } = useMemo(() => {
    const map = new Map<number, number>()
    for (const p of players) {
      map.set(p.id, p.scores.reduce((s, x) => s + x.points, 0))
    }
    return {
      totals: map,
      sortedPlayers: [...players].sort((a, b) => (map.get(a.id) ?? 0) - (map.get(b.id) ?? 0)),
      activePlayers: players.filter(p => !eliminatedSet.has(p.id)),
    }
  }, [players, eliminatedSet])
  const total = (p: Player) => totals.get(p.id) ?? 0
  const isEliminated = (p: Player) => eliminatedSet.has(p.id)
  const finished = boardState.winnerIds !== null

  useEffect(() => {
    setMyEntryInput('')
    setLocalEntries({})
    setError(null)
  }, [boardState.roundKey])

  const allEntriesIn = activePlayers.length > 0 && activePlayers.every(p => boardState.entries[String(p.id)] !== null && boardState.entries[String(p.id)] !== undefined)

  const submitMyEntry = async () => {
    if (!myPlayerId || myEntryInput === '') return
    setSaving(true)
    setError(null)
    try {
      const next = await submitHundredPointsEntry(session.id, myPlayerId, parseInt(myEntryInput) || 0)
      replaceBoardState(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit your points')
    } finally { setSaving(false) }
  }

  const completeRound = async () => {
    setSaving(true)
    setError(null)
    try {
      const batchEntries = isLocal
        ? Object.fromEntries(activePlayers.map(p => [String(p.id), parseInt(localEntries[p.id]) || 0]))
        : undefined
      const next = await completeHundredPointsRound(session.id, batchEntries)
      replaceBoardState(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete the round')
    } finally { setSaving(false) }
  }

  const myEntry = myPlayerId !== null ? boardState.entries[String(myPlayerId)] : null
  const iAmEliminated = myPlayerId !== null && eliminatedSet.has(myPlayerId)

  if (players.length === 0) {
    return (
      <div className="text-center py-16 bg-white border-2 border-[var(--border)] rounded-xl">
        <div className="text-4xl mb-3">💯</div>
        <p className="font-bold text-[var(--muted)]">No players joined yet.</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {!finished && (
        <StatusBanner
          eyebrow="💯 100 Points"
          title={`Round ${boardState.round}`}
          subtitle="Hit 100 points and you're out — last player standing wins."
        />
      )}

      <ScoreStrip
        items={sortedPlayers.map(p => {
          const out = isEliminated(p)
          const won = boardState.winnerIds?.includes(p.id)
          return {
            id: p.id,
            name: p.guestName,
            score: total(p),
            badge: won ? '👑 Winner' : out ? 'Out' : undefined,
            highlighted: !!won,
            muted: out && !won,
          }
        })}
      />

      {finished ? (
        <GameOverCard
          title={boardState.winnerIds && boardState.winnerIds.length > 0
            ? `Winner: ${boardState.winnerIds.map(id => players.find(p => p.id === id)?.guestName).filter(Boolean).join(' & ')}`
            : 'Game Over'}
        />
      ) : (
        <>
          {isLocal ? (
            <div className="bg-white border-2 border-[var(--border)] rounded-2xl overflow-x-auto">
              <table className="w-full min-w-[380px]">
                <thead>
                  <tr className="bg-[var(--cream)] border-b-2 border-[var(--border)]">
                    <th className="p-2 sm:p-3 text-left text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Player</th>
                    <th className="p-2 sm:p-3 text-left text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Round Points</th>
                    <th className="p-2 sm:p-3 text-left text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {activePlayers.map((p, idx) => (
                    <tr key={p.id} className={idx < activePlayers.length - 1 ? 'border-b border-[var(--border)]' : ''}>
                      <td className="p-2 sm:p-3 font-bold max-w-[150px] truncate">{p.guestName}</td>
                      <td className="p-2 sm:p-3">
                        <input
                          type="number"
                          className="w-20 border-2 border-[var(--border)] rounded-lg p-1.5 font-semibold bg-[var(--paper)] outline-none focus:border-[var(--accent)] transition-colors"
                          value={localEntries[p.id] ?? ''}
                          onChange={e => setLocalEntries(x => ({ ...x, [p.id]: e.target.value }))}
                        />
                      </td>
                      <td className="p-2 sm:p-3 font-mono text-lg font-medium text-[var(--accent)]">{total(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="bg-white border-2 border-[var(--border)] rounded-xl p-4 mb-5">
              {iAmEliminated ? (
                <p className="text-sm font-bold text-red-500">You're out this game — watch the standings above.</p>
              ) : myPlayerId !== null && myEntry === null ? (
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={myEntryInput}
                    onChange={e => setMyEntryInput(e.target.value)}
                    placeholder="Your points this round"
                    className="flex-1 border-2 border-[var(--border)] rounded-lg p-2.5 font-semibold bg-[var(--paper)] outline-none focus:border-[var(--accent)] transition-colors"
                  />
                  <button onClick={submitMyEntry} disabled={saving || myEntryInput === ''} className="px-4 py-2.5 bg-[var(--accent)] text-white rounded-lg font-bold disabled:opacity-50 hover:brightness-110 transition-all">
                    Submit
                  </button>
                </div>
              ) : myPlayerId !== null ? (
                <p className="text-sm font-bold text-[var(--accent)]">Your points this round: {myEntry} — waiting on others…</p>
              ) : null}

              <div className="flex gap-2 flex-wrap mt-3">
                {activePlayers.map(p => {
                  const submitted = boardState.entries[String(p.id)] !== null && boardState.entries[String(p.id)] !== undefined
                  return (
                    <span key={p.id} className={`text-xs font-bold px-2 py-1 rounded-full ${submitted ? 'bg-green-100 text-green-800' : 'bg-[var(--surface2)] text-[var(--muted)]'}`}>
                      {p.guestName} {submitted ? `(${boardState.entries[String(p.id)]})` : '…'}
                    </span>
                  )
                })}
              </div>
            </div>
          )}

          {(isLocal || isHost) && (
            <button
              onClick={completeRound}
              disabled={saving || (!isLocal && !allEntriesIn)}
              className={`w-full ${BTN.primary}`}
            >
              {saving ? 'Saving…' : `Complete Round ${boardState.round} →`}
            </button>
          )}
        </>
      )}

      <GameAlert message={error} />
    </div>
  )
}
