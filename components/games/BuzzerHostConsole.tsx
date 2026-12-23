'use client'
import { useState } from 'react'
import {
  adjustBuzzerTeamScore,
  finishBuzzerSession,
  judgeBuzzer,
  lockBuzzer,
  openBuzzer,
  openBuzzerSetupView,
  undoBuzzerAction,
} from '@/app/actions/buzzer'
import { getTeamPalette, type BuzzerPublic } from '@/lib/buzzer'
import { playHostTone, unlockHostAudio } from '@/lib/buzzer-audio'

type Player = { id: number; guestName: string }

export default function BuzzerHostConsole({
  sessionId,
  boardState,
  players,
  teamMembers,
  loading,
  muted,
  onToggleMute,
  onRun,
  onBackToLobby,
}: {
  sessionId: string
  boardState: BuzzerPublic
  players: Player[]
  teamMembers: Map<string, Player[]>
  loading: boolean
  muted: boolean
  onToggleMute: () => void
  onRun: (fn: () => Promise<BuzzerPublic>) => Promise<void>
  onBackToLobby: () => void
}) {
  const [showIndividuals, setShowIndividuals] = useState(false)
  const [confirmFinish, setConfirmFinish] = useState(false)

  const firstBuzz = boardState.queue[0] ?? null
  const firstTeam = firstBuzz ? boardState.teams.find(t => t.id === firstBuzz.teamId) : null
  const firstPalette = firstTeam ? getTeamPalette(firstTeam.colorIndex) : null
  const sortedTeams = [...boardState.teams].sort((a, b) => b.score - a.score)
  const pts = boardState.settings.pointsPerCorrect
  const pen = boardState.settings.wrongPenalty
  const lockedCount = boardState.lockedOutTeamIds.length

  return (
    <div className="space-y-4">
      {/* Top Status & Sound */}
      <div className="flex items-center justify-between gap-2 bg-[var(--ink)] text-[var(--paper)] rounded-2xl px-4 py-3">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest opacity-70">
            Host Quiz Console · {players.length} Players
          </p>
          <p className="font-black text-base">
            {boardState.questionNumber > 0 ? `Question ${boardState.questionNumber}` : 'Ready to Start'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            unlockHostAudio()
            onToggleMute()
          }}
          className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
        >
          {muted ? '🔇 Muted' : '🔊 Chime On'}
        </button>
      </div>

      {/* PRIMARY BUZZER CONTROL */}
      {boardState.phase === 'locked' && (
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            unlockHostAudio()
            void onRun(() => openBuzzer(sessionId))
          }}
          className="w-full py-7 px-6 rounded-3xl bg-[#16a34a] text-white font-black text-2xl shadow-[0_4px_0_#166534] hover:brightness-110 active:translate-y-0.5 transition-all"
        >
          🟢 OPEN BUZZER (Q{boardState.questionNumber + 1})
        </button>
      )}

      {boardState.phase === 'open' && (
        <div className="rounded-3xl bg-[#052e16] text-white border-4 border-[#22c55e] p-6 text-center space-y-4">
          <div className="text-4xl motion-safe:animate-pulse">🔔</div>
          <p className="text-2xl font-black tracking-tight text-green-300">BUZZER IS LIVE!</p>
          <p className="text-xs font-bold opacity-80">
            Listening for {players.length} player phones…
            {lockedCount > 0 && (
              <> ({lockedCount} {lockedCount === 1 ? 'team' : 'teams'} locked out)</>
            )}
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRun(() => lockBuzzer(sessionId))}
            className="px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-sm font-extrabold"
          >
            🔒 Lock & Cancel Question
          </button>
        </div>
      )}

      {boardState.phase === 'buzzed' && firstBuzz && firstTeam && firstPalette && (
        <div className="space-y-3">
          <div
            style={{ backgroundColor: firstPalette.bg, color: firstPalette.text, borderColor: firstPalette.border }}
            className="rounded-3xl border-4 p-6 text-center space-y-1.5 shadow-lg"
          >
            <p className="text-xs font-extrabold uppercase tracking-widest opacity-85">
              🔔 #1 Buzzed In · {firstBuzz.reactionMs} ms
            </p>
            <p className="text-3xl sm:text-4xl font-black tracking-tight break-words">{firstBuzz.guestName}</p>
            <p className="text-base font-extrabold opacity-95">{firstTeam.name}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                playHostTone(880, 180, muted, 'sine')
                void onRun(() => judgeBuzzer(sessionId, 'correct', firstBuzz.playerId))
              }}
              className="py-4 px-5 rounded-2xl bg-[#16a34a] text-white font-black text-base shadow-[0_3px_0_#166534] hover:brightness-110"
            >
              ✅ Correct (+{pts} pts)
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => {
                playHostTone(150, 260, muted, 'sawtooth')
                void onRun(() =>
                  judgeBuzzer(
                    sessionId,
                    boardState.queue.length > 1 ? 'wrong-next' : 'wrong-reopen',
                    firstBuzz.playerId
                  )
                )
              }}
              className="py-4 px-5 rounded-2xl bg-[#dc2626] text-white font-black text-base shadow-[0_3px_0_#991b1b] hover:brightness-110"
            >
              {boardState.queue.length > 1
                ? `❌ Wrong${pen > 0 ? ` (−${pen})` : ''} → Next in Queue`
                : `❌ Wrong${pen > 0 ? ` (−${pen})` : ''} & Reopen`}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {boardState.queue.length > 1 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  playHostTone(150, 260, muted, 'sawtooth')
                  void onRun(() => judgeBuzzer(sessionId, 'wrong-reopen', firstBuzz.playerId))
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-red-50 border border-red-200 text-xs font-extrabold text-red-700 hover:border-red-400"
              >
                ❌ Wrong & Reopen Fresh
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void onRun(() => lockBuzzer(sessionId))}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[var(--surface2)] border border-[var(--border)] text-xs font-extrabold text-[var(--muted)] hover:text-[var(--ink)]"
            >
              🔄 Clear & Lock Without Scoring
            </button>
          </div>

          {boardState.queue.length > 1 && (
            <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--muted)]">
                Up Next in Queue
              </p>
              <ul className="divide-y divide-[var(--border)]">
                {boardState.queue.slice(1).map((entry, idx) => {
                  const t = boardState.teams.find(tm => tm.id === entry.teamId)
                  const pal = t ? getTeamPalette(t.colorIndex) : null
                  const gap = Math.max(0, entry.reactionMs - firstBuzz.reactionMs)
                  return (
                    <li key={entry.playerId} className="flex items-center justify-between py-2 text-sm font-bold">
                      <span className="flex items-center gap-2">
                        <span className="text-xs font-mono text-[var(--muted)]">#{idx + 2}</span>
                        {pal && <span style={{ backgroundColor: pal.bg }} className="w-2.5 h-2.5 rounded-full" />}
                        <span>{entry.guestName}</span>
                        <span className="text-xs text-[var(--muted)]">({t?.name})</span>
                      </span>
                      <span className="text-xs font-mono text-[var(--muted)]">+{gap} ms</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* LIVE TEAM LEADERBOARD */}
      <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">🏆 Team Standings</h3>
          <button
            type="button"
            onClick={() => setShowIndividuals(prev => !prev)}
            className="text-xs font-bold text-[var(--accent)] hover:underline"
          >
            {showIndividuals ? 'Hide Players' : 'Show Player Scores'}
          </button>
        </div>

        <ul className="space-y-2">
          {sortedTeams.map((team, idx) => {
            const palette = getTeamPalette(team.colorIndex)
            const lockedOut = boardState.lockedOutTeamIds.includes(team.id)
            const count = (teamMembers.get(team.id) ?? []).length
            return (
              <li
                key={team.id}
                style={{ borderColor: palette.bg, backgroundColor: palette.lightBg }}
                className="border-2 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    style={{ backgroundColor: palette.bg, color: palette.text }}
                    className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-xs font-black shrink-0"
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-black text-sm truncate">
                      {team.name}
                      {lockedOut && <span className="ml-1.5 text-[10px] text-red-600 uppercase">Locked</span>}
                    </p>
                    <p className="text-[11px] font-semibold text-[var(--muted)]">
                      {count} {count === 1 ? 'player' : 'players'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={loading}
                    aria-label={`Subtract ${pts} points from ${team.name}`}
                    onClick={() => void onRun(() => adjustBuzzerTeamScore(sessionId, team.id, -pts))}
                    className="w-8 h-8 rounded-lg bg-white border border-[var(--border)] font-black text-xs hover:border-red-400"
                  >
                    −
                  </button>
                  <span className="font-mono font-black text-lg min-w-[44px] text-center">{team.score}</span>
                  <button
                    type="button"
                    disabled={loading}
                    aria-label={`Add ${pts} points to ${team.name}`}
                    onClick={() => void onRun(() => adjustBuzzerTeamScore(sessionId, team.id, pts))}
                    className="w-8 h-8 rounded-lg bg-white border border-[var(--border)] font-black text-xs hover:border-green-500"
                  >
                    +
                  </button>
                </div>
              </li>
            )
          })}
        </ul>

        {showIndividuals && (
          <div className="pt-2 border-t border-[var(--border)] max-h-48 overflow-y-auto">
            <ul className="divide-y divide-[var(--border)] text-xs">
              {[...players]
                .sort((a, b) => (boardState.playerScores[String(b.id)] ?? 0) - (boardState.playerScores[String(a.id)] ?? 0))
                .map(p => {
                  const t = boardState.teams.find(tm => tm.id === boardState.playerTeams[String(p.id)])
                  return (
                    <li key={p.id} className="flex items-center justify-between py-1.5 font-semibold">
                      <span>
                        {p.guestName} <span className="text-[var(--muted)]">({t?.name ?? '—'})</span>
                      </span>
                      <span className="font-mono font-bold">{boardState.playerScores[String(p.id)] ?? 0} pts</span>
                    </li>
                  )
                })}
            </ul>
          </div>
        )}
      </div>

      {/* HOST UTILITIES */}
      <div className="flex flex-wrap gap-2 items-center">
        {boardState.canUndo && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRun(() => undoBuzzerAction(sessionId))}
            className="px-3.5 py-2.5 rounded-xl bg-white border-2 border-[var(--border)] hover:border-[var(--accent)] text-xs font-extrabold"
          >
            ↩️ Undo
          </button>
        )}
        <button
          type="button"
          disabled={loading}
          onClick={() => void onRun(() => openBuzzerSetupView(sessionId))}
          className="px-3.5 py-2.5 rounded-xl bg-white border-2 border-[var(--border)] hover:border-[var(--accent)] text-xs font-extrabold"
        >
          ⚙️ Edit Teams
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onBackToLobby}
          className="px-3.5 py-2.5 rounded-xl bg-white border-2 border-[var(--border)] hover:border-[var(--accent)] text-xs font-extrabold"
        >
          ← Lobby (Add Players)
        </button>
        {confirmFinish ? (
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setConfirmFinish(false)
                void onRun(() => finishBuzzerSession(sessionId))
              }}
              className="px-3.5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-extrabold"
            >
              Confirm Finish
            </button>
            <button
              type="button"
              onClick={() => setConfirmFinish(false)}
              className="px-3 py-2.5 rounded-xl bg-white border border-[var(--border)] text-xs font-bold"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={() => setConfirmFinish(true)}
            className="ml-auto px-3.5 py-2.5 rounded-xl bg-[var(--ink)] text-[var(--paper)] text-xs font-extrabold"
          >
            🏁 Finish & Save
          </button>
        )}
      </div>
    </div>
  )
}
