'use client'
import { useEffect, useState } from 'react'
import {
  beginMafiaNight,
  getMafiaGmRoster,
  getMafiaRole,
  kickMafiaPlayer,
  markMafiaRoleViewed,
  recordLocalDetectiveCheck,
  resolveMafiaDay,
  resolveMafiaNight,
  undoLastMafiaAction,
  type MafiaEventEntry,
  type MafiaPublic,
} from '@/app/actions/mafia'
import { ROLE_META, type MafiaRole } from '@/lib/mafia'
import { BTN } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type RoleInfo = {
  role: MafiaRole
  fellowMafia: string[]
  detectiveLog: { round: number; targetName: string; isMafia: boolean }[]
}
type GmRosterData = {
  roster: { id: number; guestName: string; role: MafiaRole; alive: boolean }[]
  lastDoctorSaveId: number | null
  detectiveLog: { round: number; targetId: number; targetName: string; isMafia: boolean }[]
  gmLog: MafiaEventEntry[]
}

export default function MafiaModeB({
  sessionId,
  boardState,
  players,
  alivePlayers,
  isHost,
  loading,
  onRun,
  onError,
}: {
  sessionId: string
  boardState: MafiaPublic
  players: Player[]
  alivePlayers: Player[]
  isHost: boolean
  loading: boolean
  onRun: (fn: () => Promise<MafiaPublic>) => Promise<void>
  onError: (msg: string | null) => void
}) {
  const [revealedPlayerId, setRevealedPlayerId] = useState<number | null>(null)
  const [recheckPromptId, setRecheckPromptId] = useState<number | null>(null)
  const [roleCache, setRoleCache] = useState<Record<number, RoleInfo>>({})
  const [gmUnlocked, setGmUnlocked] = useState(false)
  const [gmConfirmOpen, setGmConfirmOpen] = useState(false)
  const [gmData, setGmData] = useState<GmRosterData | null>(null)

  // Refresh-safe mid-night drafts (stored per session + round in localStorage)
  const draftKey = `zuno_mafia_draft_${sessionId}_r${boardState.round}`
  const [mafiaTarget, setMafiaTarget] = useState<number | null>(null)
  const [doctorSave, setDoctorSave] = useState<number | null>(null)
  const [detectiveVerdict, setDetectiveVerdict] = useState<{ targetName: string; isMafia: boolean } | null>(null)
  const [confirmNight, setConfirmNight] = useState(false)
  const [daySelection, setDaySelection] = useState<number | 'none' | 'tie' | null>(null)
  const [confirmDay, setConfirmDay] = useState(false)

  // Load saved mid-night draft on mount / round change
  useEffect(() => {
    setConfirmNight(false)
    setConfirmDay(false)
    setDaySelection(null)
    setDetectiveVerdict(null)
    try {
      const saved = localStorage.getItem(draftKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        setMafiaTarget(typeof parsed.mafiaTarget === 'number' ? parsed.mafiaTarget : null)
        setDoctorSave(typeof parsed.doctorSave === 'number' ? parsed.doctorSave : null)
      } else {
        setMafiaTarget(null)
        setDoctorSave(null)
      }
    } catch {
      setMafiaTarget(null)
      setDoctorSave(null)
    }
  }, [draftKey, boardState.phase])

  // Persist mid-night draft whenever GM taps a name button
  useEffect(() => {
    if (boardState.phase !== 'night') return
    try {
      localStorage.setItem(draftKey, JSON.stringify({ mafiaTarget, doctorSave }))
    } catch {
      // ignore storage errors
    }
  }, [draftKey, boardState.phase, mafiaTarget, doctorSave])

  // Clear local role cache when a new game starts
  useEffect(() => {
    if (boardState.phase === 'roles') {
      setRoleCache({})
      setRevealedPlayerId(null)
      setRecheckPromptId(null)
      setGmUnlocked(false)
    }
  }, [boardState.storyId, boardState.phase])

  // Refresh GM data (lastDoctorSaveId, roles, log) during night so repeat-save guard is live
  useEffect(() => {
    if (!isHost) return
    if (boardState.phase === 'night' || gmUnlocked) {
      getMafiaGmRoster(sessionId).then(setGmData).catch(() => undefined)
    }
  }, [isHost, boardState.phase, boardState.stateKey, gmUnlocked, sessionId])

  const viewedSet = new Set(boardState.viewedRoleIds ?? [])
  const settings = boardState.settings
  const dimCard = settings?.dimRoleCard ?? true
  const doctorId = gmData?.roster.find(r => r.role === 'doctor')?.id ?? null
  const lastSavedId = gmData?.lastDoctorSaveId ?? null
  const hasDoctor = (boardState.composition?.doctor ?? 1) > 0
  const hasDetective = (boardState.composition?.detective ?? 1) > 0

  const handleToggleReveal = async (playerId: number) => {
    if (revealedPlayerId === playerId) {
      setRevealedPlayerId(null)
      if (!viewedSet.has(playerId)) {
        void onRun(() => markMafiaRoleViewed(sessionId, playerId))
      }
      return
    }
    if (viewedSet.has(playerId) && recheckPromptId !== playerId) {
      setRecheckPromptId(playerId)
      return
    }
    setRecheckPromptId(null)
    onError(null)
    setRevealedPlayerId(playerId)
    if (roleCache[playerId]) return
    try {
      const info = await getMafiaRole(sessionId, playerId)
      setRoleCache(prev => ({ ...prev, [playerId]: info }))
    } catch (e) {
      setRevealedPlayerId(null)
      onError(e instanceof Error ? e.message : 'Could not load role.')
    }
  }

  const handleDetectiveCheck = async (targetId: number) => {
    onError(null)
    try {
      const res = await recordLocalDetectiveCheck(sessionId, targetId)
      setDetectiveVerdict({ targetName: res.targetName, isMafia: res.isMafia })
      await onRun(async () => res.state)
      getMafiaGmRoster(sessionId).then(setGmData).catch(() => undefined)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not record Detective check.')
    }
  }

  const nameOf = (id: number | null) =>
    id === null ? 'None' : (players.find(p => p.id === id)?.guestName ?? 'Player')

  const roleCardClass = dimCard
    ? 'rounded-2xl bg-[#16131f] text-[#f3ece2] border-2 border-[#4c3f6e] p-5 text-center space-y-1.5'
    : 'rounded-2xl bg-[var(--cream)] text-[var(--ink)] border-2 border-[var(--accent)] p-5 text-center space-y-1.5'

  return (
    <div className="space-y-4">
      {/* PASS-AROUND ROLE REVEAL */}
      {boardState.phase === 'roles' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--muted)] px-1">
            <span>Pass phone privately to each player</span>
            <span>{viewedSet.size} / {players.length} viewed</span>
          </div>

          {players.map(player => {
            const info = roleCache[player.id]
            const meta = info ? ROLE_META[info.role] : null
            const isRevealed = revealedPlayerId === player.id
            const isViewed = viewedSet.has(player.id)
            const needsRecheckConfirm = recheckPromptId === player.id

            return (
              <div key={player.id} className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-lg truncate">{player.guestName}</span>
                  {isRevealed ? (
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                      Viewing
                    </span>
                  ) : isViewed ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-green-100 text-green-800">
                      ✓ Viewed
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-[var(--muted)]">Not viewed</span>
                  )}
                </div>

                {isRevealed && (
                  <div className={roleCardClass}>
                    {meta && info ? (
                      <>
                        <p className="text-[11px] font-bold uppercase tracking-widest opacity-70">
                          Secret Role (Dim Shield)
                        </p>
                        <p className="text-2xl sm:text-3xl font-black">
                          {meta.emoji} {meta.label}
                        </p>
                        <p className="text-sm font-medium opacity-90 pt-1">{meta.summary}</p>
                        {info.fellowMafia.length > 0 && (
                          <p className="pt-1 text-sm text-red-400 font-extrabold">
                            Fellow Mafia: {info.fellowMafia.join(', ')}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-base font-bold opacity-75 py-2">Loading role…</p>
                    )}
                  </div>
                )}

                {needsRecheckConfirm ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleReveal(player.id)}
                      className="flex-1 py-3 px-4 rounded-xl text-sm font-extrabold bg-[var(--accent)] text-white"
                    >
                      Yes, I am {player.guestName} — Show Role
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecheckPromptId(null)}
                      className="px-4 py-3 rounded-xl text-sm font-bold bg-[var(--surface2)] border border-[var(--border)]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleToggleReveal(player.id)}
                    className={`w-full px-5 py-3.5 rounded-xl text-base font-extrabold select-none transition-all ${
                      isRevealed
                        ? 'bg-[var(--accent)] text-white shadow-[0_2px_0_#b83208]'
                        : isViewed
                          ? 'bg-[var(--surface2)] text-[var(--text)] border border-[var(--border)]'
                          : 'bg-[var(--ink)] text-[var(--paper)] hover:brightness-110'
                    }`}
                  >
                    {isRevealed
                      ? '🙈 Hide & Pass Phone'
                      : isViewed
                        ? '👁️ Re-check Role'
                        : '👁️ Tap to Reveal Role'}
                  </button>
                )}
              </div>
            )
          })}

          {isHost && (
            <button
              type="button"
              onClick={() => void onRun(() => beginMafiaNight(sessionId))}
              disabled={loading || revealedPlayerId !== null}
              className={`w-full ${BTN.primary}`}
            >
              🌙 Begin Night 1 →
            </button>
          )}
        </div>
      )}

      {/* NIGHT PHASE — FAST NAME-BUTTON GM ENTRY */}
      {boardState.phase === 'night' && isHost && (
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-5">
          {/* 1. Mafia Target */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-sm">🔪 1. Mafia Target</h4>
              <span className="text-xs font-bold text-[var(--accent)]">{nameOf(mafiaTarget)}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMafiaTarget(null)}
                className={`px-3 py-2.5 rounded-xl border-2 text-xs font-extrabold transition-all ${
                  mafiaTarget === null
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                    : 'border-[var(--border)] bg-[var(--paper)]'
                }`}
              >
                No Kill
              </button>
              {alivePlayers.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setMafiaTarget(p.id)}
                  className={`px-3 py-2.5 rounded-xl border-2 text-xs font-extrabold truncate transition-all ${
                    mafiaTarget === p.id
                      ? 'border-red-600 bg-red-600 text-white'
                      : 'border-[var(--border)] bg-[var(--paper)] hover:border-red-400'
                  }`}
                >
                  {p.guestName}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Doctor Save */}
          {hasDoctor && (
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <div className="flex items-center justify-between">
                <h4 className="font-black text-sm">🩺 2. Doctor Save</h4>
                <span className="text-xs font-bold text-green-700">{nameOf(doctorSave)}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setDoctorSave(null)}
                  className={`px-3 py-2.5 rounded-xl border-2 text-xs font-extrabold transition-all ${
                    doctorSave === null
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                      : 'border-[var(--border)] bg-[var(--paper)]'
                  }`}
                >
                  No Save
                </button>
                {alivePlayers.map(p => {
                  const blockedRepeat =
                    !(settings?.allowDoctorRepeatSave ?? false) && lastSavedId === p.id
                  const blockedSelf =
                    !(settings?.allowDoctorSelfSave ?? true) && doctorId === p.id
                  const disabled = blockedRepeat || blockedSelf
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setDoctorSave(p.id)}
                      className={`px-3 py-2.5 rounded-xl border-2 text-xs font-extrabold truncate transition-all disabled:opacity-40 disabled:line-through ${
                        doctorSave === p.id
                          ? 'border-green-600 bg-green-600 text-white'
                          : 'border-[var(--border)] bg-[var(--paper)] hover:border-green-500'
                      }`}
                    >
                      {p.guestName}
                      {blockedRepeat ? ' (Last)' : blockedSelf ? ' (Self)' : ''}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* 3. Detective Check (Instant GM Thumbs Up/Down Signal!) */}
          {hasDetective && (
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <h4 className="font-black text-sm">🔍 3. Detective Investigation (GM Signal)</h4>
              <p className="text-xs font-semibold text-[var(--muted)]">
                Tap who the Detective pointed at to see your silent thumbs up / thumbs down signal:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {alivePlayers.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDetectiveCheck(p.id)}
                    className="px-3 py-2.5 rounded-xl border-2 border-[var(--border)] bg-[var(--paper)] hover:border-amber-500 text-xs font-extrabold truncate"
                  >
                    🔍 {p.guestName}
                  </button>
                ))}
              </div>
              {detectiveVerdict && (
                <div
                  className={`rounded-xl p-3.5 text-center font-black text-sm border-2 ${
                    detectiveVerdict.isMafia
                      ? 'bg-red-50 border-red-400 text-red-900'
                      : 'bg-green-50 border-green-400 text-green-900'
                  }`}
                >
                  {detectiveVerdict.isMafia
                    ? `👍 Signal MAFIA — ${detectiveVerdict.targetName} IS MAFIA`
                    : `👎 Signal NOT MAFIA — ${detectiveVerdict.targetName} is innocent`}
                </div>
              )}
            </div>
          )}

          {/* Summary Confirm before Resolving Night */}
          <div className="pt-3 border-t border-[var(--border)]">
            {confirmNight ? (
              <div className="rounded-xl bg-[var(--cream)] border-2 border-[var(--accent)] p-4 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--accent)]">
                  Confirm Night {boardState.round} Summary
                </p>
                <p className="text-sm font-bold">
                  🔪 Mafia → <strong>{nameOf(mafiaTarget)}</strong>
                  {hasDoctor && <> · 🩺 Doctor → <strong>{nameOf(doctorSave)}</strong></>}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setConfirmNight(false)
                      try { localStorage.removeItem(draftKey) } catch {}
                      void onRun(() =>
                        resolveMafiaNight(sessionId, {
                          mafiaTargetId: mafiaTarget,
                          doctorSaveId: hasDoctor ? doctorSave : null,
                        })
                      )
                    }}
                    className={`flex-1 py-2.5 text-sm ${BTN.primary}`}
                  >
                    ☀️ Confirm & Wake Town
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmNight(false)}
                    className="px-4 py-2.5 rounded-xl font-bold text-sm bg-white border-2 border-[var(--border)]"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={() => setConfirmNight(true)}
                className={`w-full ${BTN.primary}`}
              >
                ☀️ Review & Resolve Night {boardState.round} →
              </button>
            )}
          </div>
        </div>
      )}

      {/* DAY PHASE — NAME-BUTTON VOTE OUTCOME + SUMMARY CONFIRM */}
      {boardState.phase === 'day' && isHost && (
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-4">
          <h3 className="font-black text-lg">☀️ Record Town Vote Outcome</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {alivePlayers.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setDaySelection(p.id)}
                className={`px-3 py-3 rounded-xl border-2 text-xs font-extrabold truncate transition-all ${
                  daySelection === p.id
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] bg-[var(--paper)] hover:border-[var(--accent)]'
                }`}
              >
                ⚖️ {p.guestName}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setDaySelection('none')}
              className={`px-3 py-3 rounded-xl border-2 text-xs font-extrabold transition-all ${
                daySelection === 'none'
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                  : 'border-[var(--border)] bg-[var(--surface2)]'
              }`}
            >
              No Elimination
            </button>
            <button
              type="button"
              onClick={() => setDaySelection('tie')}
              className={`px-3 py-3 rounded-xl border-2 text-xs font-extrabold transition-all ${
                daySelection === 'tie'
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                  : 'border-[var(--border)] bg-[var(--surface2)]'
              }`}
            >
              Tie (No Exile)
            </button>
          </div>

          {confirmDay ? (
            <div className="rounded-xl bg-[var(--cream)] border-2 border-[var(--accent)] p-4 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--accent)]">
                Confirm Day {boardState.round} Outcome
              </p>
              <p className="text-sm font-bold">
                {typeof daySelection === 'number'
                  ? `Vote out ${nameOf(daySelection)}?`
                  : daySelection === 'tie'
                    ? 'Record a Tie (no elimination) and move to Night?'
                    : 'Record No Elimination and move to Night?'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setConfirmDay(false)
                    const elimId = typeof daySelection === 'number' ? daySelection : null
                    void onRun(() => resolveMafiaDay(sessionId, elimId))
                  }}
                  className={`flex-1 py-2.5 text-sm ${BTN.primary}`}
                >
                  Confirm & Continue →
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDay(false)}
                  className="px-4 py-2.5 rounded-xl font-bold text-sm bg-white border-2 border-[var(--border)]"
                >
                  Edit
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={loading || daySelection === null}
              onClick={() => setConfirmDay(true)}
              className={`w-full ${BTN.primary}`}
            >
              Review & Confirm Vote →
            </button>
          )}
        </div>
      )}

      {/* GM TOOLBAR: UNDO + GUARDED GM ROSTER & LOG */}
      {isHost && boardState.phase !== 'over' && (
        <div className="bg-[var(--surface2)] border border-[var(--border)] rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {boardState.canUndo && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void onRun(() => undoLastMafiaAction(sessionId))}
                className="px-3.5 py-2 rounded-xl bg-white border-2 border-[var(--border)] hover:border-[var(--accent)] text-xs font-extrabold"
              >
                ↩️ Undo Last Step
              </button>
            )}
            {gmUnlocked ? (
              <button
                type="button"
                onClick={() => setGmUnlocked(false)}
                className="ml-auto px-3.5 py-2 rounded-xl bg-[var(--ink)] text-[var(--paper)] text-xs font-extrabold"
              >
                🔒 Hide GM Roster
              </button>
            ) : gmConfirmOpen ? (
              <div className="ml-auto flex items-center gap-2">
                <span className="text-xs font-bold text-red-700">Screen private?</span>
                <button
                  type="button"
                  onClick={() => {
                    setGmConfirmOpen(false)
                    setGmUnlocked(true)
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-extrabold"
                >
                  Show GM View
                </button>
                <button
                  type="button"
                  onClick={() => setGmConfirmOpen(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-[var(--border)] text-xs font-bold"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setGmConfirmOpen(true)}
                className="ml-auto px-3.5 py-2 rounded-xl bg-white border-2 border-[var(--border)] hover:border-[var(--accent)] text-xs font-extrabold"
              >
                📋 GM Roster & Log
              </button>
            )}
          </div>

          {gmUnlocked && gmData && (
            <div className="bg-[#16131f] text-[#f3ece2] rounded-xl p-4 space-y-3 text-xs">
              <div>
                <p className="font-extrabold uppercase tracking-widest text-amber-300 mb-2">
                  Secret Roster (GM Only)
                </p>
                <ul className="space-y-1.5">
                  {gmData.roster.map(r => (
                    <li key={r.id} className="flex items-center justify-between gap-2">
                      <span className={r.alive ? 'font-bold' : 'line-through opacity-50'}>
                        {r.guestName}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">
                          {ROLE_META[r.role].emoji} {ROLE_META[r.role].label}
                        </span>
                        {r.alive && boardState.phase !== 'roles' && (
                          <button
                            type="button"
                            onClick={() => void onRun(() => kickMafiaPlayer(sessionId, r.id))}
                            className="text-[10px] px-2 py-0.5 rounded bg-white/10 hover:bg-red-600 text-white font-bold"
                          >
                            Left
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {gmData.detectiveLog.length > 0 && (
                <div className="pt-2 border-t border-white/15">
                  <p className="font-extrabold uppercase tracking-widest text-amber-300 mb-1">
                    Detective Checks
                  </p>
                  {gmData.detectiveLog.map((d, i) => (
                    <p key={i}>
                      Night {d.round}: <strong>{d.targetName}</strong> →{' '}
                      {d.isMafia ? '🔪 MAFIA' : '🏡 Not Mafia'}
                    </p>
                  ))}
                </div>
              )}

              {gmData.gmLog.length > 0 && (
                <div className="pt-2 border-t border-white/15 max-h-36 overflow-y-auto space-y-1">
                  <p className="font-extrabold uppercase tracking-widest text-amber-300 mb-1">
                    GM Event Log
                  </p>
                  {gmData.gmLog.map((entry, i) => (
                    <p key={i} className="opacity-85">
                      <strong>{entry.phase}:</strong> {entry.summary}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
