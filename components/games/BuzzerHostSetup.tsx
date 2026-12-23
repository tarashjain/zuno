'use client'
import { useEffect, useState } from 'react'
import {
  assignBuzzerPlayer,
  autoAssignBuzzerPlayers,
  configureBuzzerSetup,
  startBuzzerPlay,
} from '@/app/actions/buzzer'
import {
  BUZZER_MAX_TEAMS,
  BUZZER_MIN_TEAMS,
  getTeamPalette,
  type BuzzerPublic,
  type BuzzerSettings,
} from '@/lib/buzzer'
import { unlockHostAudio } from '@/lib/buzzer-audio'
import { BTN } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }

export default function BuzzerHostSetup({
  sessionId,
  boardState,
  players,
  teamMembers,
  unassigned,
  loading,
  onRun,
  onBackToLobby,
}: {
  sessionId: string
  boardState: BuzzerPublic
  players: Player[]
  teamMembers: Map<string, Player[]>
  unassigned: Player[]
  loading: boolean
  onRun: (fn: () => Promise<BuzzerPublic>) => Promise<void>
  onBackToLobby: () => void
}) {
  const [movingPlayerId, setMovingPlayerId] = useState<number | null>(null)
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({})
  const [focusedTeamId, setFocusedTeamId] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)

  // Keep team name drafts aligned with server state whenever not actively typing in that field
  useEffect(() => {
    setNameDrafts(prev => {
      const next: Record<string, string> = {}
      for (const t of boardState.teams) {
        next[t.id] = focusedTeamId === t.id ? (prev[t.id] ?? t.name) : t.name
      }
      return next
    })
  }, [boardState.teams, focusedTeamId])

  const counts = Array.from(
    { length: BUZZER_MAX_TEAMS - BUZZER_MIN_TEAMS + 1 },
    (_, i) => i + BUZZER_MIN_TEAMS
  )

  const updateSettings = (patch: Partial<BuzzerSettings>) => {
    void onRun(() =>
      configureBuzzerSetup(sessionId, {
        teamCount: boardState.teams.length,
        teamNames: nameDrafts,
        settings: patch,
      })
    )
  }

  const commitTeamName = (teamId: string) => {
    setFocusedTeamId(prev => (prev === teamId ? null : prev))
    const current = boardState.teams.find(t => t.id === teamId)
    const draft = (nameDrafts[teamId] ?? '').trim()
    if (!current || !draft || draft === current.name) {
      if (current) setNameDrafts(prev => ({ ...prev, [teamId]: current.name }))
      return
    }
    void onRun(() =>
      configureBuzzerSetup(sessionId, {
        teamCount: boardState.teams.length,
        teamNames: nameDrafts,
      })
    )
  }

  return (
    <div className="space-y-4">
      {/* Team Count Picker */}
      <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">
            👥 Number of Teams ({boardState.teams.length}) · {players.length} Players
          </h3>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void onRun(() => autoAssignBuzzerPlayers(sessionId, false))}
              className="px-3 py-1.5 rounded-lg bg-[var(--cream)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-extrabold"
            >
              🎲 Shuffle Evenly
            </button>
            {unassigned.length > 0 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void onRun(() => autoAssignBuzzerPlayers(sessionId, true))}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-extrabold"
              >
                Fill Unassigned ({unassigned.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {counts.map(n => (
            <button
              key={n}
              type="button"
              disabled={loading}
              onClick={() =>
                void onRun(() =>
                  configureBuzzerSetup(sessionId, { teamCount: n, teamNames: nameDrafts })
                )
              }
              className={`w-10 h-10 rounded-xl font-black text-sm border-2 transition-all ${
                boardState.teams.length === n
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'bg-[var(--paper)] border-[var(--border)] hover:border-[var(--accent)]'
              }`}
            >
              {n}
            </button>
          ))}
        </div>

        <p className="text-xs font-semibold text-[var(--muted)]">
          {boardState.settings.allowPlayerTeamPick
            ? 'Players can pick their own team on their phone right now, or tap any name below to assign them.'
            : 'Player self-pick is off — assign players below or click Shuffle Evenly.'}
        </p>
      </div>

      {/* Unassigned Players */}
      {unassigned.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-widest text-amber-900">
            Unassigned Players ({unassigned.length}) — tap a player then tap a team
          </p>
          <div className="flex flex-wrap gap-2">
            {unassigned.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setMovingPlayerId(prev => (prev === p.id ? null : p.id))}
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold border-2 transition-all ${
                  movingPlayerId === p.id
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                    : 'bg-white border-amber-400 text-amber-950'
                }`}
              >
                {p.guestName}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Team Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {boardState.teams.map((team, idx) => {
          const palette = getTeamPalette(team.colorIndex)
          const members = teamMembers.get(team.id) ?? []
          return (
            <div
              key={team.id}
              style={{ borderColor: palette.bg, backgroundColor: palette.lightBg }}
              className="border-2 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center gap-2">
                <span style={{ backgroundColor: palette.bg }} className="w-3.5 h-3.5 rounded-full shrink-0" />
                <input
                  type="text"
                  aria-label={`Team ${idx + 1} name`}
                  value={nameDrafts[team.id] ?? team.name}
                  maxLength={28}
                  onFocus={() => setFocusedTeamId(team.id)}
                  onChange={e => setNameDrafts(prev => ({ ...prev, [team.id]: e.target.value }))}
                  onBlur={() => commitTeamName(team.id)}
                  className="flex-1 min-w-0 bg-white/90 border border-[var(--border)] rounded-lg px-2.5 py-1 text-sm font-black outline-none focus:border-[var(--accent)]"
                />
                <span className="text-xs font-extrabold text-[var(--muted)] shrink-0">{members.length}</span>
              </div>

              <div className="flex flex-wrap gap-1.5 min-h-[28px]">
                {members.length === 0 ? (
                  <span className="text-xs font-semibold text-[var(--muted)]">No players yet</span>
                ) : (
                  members.map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMovingPlayerId(prev => (prev === m.id ? null : m.id))}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${
                        movingPlayerId === m.id
                          ? 'bg-[var(--ink)] text-[var(--paper)] border-[var(--ink)]'
                          : 'bg-white border-[var(--border)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {m.guestName}
                    </button>
                  ))
                )}
              </div>

              {movingPlayerId !== null && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    const pid = movingPlayerId
                    setMovingPlayerId(null)
                    void onRun(() => assignBuzzerPlayer(sessionId, pid, team.id))
                  }}
                  style={{ backgroundColor: palette.bg, color: palette.text }}
                  className="w-full py-1.5 rounded-xl text-xs font-extrabold"
                >
                  Move {players.find(p => p.id === movingPlayerId)?.guestName ?? 'Player'} here →
                </button>
              )}
            </div>
          )
        })}
      </div>

      {/* Settings Drawer */}
      <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
        <button
          type="button"
          aria-expanded={showSettings}
          onClick={() => setShowSettings(prev => !prev)}
          className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]"
        >
          <span>⚙️ Scoring & Buzzer Rules</span>
          <span>{showSettings ? 'Hide ▲' : 'Customize ▼'}</span>
        </button>

        {showSettings && (
          <div className="pt-2 border-t border-[var(--border)] space-y-3 text-sm font-semibold">
            <div className="flex items-center justify-between gap-2">
              <span>Points per Correct Answer</span>
              <select
                value={boardState.settings.pointsPerCorrect}
                onChange={e => updateSettings({ pointsPerCorrect: Number(e.target.value) })}
                className="rounded-lg border border-[var(--border)] bg-[var(--paper)] px-2.5 py-1 text-xs font-bold"
              >
                {[1, 5, 10, 25, 50, 100].map(n => (
                  <option key={n} value={n}>+{n} pts</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Wrong-Answer Penalty</span>
              <select
                value={boardState.settings.wrongPenalty}
                onChange={e => updateSettings({ wrongPenalty: Number(e.target.value) })}
                className="rounded-lg border border-[var(--border)] bg-[var(--paper)] px-2.5 py-1 text-xs font-bold"
              >
                {[0, 5, 10, 25].map(n => (
                  <option key={n} value={n}>{n === 0 ? 'None (0)' : `−${n} pts`}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Buzz Mode</span>
              <select
                value={boardState.settings.queueMode}
                onChange={e => updateSettings({ queueMode: e.target.value as BuzzerSettings['queueMode'] })}
                className="rounded-lg border border-[var(--border)] bg-[var(--paper)] px-2.5 py-1 text-xs font-bold"
              >
                <option value="queue">Buzz Queue (Pass on Wrong)</option>
                <option value="first-only">First Buzz Only</option>
              </select>
            </div>
            <label className="flex items-center justify-between gap-2">
              <span>Lock out team for rest of question on wrong answer</span>
              <input
                type="checkbox"
                checked={boardState.settings.teamLockoutOnWrong}
                onChange={e => updateSettings({ teamLockoutOnWrong: e.target.checked })}
                className="w-4 h-4 accent-[var(--accent)]"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>Let players pick their own team on their phone</span>
              <input
                type="checkbox"
                checked={boardState.settings.allowPlayerTeamPick}
                onChange={e => updateSettings({ allowPlayerTeamPick: e.target.checked })}
                className="w-4 h-4 accent-[var(--accent)]"
              />
            </label>
          </div>
        )}
      </div>

      {/* Launch / Back to Lobby */}
      <div className="space-y-2.5">
        <button
          type="button"
          disabled={loading || players.length < 2}
          onClick={() => {
            unlockHostAudio()
            void onRun(() => startBuzzerPlay(sessionId))
          }}
          className={`w-full ${BTN.primary}`}
        >
          🔔 Launch Buzzer Console →
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onBackToLobby}
          className={`w-full ${BTN.secondary}`}
        >
          ← Back to Lobby (Add / Remove Players)
        </button>
      </div>
    </div>
  )
}
