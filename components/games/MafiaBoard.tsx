'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  returnMafiaToLobby,
  startMafiaGame,
  undoLastMafiaAction,
  type MafiaPublic,
} from '@/app/actions/mafia'
import { ROLE_META, type MafiaComposition, type MafiaSettings } from '@/lib/mafia'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import MafiaSetup from '@/components/games/MafiaSetup'
import MafiaModeB from '@/components/games/MafiaModeB'
import MafiaModeA from '@/components/games/MafiaModeA'
import { BTN, GameAlert, GameOverCard } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }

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
  const router = useRouter()
  const isLocal = session.mode === 'local'
  const { boardState, replaceBoardState, players } = useLiveBoard<MafiaPublic | null, Player>(
    session.id,
    initialBoardState?.kind === 'mafia' ? initialBoardState : null,
    initialPlayers,
    1200
  )

  const [briefToggle, setBriefToggle] = useState<boolean | null>(null)
  const [showStoryLog, setShowStoryLog] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const aliveSet = useMemo(() => new Set(boardState?.aliveIds ?? []), [boardState?.aliveIds])
  const alivePlayers = useMemo(() => players.filter(p => aliveSet.has(p.id)), [players, aliveSet])

  const isController =
    isHost ||
    (!isLocal && myPlayerId !== null && boardState?.actingHostPlayerId === myPlayerId)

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

  const handleBackToLobby = async () => {
    setLoading(true)
    setError(null)
    try {
      await returnMafiaToLobby(session.id)
      router.replace(`/room/${session.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not return to lobby.')
      setLoading(false)
    }
  }

  if (!boardState) {
    return (
      <MafiaSetup
        playerCount={players.length}
        isLocal={isLocal}
        isHost={isHost}
        loading={loading}
        error={error}
        onStart={(composition: MafiaComposition, settings: MafiaSettings) =>
          void run(() => startMafiaGame(session.id, { composition, settings }))
        }
        onBackToLobby={() => void handleBackToLobby()}
      />
    )
  }

  const storyTitle = boardState.storyTitle ?? 'Mafia'
  const storyEmoji = boardState.storyEmoji ?? '🌙'
  const storyLog = boardState.storyLog ?? []
  const isBrief = briefToggle ?? boardState.settings?.briefNarration ?? false
  const currentNarration = isBrief
    ? (boardState.briefNarrationText ?? boardState.narration ?? null)
    : (boardState.narration ?? null)

  return (
    <div className="max-w-lg mx-auto space-y-4">
      {/* Phase Banner */}
      <div
        className={`rounded-2xl p-5 border-2 ${
          boardState.phase === 'night'
            ? 'bg-[var(--ink)] text-[var(--paper)] border-[var(--ink)]'
            : 'bg-[var(--cream)] border-[var(--border)]'
        }`}
      >
        <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest opacity-75 mb-1">
          <span>
            {boardState.phase === 'roles'
              ? '🃏 Secret Roles'
              : boardState.phase === 'night'
                ? `🌙 Night ${boardState.round}`
                : boardState.phase === 'day'
                  ? `☀️ Day ${boardState.round}`
                  : '🏁 Game Over'}
          </span>
          <span>
            {boardState.aliveIds.length} alive · {isLocal ? 'GM-Led' : 'Multi-Phone'}
          </span>
        </div>
        {boardState.lastAnnouncement && (
          <p className="font-bold text-sm sm:text-base mt-1">{boardState.lastAnnouncement}</p>
        )}
      </div>

      {/* Story Narration / Brief Cue Card */}
      {currentNarration && (
        <div
          className={`rounded-2xl p-4 sm:p-5 border-2 space-y-2.5 ${
            boardState.phase === 'night'
              ? 'bg-[#1a1625] text-[#f5efe6] border-[#3a314c]'
              : 'bg-white border-[var(--border)] shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              className={`text-[11px] font-extrabold uppercase tracking-widest ${
                boardState.phase === 'night' ? 'text-amber-300' : 'text-[var(--accent)]'
              }`}
            >
              🎙️ {isBrief ? 'Brief Cue' : 'Read Aloud'} · {storyEmoji} {storyTitle}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setBriefToggle(!isBrief)}
                className={`text-[11px] font-bold underline underline-offset-2 ${
                  boardState.phase === 'night' ? 'text-[#d9cfc1]' : 'text-[var(--muted)]'
                }`}
              >
                {isBrief ? 'Full Story' : 'Brief Mode'}
              </button>
              {storyLog.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowStoryLog(prev => !prev)}
                  className={`text-[11px] font-bold underline underline-offset-2 ${
                    boardState.phase === 'night' ? 'text-[#d9cfc1]' : 'text-[var(--muted)]'
                  }`}
                >
                  {showStoryLog ? 'Hide log' : `📖 Story (${storyLog.length})`}
                </button>
              )}
            </div>
          </div>

          <p className="text-sm sm:text-base leading-relaxed italic font-medium">
            &ldquo;{currentNarration}&rdquo;
          </p>

          {showStoryLog && storyLog.length > 1 && (
            <div
              className={`pt-3 mt-2 border-t space-y-2 max-h-52 overflow-y-auto ${
                boardState.phase === 'night' ? 'border-white/15' : 'border-[var(--border)]'
              }`}
            >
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

      {/* ACTIVE MODE BODY */}
      {boardState.phase !== 'over' &&
        (isLocal ? (
          <MafiaModeB
            sessionId={session.id}
            boardState={boardState}
            players={players}
            alivePlayers={alivePlayers}
            isHost={isHost}
            loading={loading}
            onRun={run}
            onError={setError}
          />
        ) : (
          <MafiaModeA
            sessionId={session.id}
            boardState={boardState}
            players={players}
            alivePlayers={alivePlayers}
            isController={isController}
            myPlayerId={myPlayerId}
            loading={loading}
            onRun={run}
            onError={setError}
          />
        ))}

      {/* GAME OVER + FULL RECAP */}
      {boardState.phase === 'over' && (
        <GameOverCard
          emoji={boardState.winner === 'town' ? '🏆' : '🔪'}
          title={boardState.winner === 'town' ? 'Town Wins!' : 'Mafia Wins!'}
          subtitle={`${storyEmoji} ${storyTitle}`}
        >
          <ul className="bg-white/10 rounded-xl divide-y divide-white/10 text-left">
            {players.map(p => {
              const role = boardState.revealedRoles[String(p.id)]
              const meta = role ? ROLE_META[role] : null
              const survived = aliveSet.has(p.id)
              return (
                <li key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm font-bold">
                  <span className={survived ? '' : 'opacity-65 line-through'}>{p.guestName}</span>
                  <span>{meta ? `${meta.emoji} ${meta.label}` : '—'}</span>
                </li>
              )
            })}
          </ul>

          {boardState.eventLog && boardState.eventLog.length > 0 && (
            <div className="bg-white/10 rounded-xl p-3 text-left text-xs space-y-1 max-h-40 overflow-y-auto">
              <p className="font-extrabold uppercase tracking-widest opacity-70 mb-1">Match Recap</p>
              {boardState.eventLog.map((e, i) => (
                <p key={i}>
                  <strong>{e.phase}:</strong> {e.summary}
                </p>
              ))}
            </div>
          )}

          {isController && (
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  void run(() =>
                    startMafiaGame(session.id, {
                      composition: boardState.composition,
                      settings: boardState.settings,
                    })
                  )
                }
                disabled={loading}
                className={`w-full ${BTN.primary}`}
              >
                Play Again (Same Roster & Settings)
              </button>
              <div className="flex gap-2">
                {boardState.canUndo && (
                  <button
                    type="button"
                    onClick={() => void run(() => undoLastMafiaAction(session.id))}
                    disabled={loading}
                    className="flex-1 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
                  >
                    ↩️ Undo Final Step
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleBackToLobby()}
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
                >
                  Change Players / Rules
                </button>
              </div>
            </div>
          )}
        </GameOverCard>
      )}

      {/* Eliminated players strip */}
      {boardState.phase !== 'over' && boardState.eliminatedIds.length > 0 && (
        <div className="bg-white border border-[var(--border)] rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">
            Eliminated ({boardState.eliminatedIds.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {boardState.eliminatedIds.map(id => {
              const name = players.find(p => p.id === id)?.guestName ?? 'Player'
              const role = boardState.revealedRoles[String(id)]
              return (
                <span
                  key={id}
                  className="text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--surface2)] text-[var(--muted)] line-through"
                >
                  {name}
                  {role ? ` (${ROLE_META[role].label})` : ''}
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
