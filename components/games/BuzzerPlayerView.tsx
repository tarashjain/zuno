'use client'
import { useRef, useState } from 'react'
import { assignBuzzerPlayer, pressBuzzer } from '@/app/actions/buzzer'
import { getTeamPalette, type BuzzerPublic } from '@/lib/buzzer'

type Player = { id: number; guestName: string }

function pulseHaptic(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern)
    } catch {
      // ignore unsupported devices
    }
  }
}

export default function BuzzerPlayerView({
  sessionId,
  boardState,
  players,
  myPlayerId,
  clockOffsetMs,
  loading,
  onRun,
  onError,
}: {
  sessionId: string
  boardState: BuzzerPublic
  players: Player[]
  myPlayerId: number | null
  clockOffsetMs: number
  loading: boolean
  onRun: (fn: () => Promise<BuzzerPublic>) => Promise<void>
  onError: (msg: string | null) => void
}) {
  const [buzzing, setBuzzing] = useState(false)
  const pointerHandledRef = useRef(false)

  if (myPlayerId === null) {
    return (
      <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-6 text-center text-sm font-bold text-[var(--muted)]">
        Join this room from your phone to pick a team and buzz in.
      </div>
    )
  }

  const myTeamId = boardState.playerTeams[String(myPlayerId)]
  const myTeam = boardState.teams.find(t => t.id === myTeamId) ?? null
  const myPalette = myTeam ? getTeamPalette(myTeam.colorIndex) : null
  const canPickTeam =
    boardState.settings.allowPlayerTeamPick && (boardState.phase === 'setup' || !myTeam)

  const memberCount = (teamId: string) =>
    players.filter(p => boardState.playerTeams[String(p.id)] === teamId).length

  /* ─────────────────────────── TEAM PICKER (SETUP / UNASSIGNED) ─────────────────────────── */
  if (boardState.phase === 'setup' || !myTeam) {
    return (
      <div className="space-y-4">
        <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-4 text-center">
          <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">
            {canPickTeam ? 'Pick Your Team' : 'Team Assignment'}
          </p>
          <p className="text-base font-black mt-1">
            {myTeam ? `You are on ${myTeam.name}` : 'Choose a team below or wait for the Host'}
          </p>
        </div>

        {canPickTeam ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {boardState.teams.map(team => {
              const palette = getTeamPalette(team.colorIndex)
              const selected = myTeam?.id === team.id
              const count = memberCount(team.id)
              return (
                <button
                  key={team.id}
                  type="button"
                  disabled={loading}
                  onClick={() => void onRun(() => assignBuzzerPlayer(sessionId, myPlayerId, team.id))}
                  style={{
                    backgroundColor: selected ? palette.bg : palette.lightBg,
                    color: selected ? palette.text : '#111827',
                    borderColor: palette.bg,
                  }}
                  className="rounded-2xl border-2 p-5 text-left transition-all active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-lg truncate">{team.name}</span>
                    {selected && (
                      <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-black/20">
                        ✓ Joined
                      </span>
                    )}
                  </div>
                  <p className={`text-xs font-bold mt-1 ${selected ? 'opacity-90' : 'text-[var(--muted)]'}`}>
                    {count} {count === 1 ? 'player' : 'players'}
                  </p>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-6 text-center text-sm font-bold text-[var(--muted)]">
            Waiting for the Host to finish assigning teams and start the buzzer…
          </div>
        )}
      </div>
    )
  }

  /* ─────────────────────────── LIVE BUZZER ARENA ─────────────────────────── */
  const myQueueIdx = boardState.queue.findIndex(q => q.playerId === myPlayerId)
  const myTeamQueueIdx = boardState.queue.findIndex(q => q.teamId === myTeam.id)
  const isTeamLockedOut = boardState.lockedOutTeamIds.includes(myTeam.id)
  const firstEntry = boardState.queue[0] ?? null
  const firstTeam = firstEntry ? boardState.teams.find(t => t.id === firstEntry.teamId) : null

  const canBuzzNow =
    !buzzing &&
    !isTeamLockedOut &&
    myTeamQueueIdx === -1 &&
    (boardState.phase === 'open' ||
      (boardState.phase === 'buzzed' && boardState.settings.queueMode === 'queue'))

  const handleBuzz = async () => {
    if (!canBuzzNow) return
    setBuzzing(true)
    onError(null)
    pulseHaptic([45, 25, 45])
    const syncedNow = Date.now() + clockOffsetMs
    const reactionMs =
      boardState.openedAtMs !== null ? Math.max(1, Math.round(syncedNow - boardState.openedAtMs)) : null
    try {
      await onRun(() =>
        pressBuzzer(sessionId, reactionMs, boardState.questionNumber, boardState.openedAtMs)
      )
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not buzz in.')
    } finally {
      setBuzzing(false)
    }
  }

  let btnBg = '#1e293b'
  let btnBorder = '#334155'
  let btnText = '#f8fafc'
  let icon = '🔒'
  let title = 'BUZZER LOCKED'
  let subtitle = 'Listen to the Host — get ready!'

  if (isTeamLockedOut) {
    btnBg = '#450a0a'
    btnBorder = '#991b1b'
    btnText = '#fecaca'
    icon = '🚫'
    title = 'TEAM LOCKED OUT'
    subtitle = 'Wait for the next question!'
  } else if (myQueueIdx === 0) {
    btnBg = myPalette!.bg
    btnBorder = myPalette!.border
    btnText = myPalette!.text
    icon = '🔔'
    title = 'YOU BUZZED #1!'
    subtitle = `Answer now! (${boardState.queue[0].reactionMs} ms)`
  } else if (myTeamQueueIdx === 0) {
    btnBg = myPalette!.bg
    btnBorder = myPalette!.border
    btnText = myPalette!.text
    icon = '🔔'
    title = `${firstEntry?.guestName} BUZZED #1!`
    subtitle = `Your team (${myTeam.name}) has the floor!`
  } else if (myTeamQueueIdx > 0) {
    btnBg = '#78350f'
    btnBorder = '#f59e0b'
    btnText = '#fef3c7'
    icon = '⏳'
    title = `#${myTeamQueueIdx + 1} IN QUEUE`
    subtitle = `Behind ${firstEntry?.guestName} (${firstTeam?.name}) — stay ready!`
  } else if (canBuzzNow) {
    btnBg = '#16a34a'
    btnBorder = '#15803d'
    btnText = '#ffffff'
    icon = '🔴'
    title = boardState.phase === 'buzzed' ? 'BUZZ FOR QUEUE!' : 'BUZZ IN!'
    subtitle =
      boardState.phase === 'buzzed'
        ? `${firstEntry?.guestName} is #1 — tap to queue next!`
        : 'Tap anywhere on this button!'
  } else if (boardState.phase === 'buzzed' && firstEntry) {
    btnBg = '#1e293b'
    btnBorder = '#475569'
    btnText = '#e2e8f0'
    icon = '🔔'
    title = `${firstEntry.guestName} BUZZED!`
    subtitle = `${firstTeam?.name ?? 'Team'} has the floor`
  }

  return (
    <div className="space-y-4 select-none">
      {/* Player Team Identity Header */}
      <div
        style={{ backgroundColor: myPalette!.bg, color: myPalette!.text }}
        className="rounded-2xl px-4 py-3 flex items-center justify-between gap-2 shadow-sm"
      >
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-widest opacity-85">Your Team</p>
          <p className="font-black text-lg truncate">{myTeam.name}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[10px] font-extrabold uppercase tracking-widest opacity-85">Team Score</p>
          <p className="font-mono font-black text-2xl leading-none">{myTeam.score}</p>
        </div>
      </div>

      {/* GIANT FULL-TOUCH BUZZER BUTTON (supports instant pointer tap + keyboard/screen-reader click) */}
      <button
        type="button"
        disabled={!canBuzzNow}
        onPointerDown={() => {
          pointerHandledRef.current = true
          void handleBuzz()
        }}
        onClick={() => {
          if (pointerHandledRef.current) {
            pointerHandledRef.current = false
            return
          }
          void handleBuzz()
        }}
        style={{ backgroundColor: btnBg, borderColor: btnBorder, color: btnText }}
        className={`w-full min-h-[340px] rounded-3xl border-4 flex flex-col items-center justify-center p-6 text-center transition-all touch-none select-none ${
          canBuzzNow ? 'active:scale-[0.97] shadow-xl cursor-pointer' : 'cursor-default'
        }`}
      >
        <span className={`text-7xl mb-3 ${canBuzzNow ? 'motion-safe:animate-bounce' : ''}`}>{icon}</span>
        <span className="text-3xl sm:text-4xl font-black tracking-tight">{title}</span>
        <span className="text-sm font-bold opacity-85 mt-3">{subtitle}</span>
      </button>

      {/* Compact Team Scoreboard Strip */}
      <div className="bg-white border border-[var(--border)] rounded-2xl p-3">
        <div className="flex flex-wrap gap-2 justify-center">
          {[...boardState.teams]
            .sort((a, b) => b.score - a.score)
            .map(team => {
              const pal = getTeamPalette(team.colorIndex)
              return (
                <span
                  key={team.id}
                  style={{ borderColor: pal.bg }}
                  className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full bg-[var(--paper)] border-2"
                >
                  <span style={{ backgroundColor: pal.bg }} className="w-2.5 h-2.5 rounded-full" />
                  <span className="truncate max-w-[90px]">{team.name}</span>
                  <span className="font-mono text-[var(--accent)]">{team.score}</span>
                </span>
              )
            })}
        </div>
      </div>
    </div>
  )
}
