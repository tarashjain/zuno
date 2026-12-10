'use client'
import { useEffect, useMemo, useState } from 'react'
import {
  beginMafiaNight,
  castMafiaVote,
  getMafiaRole,
  resolveMafiaDay,
  resolveMafiaNight,
  startMafiaGame,
  submitMafiaNightAction,
  type MafiaPublic,
} from '@/app/actions/mafia'
import { getMafiaStory, MAFIA_STORIES, ROLE_META, type MafiaRole } from '@/lib/mafia'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import { BTN, GameAlert, GameHero, GameOverCard } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }
type RoleInfo = {
  role: MafiaRole
  fellowMafia: string[]
  detectiveLog: { round: number; targetName: string; isMafia: boolean }[]
}

export default function MafiaBoard({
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
  initialBoardState?: MafiaPublic | null
}) {
  const isLocal = session.mode === 'local'
  const { boardState, replaceBoardState, players } = useLiveBoard<MafiaPublic | null, Player>(
    session.id,
    initialBoardState?.kind === 'mafia' ? initialBoardState : null,
    initialPlayers
  )
  const [holding, setHolding] = useState<Record<number, boolean>>({})
  const [roleCache, setRoleCache] = useState<Record<number, RoleInfo>>({})
  const [localNightTarget, setLocalNightTarget] = useState<string>('')
  const [localDoctorSave, setLocalDoctorSave] = useState<string>('')
  const [localDayElim, setLocalDayElim] = useState<string>('')
  const [selectedStoryId, setSelectedStoryId] = useState<string>('random')
  const [showStoryLog, setShowStoryLog] = useState(false)
  const [investigationNote, setInvestigationNote] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const aliveSet = useMemo(() => new Set(boardState?.aliveIds ?? []), [boardState?.aliveIds])
  const alivePlayers = useMemo(() => players.filter(p => aliveSet.has(p.id)), [players, aliveSet])
  const voteCounts = useMemo(() => {
    const counts = new Map<number, number>()
    if (!boardState) return counts
    for (const target of Object.values(boardState.votes)) {
      if (target !== null) counts.set(target, (counts.get(target) ?? 0) + 1)
    }
    return counts
  }, [boardState])
  const myRole = myPlayerId !== null ? roleCache[myPlayerId] : undefined
  const iAmAlive = myPlayerId !== null && aliveSet.has(myPlayerId)

  // Reset local selects on phase/round transitions
  useEffect(() => {
    setLocalNightTarget('')
    setLocalDoctorSave('')
    setLocalDayElim('')
    setInvestigationNote(null)
  }, [boardState?.phase, boardState?.round])

  // Clear cached roles if a brand new match starts
  useEffect(() => {
    if (boardState?.phase === 'roles') {
      setRoleCache({})
      setHolding({})
    }
  }, [boardState?.stateKey, boardState?.phase])

  // Auto-load own role in share-code mode during night so action UI knows role
  useEffect(() => {
    if (isLocal || !boardState || !myPlayerId || roleCache[myPlayerId]) return
    getMafiaRole(session.id, myPlayerId)
      .then(info => setRoleCache(prev => ({ ...prev, [myPlayerId]: info })))
      .catch(() => undefined)
  }, [isLocal, boardState, myPlayerId, roleCache, session.id])

  const run = async (fn: () => Promise<MafiaPublic>) => {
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

  const peekRole = async (playerId: number) => {
    setHolding(prev => ({ ...prev, [playerId]: true }))
    if (roleCache[playerId]) return
    try {
      const info = await getMafiaRole(session.id, playerId)
      setRoleCache(prev => ({ ...prev, [playerId]: info }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load role.')
    }
  }

  const submitNight = async (targetId: number) => {
    if (myPlayerId === null) return
    setLoading(true)
    setError(null)
    try {
      const res = await submitMafiaNightAction(session.id, myPlayerId, targetId)
      replaceBoardState(res.state)
      if (res.investigation) {
        setInvestigationNote(
          `${res.investigation.targetName} is ${res.investigation.isMafia ? '🔪 MAFIA!' : '🏡 Innocent.'}`
        )
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit night action.')
    } finally {
      setLoading(false)
    }
  }

  if (!boardState) {
    const canStart = players.length >= 4
    const previewStory = selectedStoryId === 'random' ? null : getMafiaStory(selectedStoryId)
    return (
      <div className="max-w-xl mx-auto">
        <GameHero
          emoji="🌙"
          title="Mafia"
          description="Pick a story for the Game Master to narrate aloud. Secret roles are dealt privately—survive the night and vote out the Mafia by day!"
        />
        {!canStart && (
          <p className="text-center text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4">
            Add at least 4 players to play Mafia.
          </p>
        )}
        {isHost ? (
          <div className="space-y-4">
            <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">
                  🎙️ Choose a Story to Narrate
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedStoryId('random')}
                  className={`text-xs font-bold px-2.5 py-1 rounded-full border transition-colors ${
                    selectedStoryId === 'random'
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-[var(--cream)] text-[var(--text)] border-[var(--border)] hover:border-[var(--accent)]'
                  }`}
                >
                  🎲 Surprise Me
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {MAFIA_STORIES.map(story => {
                  const active = selectedStoryId === story.id
                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => setSelectedStoryId(story.id)}
                      className={`text-left p-3 rounded-xl border-2 transition-all ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--cream)] shadow-sm'
                          : 'border-[var(--border)] bg-[var(--paper)] hover:border-[var(--accent)]/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-black text-sm">
                        <span className="text-lg">{story.emoji}</span>
                        <span className="truncate">{story.title}</span>
                      </div>
                      <p className="text-xs font-medium text-[var(--muted)] mt-1 leading-snug">
                        {story.tagline}
                      </p>
                    </button>
                  )
                })}
              </div>

              {previewStory && (
                <div className="rounded-xl bg-[var(--cream)] border border-[var(--border)] p-3.5 text-xs sm:text-sm leading-relaxed text-[var(--text)]">
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--muted)] mb-1">
                    Opening Preview
                  </p>
                  <p className="italic">&ldquo;{previewStory.opening}&rdquo;</p>
                </div>
              )}
            </div>

            <button
              onClick={() => run(() => startMafiaGame(session.id, selectedStoryId))}
              disabled={loading || !canStart}
              className={`w-full ${BTN.primary}`}
            >
              🃏 Deal Secret Roles →
            </button>
          </div>
        ) : (
          <p className="text-center py-8 font-bold text-[var(--muted)]">Waiting for the host to choose a story and deal roles…</p>
        )}
        <div className="mt-4"><GameAlert message={error} /></div>
      </div>
    )
  }

  const visibleRolePlayers = isLocal ? players : players.filter(p => p.id === myPlayerId)
  const activeStory = getMafiaStory(boardState.storyId)
  const storyLog = boardState.storyLog ?? []
  const currentNarration = boardState.narration ?? (boardState.phase === 'roles' ? activeStory.opening : null)

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* Phase banner */}
      <div className={`rounded-2xl p-5 border-2 ${boardState.phase === 'night' ? 'bg-[var(--ink)] text-[var(--paper)] border-[var(--ink)]' : 'bg-[var(--cream)] border-[var(--border)]'}`}>
        <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest opacity-75 mb-1">
          <span>
            {boardState.phase === 'roles' ? '🃏 Secret Roles'
              : boardState.phase === 'night' ? `🌙 Night ${boardState.round}`
              : boardState.phase === 'day' ? `☀️ Day ${boardState.round}`
              : '🏁 Game Over'}
          </span>
          <span>{boardState.aliveIds.length} alive</span>
        </div>
        {boardState.lastAnnouncement && (
          <p className="font-bold text-sm sm:text-base mt-1">{boardState.lastAnnouncement}</p>
        )}
      </div>

      {/* Game Master Narration Script */}
      {currentNarration && (
        <div className={`rounded-2xl p-5 border-2 space-y-2.5 ${
          boardState.phase === 'night'
            ? 'bg-[#1a1625] text-[#f5efe6] border-[#3a314c]'
            : 'bg-white border-[var(--border)] shadow-sm'
        }`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className={`text-[11px] font-extrabold uppercase tracking-widest ${
              boardState.phase === 'night' ? 'text-amber-300' : 'text-[var(--accent)]'
            }`}>
              🎙️ Read Aloud · {activeStory.emoji} {activeStory.title}
            </span>
            {storyLog.length > 1 && (
              <button
                type="button"
                onClick={() => setShowStoryLog(prev => !prev)}
                className={`text-[11px] font-bold underline underline-offset-2 ${
                  boardState.phase === 'night' ? 'text-[#d9cfc1]' : 'text-[var(--muted)] hover:text-[var(--accent)]'
                }`}
              >
                {showStoryLog ? 'Hide story log' : `📖 Story so far (${storyLog.length})`}
              </button>
            )}
          </div>
          <p className="text-sm sm:text-base leading-relaxed italic font-medium">
            &ldquo;{currentNarration}&rdquo;
          </p>
          {showStoryLog && storyLog.length > 1 && (
            <div className={`pt-3 mt-2 border-t space-y-2.5 max-h-56 overflow-y-auto ${
              boardState.phase === 'night' ? 'border-white/15' : 'border-[var(--border)]'
            }`}>
              {storyLog.map((beat, idx) => (
                <div key={`${beat.round}-${beat.label}-${idx}`} className="text-xs leading-relaxed">
                  <span className="font-extrabold uppercase tracking-wider opacity-75">{beat.label}: </span>
                  <span>{beat.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ROLE REVEAL PHASE */}
      {boardState.phase === 'roles' && (
        <div className="space-y-3">
          {visibleRolePlayers.map(player => {
            const info = roleCache[player.id]
            const meta = info ? ROLE_META[info.role] : null
            const isHolding = !!holding[player.id]
            return (
              <div key={player.id} className="bg-white border-2 border-[var(--border)] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-extrabold text-lg truncate">{player.guestName}</span>
                  <button
                    onPointerDown={() => void peekRole(player.id)}
                    onPointerUp={() => setHolding(prev => ({ ...prev, [player.id]: false }))}
                    onPointerLeave={() => setHolding(prev => ({ ...prev, [player.id]: false }))}
                    className={`px-4 py-2 rounded-lg text-sm font-bold select-none transition-all ${isHolding ? 'bg-[var(--accent)] text-white' : 'bg-[var(--ink)] text-[var(--paper)]'}`}
                  >
                    {isHolding ? (meta ? `${meta.emoji} ${meta.label}` : 'Loading…') : 'Hold to Reveal Role'}
                  </button>
                </div>
                {isHolding && meta && info && (
                  <div className="rounded-lg bg-[var(--surface2)] p-3 text-xs font-semibold text-[var(--text)]">
                    <p>{meta.summary}</p>
                    {info.fellowMafia.length > 0 && (
                      <p className="mt-1 text-red-700 font-bold">Fellow Mafia: {info.fellowMafia.join(', ')}</p>
                    )}
                  </div>
                )}
              </div>
            )
          })}

          {isHost && (
            <button
              onClick={() => run(() => beginMafiaNight(session.id))}
              disabled={loading}
              className="w-full py-3.5 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110 disabled:opacity-50 shadow-[0_2px_0_#b83208]"
            >
              🌙 Begin Night 1 →
            </button>
          )}
        </div>
      )}

      {/* NIGHT PHASE */}
      {boardState.phase === 'night' && (
        <div className="space-y-4">
          {isLocal ? (
            isHost && (
              <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-4">
                <p className="text-xs font-semibold text-[var(--muted)] bg-[var(--cream)] border border-[var(--border)] rounded-xl px-3.5 py-2.5 leading-relaxed">
                  <strong>GM Cues:</strong> &ldquo;Everyone close your eyes… Mafia, wake up and point to your target… Mafia sleep. Doctor, wake up and point to who you save… Doctor sleep. Detective, wake up and point to investigate…&rdquo;
                </p>
                <label className="block text-sm font-bold">
                  🔪 Mafia Target
                  <select
                    value={localNightTarget}
                    onChange={e => setLocalNightTarget(e.target.value)}
                    className="mt-1 w-full rounded-xl border-2 border-[var(--border)] bg-[var(--paper)] p-3 font-semibold"
                  >
                    <option value="">No elimination</option>
                    {alivePlayers.map(p => <option key={p.id} value={p.id}>{p.guestName}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-bold">
                  🩺 Doctor Save (optional)
                  <select
                    value={localDoctorSave}
                    onChange={e => setLocalDoctorSave(e.target.value)}
                    className="mt-1 w-full rounded-xl border-2 border-[var(--border)] bg-[var(--paper)] p-3 font-semibold"
                  >
                    <option value="">No save</option>
                    {alivePlayers.map(p => <option key={p.id} value={p.id}>{p.guestName}</option>)}
                  </select>
                </label>
                <button
                  onClick={() => run(() => resolveMafiaNight(session.id, {
                    mafiaTargetId: localNightTarget ? Number(localNightTarget) : null,
                    doctorSaveId: localDoctorSave ? Number(localDoctorSave) : null,
                  }))}
                  disabled={loading}
                  className="w-full py-3 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110 shadow-[0_2px_0_#b83208]"
                >
                  ☀️ Resolve Night →
                </button>
              </div>
            )
          ) : (
            <>
              {iAmAlive && myRole && myRole.role !== 'villager' ? (
                <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-3">
                  <h3 className="font-black text-lg">
                    {ROLE_META[myRole.role].emoji} {ROLE_META[myRole.role].label} Action
                  </h3>
                  <p className="text-xs font-semibold text-[var(--muted)]">{ROLE_META[myRole.role].summary}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {alivePlayers.map(p => (
                      <button
                        key={p.id}
                        onClick={() => void submitNight(p.id)}
                        disabled={loading}
                        className="px-3 py-2.5 rounded-xl border-2 border-[var(--border)] bg-[var(--paper)] font-bold text-sm hover:border-[var(--accent)] disabled:opacity-50"
                      >
                        {p.guestName}
                      </button>
                    ))}
                  </div>
                  {investigationNote && (
                    <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-sm font-bold text-amber-900">
                      🔍 Result: {investigationNote}
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-6 text-center">
                  <p className="font-bold text-[var(--muted)]">
                    {iAmAlive ? '😴 You are asleep while night roles take their actions…' : '👻 You have been eliminated — watch the game unfold.'}
                  </p>
                </div>
              )}

              {isHost && (
                <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    <span className={`px-2.5 py-1 rounded-full ${boardState.nightSubmitted.mafia ? 'bg-green-100 text-green-800' : 'bg-white text-[var(--muted)]'}`}>
                      Mafia {boardState.nightSubmitted.mafia ? '✓' : '…'}
                    </span>
                    <span className={`px-2.5 py-1 rounded-full ${boardState.nightSubmitted.doctor ? 'bg-green-100 text-green-800' : 'bg-white text-[var(--muted)]'}`}>
                      Doctor {boardState.nightSubmitted.doctor ? '✓' : '…'}
                    </span>
                    <span className={`px-2.5 py-1 rounded-full ${boardState.nightSubmitted.detective ? 'bg-green-100 text-green-800' : 'bg-white text-[var(--muted)]'}`}>
                      Detective {boardState.nightSubmitted.detective ? '✓' : '…'}
                    </span>
                  </div>
                  <button
                    onClick={() => run(() => resolveMafiaNight(session.id))}
                    disabled={loading}
                    className="w-full py-3 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110 shadow-[0_2px_0_#b83208]"
                  >
                    ☀️ Wake Town & Resolve Night →
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* DAY PHASE */}
      {boardState.phase === 'day' && (
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-4">
          <h3 className="font-black text-lg">☀️ Town Discussion & Vote</h3>
          {isLocal ? (
            isHost && (
              <>
                <label className="block text-sm font-bold">
                  Who did the town vote out?
                  <select
                    value={localDayElim}
                    onChange={e => setLocalDayElim(e.target.value)}
                    className="mt-1 w-full rounded-xl border-2 border-[var(--border)] bg-[var(--paper)] p-3 font-semibold"
                  >
                    <option value="">No one (tie / skip)</option>
                    {alivePlayers.map(p => <option key={p.id} value={p.id}>{p.guestName}</option>)}
                  </select>
                </label>
                <button
                  onClick={() => run(() => resolveMafiaDay(session.id, localDayElim ? Number(localDayElim) : null))}
                  disabled={loading}
                  className="w-full py-3 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110 shadow-[0_2px_0_#b83208]"
                >
                  Confirm Vote & Continue →
                </button>
              </>
            )
          ) : (
            <>
              <div className="space-y-2">
                {alivePlayers.map(p => {
                  const myVote = myPlayerId !== null ? boardState.votes[String(myPlayerId)] : undefined
                  const selected = myVote === p.id
                  const votes = voteCounts.get(p.id) ?? 0
                  return (
                    <button
                      key={p.id}
                      onClick={() => myPlayerId !== null && void run(() => castMafiaVote(session.id, myPlayerId, selected ? null : p.id))}
                      disabled={!iAmAlive || loading}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 font-bold text-sm transition-all ${selected ? 'border-[var(--accent)] bg-orange-50' : 'border-[var(--border)] bg-[var(--paper)] hover:border-[var(--accent)]'}`}
                    >
                      <span>{p.guestName}</span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--surface2)]">{votes} vote{votes !== 1 ? 's' : ''}</span>
                    </button>
                  )
                })}
              </div>
              {isHost && (
                <button
                  onClick={() => run(() => resolveMafiaDay(session.id))}
                  disabled={loading}
                  className="w-full py-3 bg-[var(--accent)] text-white rounded-xl font-bold hover:brightness-110 shadow-[0_2px_0_#b83208]"
                >
                  ⚖️ Count Votes & Eliminate →
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* GAME OVER */}
      {boardState.phase === 'over' && (
        <GameOverCard
          emoji={boardState.winner === 'town' ? '🏆' : '🔪'}
          title={boardState.winner === 'town' ? 'Town Wins!' : 'Mafia Wins!'}
        >
          <ul className="bg-white/10 rounded-xl divide-y divide-white/10 text-left">
            {players.map(p => {
              const role = boardState.revealedRoles[String(p.id)]
              const meta = role ? ROLE_META[role] : null
              return (
                <li key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm font-bold">
                  <span>{p.guestName}</span>
                  <span>{meta ? `${meta.emoji} ${meta.label}` : '—'}</span>
                </li>
              )
            })}
          </ul>
          {isHost && (
            <div className="space-y-2.5 pt-1">
              <select
                value={selectedStoryId}
                onChange={e => setSelectedStoryId(e.target.value)}
                aria-label="Choose story for next game"
                className="w-full rounded-xl border border-white/25 bg-white/10 px-3 py-2.5 text-sm font-bold text-white"
              >
                <option value="random" className="text-black">🎲 Random Story</option>
                {MAFIA_STORIES.map(story => (
                  <option key={story.id} value={story.id} className="text-black">
                    {story.emoji} {story.title}
                  </option>
                ))}
              </select>
              <button onClick={() => run(() => startMafiaGame(session.id, selectedStoryId))} disabled={loading} className={`w-full ${BTN.primary}`}>
                Play Again
              </button>
            </div>
          )}
        </GameOverCard>
      )}

      {/* Eliminated players strip */}
      {boardState.phase !== 'over' && boardState.eliminatedIds.length > 0 && (
        <div className="bg-white border border-[var(--border)] rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">Eliminated</p>
          <div className="flex flex-wrap gap-2">
            {boardState.eliminatedIds.map(id => {
              const name = players.find(p => p.id === id)?.guestName ?? 'Player'
              const role = boardState.revealedRoles[String(id)]
              return (
                <span key={id} className="text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--surface2)] text-[var(--muted)] line-through">
                  {name}{role ? ` (${ROLE_META[role].label})` : ''}
                </span>
              )
            })}
          </div>
        </div>
      )}

      <GameAlert message={error} />
    </div>
  )
}
