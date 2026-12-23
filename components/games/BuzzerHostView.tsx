'use client'
import { useEffect, useRef } from 'react'
import type { BuzzerPublic } from '@/lib/buzzer'
import { playHostTone } from '@/lib/buzzer-audio'
import BuzzerHostSetup from '@/components/games/BuzzerHostSetup'
import BuzzerHostConsole from '@/components/games/BuzzerHostConsole'

type Player = { id: number; guestName: string }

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
  const lastBuzzedKeyRef = useRef<string>('')

  // Audible chime on Host speaker when a new #1 buzzes in
  useEffect(() => {
    const first = boardState.queue[0]
    if (boardState.phase !== 'buzzed' || !first) return
    const key = `${boardState.questionNumber}-${first.playerId}-${first.serverReceivedMs}`
    if (lastBuzzedKeyRef.current === key) return
    lastBuzzedKeyRef.current = key
    playHostTone(740, 260, muted, 'triangle')
  }, [boardState.phase, boardState.queue, boardState.questionNumber, muted])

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

  if (boardState.phase === 'setup') {
    return (
      <BuzzerHostSetup
        sessionId={sessionId}
        boardState={boardState}
        players={players}
        teamMembers={teamMembers}
        unassigned={unassigned}
        loading={loading}
        onRun={onRun}
        onBackToLobby={onBackToLobby}
      />
    )
  }

  return (
    <BuzzerHostConsole
      sessionId={sessionId}
      boardState={boardState}
      players={players}
      teamMembers={teamMembers}
      loading={loading}
      muted={muted}
      onToggleMute={onToggleMute}
      onRun={onRun}
      onBackToLobby={onBackToLobby}
    />
  )
}
