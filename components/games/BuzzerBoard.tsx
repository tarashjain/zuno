'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  initBuzzerSetup,
  openBuzzerSetupView,
  resetBuzzerMatch,
  returnBuzzerToLobby,
} from '@/app/actions/buzzer'
import { getTeamPalette, type BuzzerPublic } from '@/lib/buzzer'
import BuzzerHostView from '@/components/games/BuzzerHostView'
import BuzzerPlayerView from '@/components/games/BuzzerPlayerView'
import { BTN, GameAlert, GameOverCard } from '@/components/games/GameUI'

type Player = { id: number; guestName: string }
type Session = { id: string; mode: string }

export default function BuzzerBoard({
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
  initialBoardState?: BuzzerPublic | null
}) {
  const router = useRouter()
  const [boardState, setBoardState] = useState<BuzzerPublic | null>(
    initialBoardState?.kind === 'buzzer' ? initialBoardState : null
  )
  const [players, setPlayers] = useState<Player[]>(initialPlayers)
  const [clockOffsetMs, setClockOffsetMs] = useState(0)
  const [muted, setMuted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lastPayloadRef = useRef<string | null>(null)
  const redirectedRef = useRef(false)
  const calibratedRef = useRef(false)
  const initAttemptedRef = useRef(false)

  const fastPoll = boardState?.phase === 'open' || boardState?.phase === 'buzzed'

  // Auto-initialize default 2-team setup when Host enters a brand-new Buzzer room
  useEffect(() => {
    if (!isHost || boardState || initAttemptedRef.current) return
    initAttemptedRef.current = true
    initBuzzerSetup(session.id)
      .then(next => {
        lastPayloadRef.current = null
        setBoardState(next)
      })
      .catch(e => setError(e instanceof Error ? e.message : 'Could not initialize buzzer.'))
  }, [isHost, boardState, session.id])

  // Clock-synced adaptive polling (500ms while open/buzzed, 1500ms otherwise)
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
          const sample = data.serverNowMs - Math.round((t0 + t1) / 2)
          setClockOffsetMs(prev =>
            calibratedRef.current ? Math.round(prev * 0.7 + sample * 0.3) : sample
          )
          calibratedRef.current = true
        }

        if (data.status === 'completed' && !redirectedRef.current) {
          redirectedRef.current = true
          router.replace(`/room/${session.id}`)
          return
        }
        if (data.status === 'lobby' && !redirectedRef.current) {
          redirectedRef.current = true
          router.replace(`/room/${session.id}`)
          return
        }

        const key = JSON.stringify({ b: data.boardState, p: data.players })
        if (key === lastPayloadRef.current) return
        lastPayloadRef.current = key
        setBoardState(data.boardState?.kind === 'buzzer' ? data.boardState : null)
        if (Array.isArray(data.players)) setPlayers(data.players)
      } catch {
        // transient network error or abort
      } finally {
        inFlight = false
      }
    }

    void poll()
    const interval = setInterval(poll, fastPoll ? 500 : 1500)
    const onVis = () => { if (document.visibilityState === 'visible') void poll() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVis)
      controller?.abort()
    }
  }, [session.id, fastPoll, router])

  // Screen Wake Lock during active quiz
  useEffect(() => {
    if (!boardState || boardState.phase === 'over' || typeof navigator === 'undefined') return
    const nav = navigator as Navigator & {
      wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> }
    }
    let sentinel: { release(): Promise<void> } | null = null
    nav.wakeLock?.request('screen').then(s => { sentinel = s }).catch(() => undefined)
    return () => {
      void sentinel?.release().catch(() => undefined)
    }
  }, [boardState])

  const runAction = useCallback(async (fn: () => Promise<BuzzerPublic>) => {
    setLoading(true)
    setError(null)
    try {
      const next = await fn()
      lastPayloadRef.current = null
      setBoardState(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleBackToLobby = async () => {
    setLoading(true)
    setError(null)
    try {
      await returnBuzzerToLobby(session.id)
      router.replace(`/room/${session.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not return to lobby.')
      setLoading(false)
    }
  }

  if (!boardState) {
    return (
      <div className="max-w-md mx-auto py-12 text-center space-y-3">
        <p className="text-4xl">🔔</p>
        <p className="font-bold text-[var(--muted)]">
          {isHost ? 'Setting up Buzzer teams…' : 'Waiting for the Host to configure teams…'}
        </p>
        <GameAlert message={error} />
      </div>
    )
  }

  if (boardState.phase === 'over') {
    const ranked = [...boardState.teams].sort((a, b) => b.score - a.score)
    const topScore = ranked[0]?.score ?? 0
    return (
      <div className="max-w-lg mx-auto space-y-4">
        <GameOverCard
          emoji="🏆"
          title={topScore > 0 ? `${ranked[0]?.name} Wins!` : 'Quiz Complete!'}
          subtitle={`${boardState.questionNumber} Questions Played`}
        >
          <ul className="bg-white/10 rounded-xl divide-y divide-white/10 text-left">
            {ranked.map((team, idx) => {
              const pal = getTeamPalette(team.colorIndex)
              return (
                <li key={team.id} className="flex items-center justify-between px-4 py-2.5 text-sm font-bold">
                  <span className="flex items-center gap-2">
                    <span style={{ backgroundColor: pal.bg }} className="w-3 h-3 rounded-full" />
                    <span>{idx === 0 && topScore > 0 ? '🏆 ' : ''}{team.name}</span>
                  </span>
                  <span className="font-mono">{team.score} pts</span>
                </li>
              )
            })}
          </ul>

          {isHost && (
            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction(() => resetBuzzerMatch(session.id))}
                className={`w-full ${BTN.primary}`}
              >
                New Quiz (Same Teams)
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runAction(() => openBuzzerSetupView(session.id))}
                  className="flex-1 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
                >
                  Edit Teams
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleBackToLobby()}
                  className="flex-1 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
                >
                  Back to Lobby
                </button>
              </div>
            </div>
          )}
        </GameOverCard>
        <GameAlert message={error} />
      </div>
    )
  }

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {boardState.lastBanner && (
        <div className="bg-[var(--cream)] border border-[var(--border)] rounded-xl px-4 py-2.5 text-center text-xs sm:text-sm font-bold text-[var(--ink)]">
          {boardState.lastBanner}
        </div>
      )}

      {isHost ? (
        <BuzzerHostView
          sessionId={session.id}
          boardState={boardState}
          players={players}
          loading={loading}
          muted={muted}
          onToggleMute={() => setMuted(prev => !prev)}
          onRun={runAction}
          onBackToLobby={() => void handleBackToLobby()}
        />
      ) : (
        <BuzzerPlayerView
          sessionId={session.id}
          boardState={boardState}
          players={players}
          myPlayerId={myPlayerId}
          clockOffsetMs={clockOffsetMs}
          loading={loading}
          onRun={runAction}
          onError={setError}
        />
      )}

      <GameAlert message={error} />
    </div>
  )
}
