'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { submitRoundScores } from '@/app/actions/score'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { BTN, GameToast, ScoreStrip, StatusBanner } from '@/components/games/GameUI'

type ScoreEntry = { points: number; round: number; notes?: string | null }
type Player = { id: number; guestName: string; scores: ScoreEntry[] }
type Session = { id: string }

const INT_MAX = 2_147_483_647

export default function ScorekeeperBoard({
  session,
  players: initialPlayers,
}: {
  session: Session
  players: Player[]
}) {
  const { players, setPlayers } = useLiveBoard<null, Player>(session.id, null, initialPlayers)
  const [entries, setEntries] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current)
  }, [])

  const { round, totals, sortedPlayers } = useMemo(() => {
    let maxRound = 0
    const map = new Map<number, number>()
    for (const p of players) {
      let sum = 0
      for (const s of p.scores) {
        sum += s.points
        if (s.round > maxRound) maxRound = s.round
      }
      map.set(p.id, sum)
    }
    return {
      round: players.length > 0 ? maxRound + 1 : 1,
      totals: map,
      sortedPlayers: [...players].sort((a, b) => (map.get(b.id) ?? 0) - (map.get(a.id) ?? 0)),
    }
  }, [players])

  const showToast = (msg: string) => {
    setToast(msg)
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null
      setToast(null)
    }, 2500)
  }

  const completeRound = async () => {
    if (saving) return

    const updates = players.map(p => ({ playerId: p.id, points: parseInt(entries[p.id]) || 0 }))
    const outOfRange = updates.find(u => Math.abs(u.points) > INT_MAX)
    if (outOfRange) {
      showToast('Score too large — max ±2,147,483,647')
      return
    }

    setSaving(true)

    try {
      await submitRoundScores(session.id, round, updates)

      const pointsById = new Map(updates.map(u => [u.playerId, u.points]))
      setPlayers(prev =>
        prev.map(p => ({
          ...p,
          scores: [...p.scores, { points: pointsById.get(p.id) ?? 0, round }],
        }))
      )
      setEntries({})
      showToast(`Round ${round} complete! ✅`)
    } catch (err) {
      showToast('Failed to save — please try again.')
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  if (players.length === 0) {
    return (
      <div className="text-center py-16 bg-white border-2 border-[var(--border)] rounded-xl">
        <div className="text-4xl mb-3">📝</div>
        <p className="font-bold text-[var(--muted)]">No players joined yet.</p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <StatusBanner
        eyebrow="📝 Score Keeper"
        title={`Round ${round}`}
        subtitle="Enter each player's round score (negative numbers allowed) to update totals."
      />

      <ScoreStrip
        items={sortedPlayers.map((p, i) => ({
          id: p.id,
          name: p.guestName,
          score: totals.get(p.id) ?? 0,
          badge: i === 0 && (totals.get(p.id) ?? 0) !== 0 ? '👑 Lead' : undefined,
          highlighted: i === 0 && (totals.get(p.id) ?? 0) !== 0,
        }))}
      />

      <div className="bg-white border-2 border-[var(--border)] rounded-2xl overflow-x-auto">
        <table className="w-full min-w-[420px]">
          <thead>
            <tr className="bg-[var(--cream)] border-b-2 border-[var(--border)]">
              <th className="p-2 sm:p-3 text-left text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Player</th>
              <th className="p-2 sm:p-3 text-left text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Round {round} Score</th>
              <th className="p-2 sm:p-3 text-left text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Total</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p, idx) => (
              <tr key={p.id} className={idx < players.length - 1 ? 'border-b border-[var(--border)]' : ''}>
                <td className="p-2 sm:p-3 font-bold max-w-[150px] truncate">{p.guestName}</td>
                <td className="p-2 sm:p-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    className="w-20 border-2 border-[var(--border)] rounded-lg p-1.5 font-semibold bg-[var(--paper)] outline-none focus:border-[var(--accent)] transition-colors"
                    value={entries[p.id] ?? ''}
                    onChange={e => {
                      const raw = e.target.value
                      if (/^-?\d*$/.test(raw)) setEntries(en => ({ ...en, [p.id]: raw }))
                    }}
                    placeholder="0"
                  />
                </td>
                <td className="p-2 sm:p-3 font-mono text-lg sm:text-xl font-medium text-[var(--accent)]">{totals.get(p.id) ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button
        onClick={completeRound}
        disabled={saving}
        className={`w-full ${BTN.primary}`}
      >
        {saving ? 'Saving…' : `Complete Round ${round} →`}
      </button>

      <GameToast message={toast} />
    </div>
  )
}
