'use client'
import { useEffect, useState } from 'react'
import {
  advanceMafiaNightStep,
  beginMafiaNight,
  castMafiaVote,
  claimMafiaHost,
  getMafiaRole,
  kickMafiaPlayer,
  markMafiaRoleViewed,
  resolveMafiaDay,
  resolveMafiaNight,
  submitMafiaNightAction,
  transferMafiaHost,
  undoLastMafiaAction,
  type MafiaPublic,
} from '@/app/actions/mafia'
import { ROLE_META, type MafiaRole } from '@/lib/mafia'
import { BTN } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type RoleInfo = {
  role: MafiaRole
  fellowMafia: string[]
  mafiaPicks: { mafiaName: string; targetId: number; targetName: string }[]
  detectiveLog: { round: number; targetName: string; isMafia: boolean }[]
  lastDoctorSaveId: number | null
}

export default function MafiaModeA({
  sessionId,
  boardState,
  players,
  alivePlayers,
  isController,
  myPlayerId,
  loading,
  onRun,
  onError,
}: {
  sessionId: string
  boardState: MafiaPublic
  players: Player[]
  alivePlayers: Player[]
  isController: boolean
  myPlayerId: number | null
  loading: boolean
  onRun: (fn: () => Promise<MafiaPublic>) => Promise<void>
  onError: (msg: string | null) => void
}) {
  const [roleRevealed, setRoleRevealed] = useState(false)
  const [myRole, setMyRole] = useState<RoleInfo | null>(null)
  const [myBallot, setMyBallot] = useState<number | 'skip' | undefined>(undefined)
  const [investigationNote, setInvestigationNote] = useState<string | null>(null)
  const [confirmResolve, setConfirmResolve] = useState(false)
  const [showHostTools, setShowHostTools] = useState(false)
  const [confirmClaimHost, setConfirmClaimHost] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const aliveSet = new Set(boardState.aliveIds)
  const iAmAlive = myPlayerId !== null && aliveSet.has(myPlayerId)
  const settings = boardState.settings
  const dimCard = settings?.dimRoleCard ?? true

  // Tick timer for night step deadline & day discussion timer
  useEffect(() => {
    if (boardState.phase !== 'night' && boardState.phase !== 'day') return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [boardState.phase])

  // Reset per-round local UI state
  useEffect(() => {
    setConfirmResolve(false)
    setInvestigationNote(null)
    if (boardState.phase !== 'day') setMyBallot(undefined)
  }, [boardState.phase, boardState.round, boardState.revoteCandidates?.length])

  // Keep own private role & fellow Mafia picks synced
  useEffect(() => {
    if (myPlayerId === null) return
    getMafiaRole(sessionId, myPlayerId)
      .then(setMyRole)
      .catch(() => undefined)
  }, [sessionId, myPlayerId, boardState.stateKey])

  const handleToggleMyRole = async () => {
    if (myPlayerId === null) return
    if (roleRevealed) {
      setRoleRevealed(false)
      if (!(boardState.viewedRoleIds ?? []).includes(myPlayerId)) {
        void onRun(() => markMafiaRoleViewed(sessionId, myPlayerId))
      }
      return
    }
    setRoleRevealed(true)
    if (!myRole) {
      try {
        setMyRole(await getMafiaRole(sessionId, myPlayerId))
      } catch (e) {
        onError(e instanceof Error ? e.message : 'Could not load your role.')
      }
    }
  }

  const handleNightPick = async (targetId: number) => {
    if (myPlayerId === null) return
    onError(null)
    try {
      const res = await submitMafiaNightAction(sessionId, myPlayerId, targetId)
      if (res.investigation) {
        setInvestigationNote(
          `${res.investigation.targetName} is ${res.investigation.isMafia ? '🔪 MAFIA!' : '🏡 Not Mafia.'}`
        )
      }
      await onRun(async () => res.state)
      getMafiaRole(sessionId, myPlayerId).then(setMyRole).catch(() => undefined)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not submit night action.')
    }
  }

  const handleCastVote = async (target: number | null) => {
    if (myPlayerId === null) return
    setMyBallot(target === null ? 'skip' : target)
    await onRun(() => castMafiaVote(sessionId, myPlayerId, target))
  }

  const roleCardClass = dimCard
    ? 'rounded-2xl bg-[#16131f] text-[#f3ece2] border-2 border-[#4c3f6e] p-5 text-center space-y-1.5'
    : 'rounded-2xl bg-[var(--cream)] text-[var(--ink)] border-2 border-[var(--accent)] p-5 text-center space-y-1.5'

  const nightStep = boardState.nightStep ?? 'mafia'
  const stepSecsLeft =
    boardState.nightStepDeadlineMs ? Math.max(0, Math.ceil((boardState.nightStepDeadlineMs - now) / 1000)) : null
  const isMyNightTurn =
    boardState.phase === 'night' &&
    iAmAlive &&
    myRole !== null &&
    myRole.role !== 'villager' &&
    nightStep === myRole.role

  const votedCount = (boardState.votedPlayerIds ?? []).length
  const candidatePlayers = boardState.revoteCandidates
    ? alivePlayers.filter(p => boardState.revoteCandidates?.includes(p.id))
    : alivePlayers

  const daySecsLeft =
    boardState.dayEndsAtMs ? Math.max(0, Math.ceil((boardState.dayEndsAtMs - now) / 1000)) : null

  return (
    <div className="space-y-4">
      {/* DEAD SPECTATOR BANNER */}
      {myPlayerId !== null && !iAmAlive && boardState.phase !== 'over' && (
        <div className="rounded-xl bg-[#1a1625] text-[#d9cfc1] border border-[#3a314c] px-4 py-3 text-center text-xs font-bold">
          👻 You were eliminated — Spectating quietly (no night actions or votes).
        </div>
      )}

      {/* ROLE REVEAL PHASE */}
      {boardState.phase === 'roles' && (
        <div className="space-y-4">
          {myPlayerId !== null ? (
            <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-base">
                  {players.find(p => p.id === myPlayerId)?.guestName ?? 'Your Role'}
                </span>
                <span className="text-xs font-bold text-[var(--muted)]">
                  {(boardState.viewedRoleIds ?? []).length}/{players.length} viewed
                </span>
              </div>

              {roleRevealed && (
                <div className={roleCardClass}>
                  {myRole ? (
                    <>
                      <p className="text-[11px] font-bold uppercase tracking-widest opacity-70">
                        Private Role · Keep Hidden
                      </p>
                      <p className="text-2xl sm:text-3xl font-black">
                        {ROLE_META[myRole.role].emoji} {ROLE_META[myRole.role].label}
                      </p>
                      <p className="text-sm font-medium opacity-90 pt-1">{ROLE_META[myRole.role].summary}</p>
                      {myRole.fellowMafia.length > 0 && (
                        <p className="pt-1 text-sm text-red-400 font-extrabold">
                          Fellow Mafia: {myRole.fellowMafia.join(', ')}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm font-bold opacity-70 py-2">Loading your role…</p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleToggleMyRole()}
                className={`w-full px-5 py-3.5 rounded-xl text-base font-extrabold select-none transition-all ${
                  roleRevealed
                    ? 'bg-[var(--accent)] text-white shadow-[0_2px_0_#b83208]'
                    : 'bg-[var(--ink)] text-[var(--paper)] hover:brightness-110'
                }`}
              >
                {roleRevealed ? '🙈 Tap to Hide Role' : '👁️ Tap to Reveal My Role'}
              </button>
            </div>
          ) : (
            <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 text-center text-sm font-bold text-[var(--muted)]">
              Host View (not playing): {(boardState.viewedRoleIds ?? []).length} / {players.length} players have viewed their role.
            </div>
          )}

          {isController && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void onRun(() => beginMafiaNight(sessionId))}
              className={`w-full ${BTN.primary}`}
            >
              🌙 Begin Night 1 →
            </button>
          )}
        </div>
      )}

      {/* NIGHT PHASE — SEQUENTIAL ANTI-TELL UI */}
      {boardState.phase === 'night' && (
        <div className="space-y-4">
          {isMyNightTurn && myRole ? (
            <div className="bg-[#16131f] text-[#f3ece2] border-2 border-[#6a5599] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-lg text-amber-300">
                  {ROLE_META[myRole.role].emoji} {ROLE_META[myRole.role].label} Turn
                </h3>
                {stepSecsLeft !== null && (
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white/10">
                    {stepSecsLeft}s
                  </span>
                )}
              </div>
              <p className="text-xs font-medium opacity-85">{ROLE_META[myRole.role].summary}</p>

              {myRole.role === 'mafia' && myRole.mafiaPicks.length > 0 && (
                <div className="rounded-xl bg-red-950/60 border border-red-700/60 p-2.5 text-xs font-bold text-red-200">
                  Mafia picks:{' '}
                  {myRole.mafiaPicks.map(p => `${p.mafiaName} → ${p.targetName}`).join(' · ')}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {alivePlayers.map(p => {
                  const isSelf = p.id === myPlayerId
                  const blockedSelf =
                    (myRole.role === 'detective' && isSelf) ||
                    (myRole.role === 'doctor' && !(settings?.allowDoctorSelfSave ?? true) && isSelf)
                  const blockedRepeat =
                    myRole.role === 'doctor' &&
                    !(settings?.allowDoctorRepeatSave ?? false) &&
                    myRole.lastDoctorSaveId === p.id
                  const blockedFellowMafia =
                    myRole.role === 'mafia' && (isSelf || myRole.fellowMafia.includes(p.guestName))
                  const disabled = loading || blockedSelf || blockedRepeat || blockedFellowMafia
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleNightPick(p.id)}
                      className="px-3 py-3 rounded-xl border-2 border-white/20 bg-white/10 hover:border-amber-300 font-bold text-sm disabled:opacity-35"
                    >
                      {p.guestName}
                      {blockedRepeat ? ' (Last)' : ''}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : (
            /* Identical neutral dim screen for all sleeping / non-acting players (anti-tell!) */
            <div className="bg-[#16131f] text-[#d9cfc1] border-2 border-[#2d263d] rounded-2xl p-7 text-center space-y-2">
              <p className="text-3xl">🌙</p>
              <p className="font-bold text-base">The town sleeps…</p>
              <p className="text-xs opacity-75">
                Keep your phone dim or face-down until Dawn breaks.
              </p>
            </div>
          )}

          {investigationNote && (
            <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3.5 text-sm font-black text-amber-950 text-center">
              🔍 Investigation Result: {investigationNote}
            </div>
          )}

          {myRole?.role === 'detective' && myRole.detectiveLog.length > 0 && (
            <div className="rounded-xl bg-white border border-[var(--border)] p-3 text-xs space-y-1">
              <p className="font-extrabold uppercase tracking-widest text-[var(--muted)]">
                🔍 Your Detective Notebook
              </p>
              {myRole.detectiveLog.map((entry, idx) => (
                <p key={idx} className="font-semibold">
                  Night {entry.round}: <strong>{entry.targetName}</strong> →{' '}
                  {entry.isMafia ? '🔪 MAFIA' : '🏡 Not Mafia'}
                </p>
              ))}
            </div>
          )}

          {isController && (
            <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[var(--muted)]">
                <span>Night Turn: {nightStep === 'ready' ? 'All Steps Done' : nightStep}</span>
                {stepSecsLeft !== null && nightStep !== 'ready' && <span>⏱️ {stepSecsLeft}s</span>}
              </div>

              {nightStep !== 'ready' ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void onRun(() => advanceMafiaNightStep(sessionId))}
                  className={`w-full py-2.5 text-sm ${BTN.secondary}`}
                >
                  Next Night Step (Skip / Timeout) →
                </button>
              ) : confirmResolve ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setConfirmResolve(false)
                      void onRun(() => resolveMafiaNight(sessionId))
                    }}
                    className={`flex-1 py-2.5 text-sm ${BTN.primary}`}
                  >
                    ☀️ Confirm & Wake Town
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResolve(false)}
                    className="px-4 py-2.5 rounded-xl bg-white border border-[var(--border)] text-sm font-bold"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setConfirmResolve(true)}
                  className={`w-full ${BTN.primary}`}
                >
                  ☀️ Wake Town & Resolve Night →
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* DAY PHASE — SECRET BALLOT VOTING */}
      {boardState.phase === 'day' && (
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-black text-lg">
              {boardState.revoteCandidates ? '⚖️ Tie Revote (Secret Ballot)' : '☀️ Secret Ballot Vote'}
            </h3>
            {daySecsLeft !== null && (
              <span className={`font-mono text-sm font-black px-2.5 py-1 rounded-full ${daySecsLeft <= 15 ? 'bg-red-100 text-red-700' : 'bg-[var(--cream)] text-[var(--ink)]'}`}>
                ⏱️ {Math.floor(daySecsLeft / 60)}:{String(daySecsLeft % 60).padStart(2, '0')}
              </span>
            )}
          </div>

          <p className="text-xs font-semibold text-[var(--muted)]">
            Votes stay hidden until the ballot closes ({votedCount} / {alivePlayers.length} voted). You can change your vote anytime before tally.
          </p>

          {boardState.lastVoteTally && boardState.revoteCandidates && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs font-bold text-amber-900">
              Previous ballot tied! Vote only among the tied players below.
            </div>
          )}

          {iAmAlive ? (
            <div className="space-y-2">
              {candidatePlayers.map(p => {
                const selected = myBallot === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleCastVote(p.id)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 font-bold text-sm transition-all ${
                      selected
                        ? 'border-[var(--accent)] bg-orange-50 text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--paper)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span>{p.guestName}</span>
                    <span className="text-xs">{selected ? '✓ Your Secret Vote' : 'Tap to Vote'}</span>
                  </button>
                )
              })}
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleCastVote(null)}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 font-bold text-sm transition-all ${
                  myBallot === 'skip'
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                    : 'border-[var(--border)] bg-[var(--surface2)]'
                }`}
              >
                <span>Skip / Abstain</span>
                <span className="text-xs">{myBallot === 'skip' ? '✓ Selected' : ''}</span>
              </button>
            </div>
          ) : (
            <p className="text-xs font-bold text-[var(--muted)] text-center py-2">
              Living players are casting secret ballots ({votedCount}/{alivePlayers.length})…
            </p>
          )}

          {isController && (
            confirmResolve ? (
              <div className="rounded-xl bg-[var(--cream)] border-2 border-[var(--accent)] p-3.5 space-y-2.5">
                <p className="text-xs font-bold">
                  Close ballot with {votedCount} / {alivePlayers.length} votes cast and reveal tally?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setConfirmResolve(false)
                      void onRun(() => resolveMafiaDay(sessionId))
                    }}
                    className={`flex-1 py-2.5 text-sm ${BTN.primary}`}
                  >
                    ⚖️ Confirm & Tally
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResolve(false)}
                    className="px-4 py-2.5 rounded-xl bg-white border border-[var(--border)] text-sm font-bold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={() => setConfirmResolve(true)}
                className={`w-full ${BTN.primary}`}
              >
                ⚖️ Close Ballot & Count Votes →
              </button>
            )
          )}
        </div>
      )}

      {/* HOST TRANSFER / UNDO / DISCONNECT RECOVERY */}
      {boardState.phase !== 'over' && (
        <div className="bg-[var(--surface2)] border border-[var(--border)] rounded-2xl p-3.5 space-y-2.5 text-xs">
          {isController ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {boardState.canUndo && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void onRun(() => undoLastMafiaAction(sessionId))}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[var(--border)] font-extrabold"
                  >
                    ↩️ Undo Last Step
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHostTools(prev => !prev)}
                  className="ml-auto font-bold text-[var(--muted)] hover:text-[var(--accent)]"
                >
                  {showHostTools ? 'Hide Host Tools ▲' : '👑 Host Tools (Transfer / Kick) ▼'}
                </button>
              </div>

              {showHostTools && (
                <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
                  <div>
                    <p className="font-bold mb-1">Transfer host controls to another player:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {players
                        .filter(p => p.id !== myPlayerId)
                        .map(p => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={loading}
                            onClick={() => void onRun(() => transferMafiaHost(sessionId, p.id))}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[var(--border)] font-bold hover:border-[var(--accent)]"
                          >
                            👑 {p.guestName}
                          </button>
                        ))}
                    </div>
                  </div>
                  <div>
                    <p className="font-bold mb-1 text-red-700">Remove disconnected player:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {alivePlayers.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          disabled={loading}
                          onClick={() => void onRun(() => kickMafiaPlayer(sessionId, p.id))}
                          className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 font-bold"
                        >
                          × {p.guestName}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            myPlayerId !== null && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted)] font-semibold">Host disconnected?</span>
                {confirmClaimHost ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setConfirmClaimHost(false)
                        void onRun(() => claimMafiaHost(sessionId))
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-extrabold"
                    >
                      Confirm Takeover
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClaimHost(false)}
                      className="px-2 py-1 rounded-lg bg-white border border-[var(--border)] font-bold"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClaimHost(true)}
                    className="font-bold text-[var(--accent)] hover:underline"
                  >
                    Take Over Host Controls
                  </button>
                )}
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
}
