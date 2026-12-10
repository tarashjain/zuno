'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { setBoardState as persistBoardState } from '@/app/actions/board'

/**
 * Keeps a game board's shared state (whose turn, dice, grid, round, etc.) and player/score
 * list in sync across every device in the room by polling the session's board endpoint.
 * `setBoardState` both updates local state immediately and persists it for everyone else.
 */
export function useLiveBoard<TState, TPlayer extends { id: number }>(
  sessionId: string,
  initialBoardState: TState,
  initialPlayers: TPlayer[],
  pollMs = 2000
) {
  const router = useRouter()
  const [boardState, setBoardStateRaw] = useState<TState>(initialBoardState)
  const [players, setPlayers] = useState<TPlayer[]>(initialPlayers)
  const lastPayloadRef = useRef<string | null>(null)
  const redirectedRef = useRef(false)

  useEffect(() => {
    let active = true
    let inFlight = false
    let controller: AbortController | null = null

    const poll = async () => {
      if (!active || inFlight || document.visibilityState === 'hidden') return
      inFlight = true
      controller = new AbortController()
      try {
        const res = await fetch(`/api/room/${sessionId}/board`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!res.ok || !active) return
        const text = await res.text()
        if (!active || !text || text === lastPayloadRef.current) return
        lastPayloadRef.current = text
        const data = JSON.parse(text)
        if (!data) return
        if (data.status === 'completed' && !redirectedRef.current) {
          redirectedRef.current = true
          router.replace(`/room/${sessionId}`)
          return
        }
        setBoardStateRaw((prev: TState) => (data.boardState ?? prev) as TState)
        setPlayers(data.players)
      } catch {
        // transient network error or abort — next poll will retry
      } finally {
        inFlight = false
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void poll()
    }

    const interval = setInterval(poll, pollMs)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      controller?.abort()
    }
  }, [sessionId, pollMs, router])

  const replaceBoardState = useCallback((next: TState | ((prev: TState) => TState)) => {
    lastPayloadRef.current = null
    setBoardStateRaw(next)
  }, [])

  const setBoardState = useCallback((next: TState) => {
    lastPayloadRef.current = null
    setBoardStateRaw(next)
    void persistBoardState(sessionId, next)
  }, [sessionId])

  return { boardState, setBoardState, replaceBoardState, players, setPlayers }
}
