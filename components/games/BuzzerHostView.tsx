'use client'
import { useEffect, useRef, useState } from 'react'
import {
  adjustBuzzerTeamScore,
  assignBuzzerPlayer,
  autoAssignBuzzerPlayers,
  configureBuzzerSetup,
  finishBuzzerSession,
  judgeBuzzer,
  lockBuzzer,
  openBuzzer,
  openBuzzerSetupView,
  startBuzzerPlay,
  undoBuzzerAction,
} from '@/app/actions/buzzer'
import {
  BUZZER_MAX_TEAMS,
  BUZZER_MIN_TEAMS,
  getTeamPalette,
  type BuzzerPublic,
  type BuzzerSettings,
} from '@/lib/buzzer'
import { BTN } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }

function playHostTone(freq: number, durationMs: number, muted: boolean, type: OscillatorType = 'triangle') {
  if (muted || typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.22, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + durationMs / 1000)
    setTimeout(() => void ctx.close().catch(() => undefined), durationMs + 80)
  } catch {
    // Web Audio may require prior gesture
  }
}

export default function BuzzerHostView({
  sessionId,
  boardState,
  players,
  loading,
  muted,
  onToggleMute,
  onRun,
  onBackToLobby,
}: {
  sessionId: string
  boardState: BuzzerPublic
  players: Player[]
  loading: boolean
  muted: boolean
  onToggleMute: () => void
  onRun: (fn: () => Promise<BuzzerPublic>) => Promise<void>
  onBackToLobby: () => void
}) {
  const [movingPlayerId, setMovingPlayerId] = useState<number | null>(null)
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({})
  const [showSettings, setShowSettings] = useState(false)
  const [showIndividuals, setShowIndividuals] = useState(false)
  const lastBuzzedKeyRef = useRef<string>('')

  // Audible chime on Host speaker when a new #1 buzzes in!
  useEffect(() => {
    const first = boardState.queue[0]
    if (boardState.phase !== 'buzzed' || !first) return
    const key = `${boardState.questionNumber}-${first.playerId}-${first.serverReceivedMs}`
    if (lastBuzzedKeyRef.current === key) return
    lastBuzzedKeyRef.current = key
    playHostTone(740, 260, muted, 'triangle')
  }, [boardState.phase, boardState.queue, boardState.questionNumber, muted])

  // Sync team name inputs when team list changes
  useEffect(() => {
    setNameDrafts(prev => {
      const next: Record<string, string> = {}
      for (const t of boardState.teams) {
        next[t.id] = prev[t.id] ?? t.name
      }
      return next
    })
  }, [boardState.teams])

  const teamMembers = new Map<string, Player[]>(boardState.teams.map(t => [t.id, []]))
  const unassigned: Player[] = []
  for (const p of players) {
    const tid = boardState.playerTeams[String(p.id)]
    if (tid && teamMembers.has(tid)) {
      teamMembers.get(tid)!.push(p)
    } else {
      unassigned.push(p)
    }
  }

  const updateSettings = (patch: Partial<BuzzerSettings>) => {
    void onRun(() =>
      configureBuzzerSetup(sessionId, {
        teamCount: boardState.teams.length,
        teamNames: nameDrafts,
        settings: patch,
      })
    )
  }

  const commitTeamNames = () => {
    void onRun(() =>
      configureBuzzerSetup(sessionId, {
        teamCount: boardState.teams.length,
        teamNames: nameDrafts,
      })
    )
  }

  /* ─────────────────────────── SETUP VIEW ─────────────────────────── */
  if (boardState.phase === 'setup') {
    const counts = Array.from(
      { length: BUZZER_MAX_TEAMS - BUZZER_MIN_TEAMS + 1 },
      (_, i) => i + BUZZER_MIN_TEAMS
    )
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
          {boardState.teams.map(team => {
            const palette = getTeamPalette(team.colorIndex)
            const members = teamMembers.get(team.id) ?? []
            return (
              <div
                key={team.id}
                style={{ borderColor: palette.bg, backgroundColor: palette.lightBg }}
                className="border-2 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <span
                    style={{ backgroundColor: palette.bg }}
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                  />
                  <input
                    type="text"
                    value={nameDrafts[team.id] ?? team.name}
                    maxLength={28}
                    onChange={e => setNameDrafts(prev => ({ ...prev, [team.id]: e.target.value }))}
                    onBlur={commitTeamNames}
                    className="flex-1 min-w-0 bg-white/90 border border-[var(--border)] rounded-lg px-2.5 py-1 text-sm font-black outline-none focus:border-[var(--accent)]"
                  />
                  <span className="text-xs font-extrabold text-[var(--muted)] shrink-0">
                    {members.length}
                  </span>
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
                  onChange={e =>
                    updateSettings({ queueMode: e.target.value as BuzzerSettings['queueMode'] })
                  }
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
            onClick={() => void onRun(() => startBuzzerPlay(sessionId))}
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

  /* ─────────────────────────── LIVE HOST CONSOLE ─────────────────────────── */
  const firstBuzz = boardState.queue[0] ?? null
  const firstTeam = firstBuzz ? boardState.teams.find(t => t.id === firstBuzz.teamId) : null
  const firstPalette = firstTeam ? getTeamPalette(firstTeam.colorIndex) : null
  const sortedTeams = [...boardState.teams].sort((a, b) => b.score - a.score)
  const pts = boardState.settings.pointsPerCorrect
  const pen = boardState.settings.wrongPenalty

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
          onClick={onToggleMute}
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
          onClick={() => void onRun(() => openBuzzer(sessionId))}
          className="w-full py-7 px-6 rounded-3xl bg-[#16a34a] text-white font-black text-2xl shadow-[0_4px_0_#166534] hover:brightness-110 active:translate-y-0.5 transition-all"
        >
          🟢 OPEN BUZZER (Q{boardState.questionNumber + 1})
        </button>
      )}

      {boardState.phase === 'open' && (
        <div className="rounded-3xl bg-[#052e16] text-white border-4 border-[#22c55e] p-6 text-center space-y-4">
          <div className="text-4xl animate-pulse">🔔</div>
          <p className="text-2xl font-black tracking-tight text-green-300">BUZZER IS LIVE!</p>
          <p className="text-xs font-bold opacity-80">
            Listening for {players.length} player phones…
            {boardState.lockedOutTeamIds.length > 0 && (
              <> ({boardState.lockedOutTeamIds.length} team locked out)</>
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
            <p className="text-3xl sm:text-4xl font-black tracking-tight break-words">
              {firstBuzz.guestName}
            </p>
            <p className="text-base font-extrabold opacity-95">{firstTeam.name}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                playHostTone(880, 180, muted, 'sine')
                void onRun(() => judgeBuzzer(sessionId, 'correct'))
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
                  judgeBuzzer(sessionId, boardState.queue.length > 1 ? 'wrong-next' : 'wrong-reopen')
                )
              }}
              className="py-4 px-5 rounded-2xl bg-[#dc2626] text-white font-black text-base shadow-[0_3px_0_#991b1b] hover:brightness-110"
            >
              {boardState.queue.length > 1
                ? `❌ Wrong${pen > 0 ? ` (−${pen})` : ''} → Next in Queue`
                : `❌ Wrong${pen > 0 ? ` (−${pen})` : ''} & Reopen`}
            </button>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void onRun(() => lockBuzzer(sessionId))}
            className="w-full py-2.5 rounded-xl bg-[var(--surface2)] border border-[var(--border)] text-xs font-extrabold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            🔄 Clear & Lock Without Scoring
          </button>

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
                        {pal && (
                          <span style={{ backgroundColor: pal.bg }} className="w-2.5 h-2.5 rounded-full" />
                        )}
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
          <h3 className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">
            🏆 Team Standings
          </h3>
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
                      {(teamMembers.get(team.id) ?? []).length} players
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void onRun(() => adjustBuzzerTeamScore(sessionId, team.id, -pts))}
                    className="w-7 h-7 rounded-lg bg-white border border-[var(--border)] font-black text-xs hover:border-red-400"
                    title={`Subtract ${pts}`}
                  >
                    −
                  </button>
                  <span className="font-mono font-black text-lg min-w-[44px] text-center">
                    {team.score}
                  </span>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void onRun(() => adjustBuzzerTeamScore(sessionId, team.id, pts))}
                    className="w-7 h-7 rounded-lg bg-white border border-[var(--border)] font-black text-xs hover:border-green-500"
                    title={`Add ${pts}`}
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
      <div className="flex flex-wrap gap-2">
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
        <button
          type="button"
          disabled={loading}
          onClick={() => void onRun(() => finishBuzzerSession(sessionId))}
          className="ml-auto px-3.5 py-2.5 rounded-xl bg-[var(--ink)] text-[var(--paper)] text-xs font-extrabold"
        >
          🏁 Finish & Save
        </button>
      </div>
    </div>
  )
}
