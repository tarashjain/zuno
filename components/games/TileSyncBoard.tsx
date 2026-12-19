'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  advanceTileSyncRound,
  resetTileSyncLobby,
  startTileSyncMatch,
} from '@/app/actions/tilesync'
import {
  evaluateDuelRound,
  getIdentity,
  TILESYNC_MAX_PLAYERS,
  TILESYNC_MIN_PLAYERS,
  TILESYNC_MODES,
  type TileSyncMode,
  type TileSyncPublic,
} from '@/lib/tilesync'
import {
  DuelSurface,
  EchoSurface,
  HoldSurface,
  RushSurface,
} from '@/components/games/TileSyncModes'
import { BTN, GameAlert, GameHero, GameOverCard } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }

const MODE_ORDER: TileSyncMode[] = ['rush', 'echo', 'hold', 'duel']

export default function TileSyncBoard({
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
  initialBoardState?: TileSyncPublic | null
}) {
  const router = useRouter()
  const [boardState, setBoardState] = useState<TileSyncPublic | null>(
    initialBoardState?.kind === 'tilesync' ? initialBoardState : null
  )
  const [players, setPlayers] = useState<Player[]>(initialPlayers)
  const [clockOffsetMs, setClockOffsetMs] = useState(0)
  const [nowTick, setNowTick] = useState(() => Date.now())
  const [muted, setMuted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lastPayloadRef = useRef<string | null>(null)
  const redirectedRef = useRef(false)
  const calibratedRef = useRef(false)

  const isPlaying = boardState?.phase === 'playing'

  // Fast server polling + clock-offset calibration
  useEffect(() => {
    let active = true
    let inFlight = false
    let controller: AbortController | null = null

    const poll = async () => {
      if (!active || inFlight || document.visibilityState === 'hidden') return
      inFlight = true
      controller = new AbortController()
      const t0 = Date.now()
      try {
        const res = await fetch(`/api/room/${session.id}/board`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        const t1 = Date.now()
        if (!res.ok || !active) return
        const text = await res.text()
        if (!active || !text) return
        const data = JSON.parse(text)
        if (!data) return

        if (typeof data.serverNowMs === 'number') {
          const sampleOffset = data.serverNowMs - Math.round((t0 + t1) / 2)
          setClockOffsetMs(prev =>
            calibratedRef.current ? Math.round(prev * 0.7 + sampleOffset * 0.3) : sampleOffset
          )
          calibratedRef.current = true
        }

        if (data.status === 'completed' && !redirectedRef.current) {
          redirectedRef.current = true
          router.replace(`/room/${session.id}`)
          return
        }

        const boardKey = JSON.stringify({ b: data.boardState, p: data.players })
        if (boardKey === lastPayloadRef.current) return
        lastPayloadRef.current = boardKey
        const incoming = data.boardState?.kind === 'tilesync' ? (data.boardState as TileSyncPublic) : null
        setBoardState(prev => {
          if (
            prev &&
            incoming &&
            prev.startAtMs === incoming.startAtMs &&
            prev.mode === incoming.mode &&
            (incoming.revision ?? 0) < (prev.revision ?? 0)
          ) {
            return prev
          }
          return incoming
        })
        if (Array.isArray(data.players)) setPlayers(data.players)
      } catch {
        // transient network error or abort
      } finally {
        inFlight = false
      }
    }

    void poll()
    const interval = setInterval(poll, isPlaying ? 400 : 1500)
    const onVis = () => { if (document.visibilityState === 'visible') void poll() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVis)
      controller?.abort()
    }
  }, [session.id, isPlaying, router])

  // High-frequency local animation clock during active rounds
  useEffect(() => {
    if (!isPlaying) return
    const timer = setInterval(() => setNowTick(Date.now()), 40)
    return () => clearInterval(timer)
  }, [isPlaying])

  // Screen Wake Lock so phones laid flat on a table never sleep mid-game
  useEffect(() => {
    if (!isPlaying || typeof navigator === 'undefined') return
    const nav = navigator as Navigator & {
      wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> }
    }
    let sentinel: { release(): Promise<void> } | null = null
    nav.wakeLock?.request('screen').then(s => { sentinel = s }).catch(() => undefined)
    return () => {
      void sentinel?.release().catch(() => undefined)
    }
  }, [isPlaying])

  const handleStateUpdate = useCallback((next: TileSyncPublic | null) => {
    lastPayloadRef.current = null
    setBoardState(prev => {
      if (
        prev &&
        next &&
        prev.startAtMs === next.startAtMs &&
        prev.mode === next.mode &&
        (next.revision ?? 0) < (prev.revision ?? 0)
      ) {
        return prev
      }
      return next
    })
  }, [])

  const runAction = async (fn: () => Promise<TileSyncPublic | null>) => {
    setLoading(true)
    setError(null)
    try {
      handleStateUpdate(await fn())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  const syncedNow = nowTick + clockOffsetMs

  const myAssignment = useMemo(() => {
    if (!boardState || myPlayerId === null) return null
    return boardState.assignments.find(a => a.playerId === myPlayerId) ?? null
  }, [boardState, myPlayerId])

  const leaderboard = useMemo(() => {
    if (!boardState) return []
    return [...boardState.assignments]
      .map(a => ({
        ...a,
        identity: getIdentity(a.identityIndex),
        score: boardState.scores[String(a.playerId)] ?? 0,
      }))
      .sort((a, b) => b.score - a.score)
  }, [boardState])

  // ─── MODE SELECTION SCREEN ───────────────────────────────────────────
  if (!boardState) {
    const canStart =
      players.length >= TILESYNC_MIN_PLAYERS && players.length <= TILESYNC_MAX_PLAYERS
    return (
      <div className="max-w-xl mx-auto space-y-5">
        <GameHero
          emoji="🧩"
          title="TileSync"
          description="Lay everyone’s phones flat on the table to form one shared game board. Pick a mode to assign colors & icons!"
        />

        {!canStart && (
          <p className="text-center text-sm font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            TileSync requires {TILESYNC_MIN_PLAYERS}–{TILESYNC_MAX_PLAYERS} players on separate phones.
          </p>
        )}

        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">
            Phones Connected ({players.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {players.map((p, idx) => {
              const id = getIdentity(idx)
              return (
                <span
                  key={p.id}
                  style={{ backgroundColor: id.bg, color: id.text }}
                  className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-full"
                >
                  <span>{id.symbol}</span>
                  <span>{p.guestName}</span>
                </span>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {MODE_ORDER.map(modeKey => {
            const meta = TILESYNC_MODES[modeKey]
            return (
              <div
                key={modeKey}
                className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-2xl">{meta.emoji}</span>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--cream)] border border-[var(--border)] text-[var(--muted)]">
                      {meta.badge}
                    </span>
                  </div>
                  <h3 className="font-black text-base">{meta.name}</h3>
                  <p className="text-xs font-semibold text-[var(--muted)] mt-1 leading-relaxed">
                    {meta.tagline}
                  </p>
                </div>
                {isHost && (
                  <button
                    type="button"
                    disabled={loading || !canStart}
                    onClick={() => void runAction(() => startTileSyncMatch(session.id, modeKey))}
                    className={`w-full py-2.5 px-4 text-sm ${BTN.primary}`}
                  >
                    Play {meta.name} →
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {!isHost && (
          <p className="text-center text-sm font-bold text-[var(--muted)] py-2">
            Place your phone flat on the table — waiting for the host to pick a mode…
          </p>
        )}

        <GameAlert message={error} />
      </div>
    )
  }

  const modeMeta = TILESYNC_MODES[boardState.mode]
  const myIdMeta = myAssignment ? getIdentity(myAssignment.identityIndex) : null

  return (
    <div className="max-w-lg mx-auto space-y-4">
      {/* Top Identity + Sound Bar */}
      <div className="flex items-center justify-between gap-2 bg-white border-2 border-[var(--border)] rounded-2xl px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {myIdMeta ? (
            <>
              <span
                style={{ backgroundColor: myIdMeta.bg, color: myIdMeta.text }}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-xl font-black shrink-0"
              >
                {myIdMeta.symbol}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--muted)]">
                  Your Color & Icon
                </p>
                <p className="font-black text-sm truncate">
                  {myIdMeta.name} · {myAssignment?.guestName}
                </p>
              </div>
            </>
          ) : (
            <span className="font-black text-sm">
              {modeMeta.emoji} {modeMeta.name} (Host View)
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMuted(prev => !prev)}
          aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          className="px-3 py-1.5 rounded-xl bg-[var(--surface2)] border border-[var(--border)] text-xs font-bold"
        >
          {muted ? '🔇 Muted' : '🔊 Sound'}
        </button>
      </div>

      {/* Mode Banner */}
      {boardState.lastBanner && (
        <div className="bg-[var(--cream)] border border-[var(--border)] rounded-xl px-4 py-2.5 text-center text-xs sm:text-sm font-bold text-[var(--ink)]">
          {boardState.lastBanner}
        </div>
      )}

      {/* ACTIVE GAME SURFACES */}
      {boardState.phase === 'playing' && (
        <>
          {boardState.mode === 'rush' && (
            <RushSurface
              sessionId={session.id}
              state={boardState}
              myPlayerId={myPlayerId}
              isHost={isHost}
              syncedNow={syncedNow}
              muted={muted}
              onState={handleStateUpdate}
              onError={setError}
            />
          )}
          {boardState.mode === 'echo' && (
            <EchoSurface
              sessionId={session.id}
              state={boardState}
              myPlayerId={myPlayerId}
              syncedNow={syncedNow}
              muted={muted}
              onState={handleStateUpdate}
              onError={setError}
            />
          )}
          {boardState.mode === 'hold' && (
            <HoldSurface
              sessionId={session.id}
              state={boardState}
              myPlayerId={myPlayerId}
              syncedNow={syncedNow}
              muted={muted}
              onState={handleStateUpdate}
              onError={setError}
            />
          )}
          {boardState.mode === 'duel' && (
            <DuelSurface
              sessionId={session.id}
              state={boardState}
              myPlayerId={myPlayerId}
              isHost={isHost}
              syncedNow={syncedNow}
              muted={muted}
              onState={handleStateUpdate}
              onError={setError}
            />
          )}
        </>
      )}

      {/* ROUND RESULT */}
      {boardState.phase === 'round-result' && (
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-4">
          <div className="text-center">
            <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">
              {modeMeta.emoji} {modeMeta.name} · Round {boardState.round}
            </p>
            <h3 className="text-2xl font-black mt-1">Round Complete!</h3>
          </div>

          {boardState.mode === 'duel' && boardState.duelSubmissions && (
            <ul className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-xl overflow-hidden">
              {evaluateDuelRound(boardState.duelSubmissions).ranked.map((entry, idx) => {
                const a = boardState.assignments.find(p => p.playerId === entry.playerId)
                const idMeta = getIdentity(a?.identityIndex ?? 0)
                return (
                  <li key={entry.playerId} className="flex items-center justify-between px-4 py-2.5 text-sm font-bold bg-[var(--paper)]">
                    <span className="flex items-center gap-2">
                      <span
                        style={{ backgroundColor: idMeta.bg, color: idMeta.text }}
                        className="w-6 h-6 rounded-md inline-flex items-center justify-center text-xs font-black"
                      >
                        {idMeta.symbol}
                      </span>
                      <span>{idx === 0 && entry.reactionMs !== null ? '🏆 ' : ''}{a?.guestName ?? 'Player'}</span>
                    </span>
                    <span className={entry.reactionMs === null ? 'text-red-600' : 'font-mono text-[var(--ink)]'}>
                      {entry.reactionMs === null ? 'FALSE START' : `${entry.reactionMs} ms`}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {isHost ? (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction(() => advanceTileSyncRound(session.id))}
                className={`flex-1 ${BTN.primary}`}
              >
                Next Round →
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction(() => resetTileSyncLobby(session.id))}
                className={BTN.secondary}
              >
                Switch Mode
              </button>
            </div>
          ) : (
            <p className="text-center text-xs font-bold text-[var(--muted)]">
              Waiting for the host to start the next round…
            </p>
          )}
        </div>
      )}

      {/* GAME OVER */}
      {boardState.phase === 'over' && (
        <GameOverCard
          emoji={boardState.mode === 'hold' && boardState.coopWon === false ? '💔' : '🏆'}
          title={
            boardState.mode === 'hold'
              ? boardState.coopWon
                ? 'Team Victory!'
                : 'Out of Hearts!'
              : boardState.mode === 'echo'
                ? `Best Echo: ${boardState.echoBestLength ?? 0} Hops!`
                : `${leaderboard[0]?.guestName ?? 'Winner'} Wins!`
          }
          subtitle={modeMeta.name}
        >
          <ul className="bg-white/10 rounded-xl divide-y divide-white/10 text-left">
            {leaderboard.map((row, idx) => (
              <li key={row.playerId} className="flex items-center justify-between px-4 py-2.5 text-sm font-bold">
                <span className="flex items-center gap-2">
                  <span
                    style={{ backgroundColor: row.identity.bg, color: row.identity.text }}
                    className="w-6 h-6 rounded-md inline-flex items-center justify-center text-xs font-black"
                  >
                    {row.identity.symbol}
                  </span>
                  <span>{idx === 0 && row.score > 0 ? '🏆 ' : ''}{row.guestName}</span>
                </span>
                <span className="font-mono">
                  {row.score} {boardState.mode === 'duel' ? (row.score === 1 ? 'win' : 'wins') : 'pts'}
                </span>
              </li>
            ))}
          </ul>

          {isHost && (
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction(() => startTileSyncMatch(session.id, boardState.mode))}
                className={`flex-1 ${BTN.primary}`}
              >
                Play {modeMeta.name} Again
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction(() => resetTileSyncLobby(session.id))}
                className="px-4 py-3 rounded-xl font-bold text-sm bg-white/15 hover:bg-white/25 text-white transition-colors"
              >
                Switch Mode
              </button>
            </div>
          )}
        </GameOverCard>
      )}

      {/* Compact live scoreboard during active Rush/Duel */}
      {boardState.phase === 'playing' && (boardState.mode === 'rush' || boardState.mode === 'duel') && (
        <div className="bg-white border border-[var(--border)] rounded-2xl p-3">
          <div className="flex flex-wrap gap-2 justify-center">
            {leaderboard.map(row => (
              <span
                key={row.playerId}
                style={{ borderColor: row.identity.bg }}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full bg-[var(--paper)] border-2"
              >
                <span
                  style={{ backgroundColor: row.identity.bg, color: row.identity.text }}
                  className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px]"
                >
                  {row.identity.symbol}
                </span>
                <span className="truncate max-w-[80px]">{row.guestName}</span>
                <span className="font-mono text-[var(--accent)]">{row.score}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <GameAlert message={error} />
    </div>
  )
}
