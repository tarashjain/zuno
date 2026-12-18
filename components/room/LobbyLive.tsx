'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { joinSession, startSession, toggleReady, removePlayer } from '@/app/actions/score'
import PlayerRecovery from './PlayerRecovery'

type PlayerDTO = { id: number; guestName: string; ready: boolean }

const POLL_MS = 2500

export default function LobbyLive({
  sessionId,
  mode,
  isHost,
  initialStatus,
  initialPlayers,
  initialMyPlayerId,
  defaultGuestName,
  minPlayers = 1,
  hostOnly = null,
}: {
  sessionId: string
  mode: string
  isHost: boolean
  initialStatus: string
  initialPlayers: PlayerDTO[]
  initialMyPlayerId: number | null
  defaultGuestName?: string
  minPlayers?: number
  hostOnly?: { title: string; description: string } | null
}) {
  const router = useRouter()
  const [status, setStatus] = useState(initialStatus)
  const [players, setPlayers] = useState(initialPlayers)
  const [myPlayerId, setMyPlayerId] = useState(initialMyPlayerId)
  const isLocal = mode === 'local'
  const [guestName, setGuestName] = useState(isLocal ? '' : (defaultGuestName ?? ''))
  const [joinError, setJoinError] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const redirected = useRef(false)

  // Poll for live updates: new players, ready toggles, and the host starting the game.
  useEffect(() => {
    let active = true
    let inFlight = false
    let controller: AbortController | null = null
    let lastPayload: string | null = null

    const poll = async () => {
      if (!active || inFlight || document.visibilityState === 'hidden') return
      inFlight = true
      controller = new AbortController()
      try {
        const res = await fetch(`/api/room/${sessionId}/status`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!res.ok || !active) return
        const text = await res.text()
        if (!active || !text || text === lastPayload) return
        lastPayload = text
        const data = JSON.parse(text)
        if (!data) return
        setStatus(data.status)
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

    const interval = setInterval(poll, POLL_MS)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      controller?.abort()
    }
  }, [sessionId])

  // Once the host starts the game, everyone watching this lobby jumps to the board.
  useEffect(() => {
    if (status === 'active' && (isHost || players.some(player => player.id === myPlayerId)) && !redirected.current) {
      redirected.current = true
      router.push(`/room/${sessionId}/play`)
    }
  }, [status, sessionId, router, isHost, players, myPlayerId])

  const handleJoin = () => {
    const name = guestName.trim()
    if (!name) return
    setJoinError(null)
    startTransition(async () => {
      try {
        const result = await joinSession(sessionId, name)
        if (result.ok && result.id !== undefined) {
          setMyPlayerId(result.id)
          setGuestName('')
        } else {
          setJoinError(result.reason ?? 'Could not add that player.')
        }
      } catch { setJoinError('Could not join the room. Please try again.') }
    })
  }

  const handleToggleReady = () => {
    if (myPlayerId === null) return
    startTransition(async () => {
      await toggleReady(sessionId, myPlayerId)
    })
  }

  const handleRemove = (playerId: number) => {
    setStartError(null)
    startTransition(async () => {
      try {
        const result = await removePlayer(sessionId, playerId)
        if (result.ok) {
          setPlayers(current => current.filter(player => player.id !== playerId))
          if (myPlayerId === playerId) setMyPlayerId(null)
        } else setStartError(result.reason ?? 'Could not remove that player.')
      } catch { setStartError('Could not remove that player. Please try again.') }
    })
  }

  const handleStart = () => {
    setStartError(null)
    startTransition(async () => {
      const result = await startSession(sessionId)
      if (result && !result.ok) setStartError(result.reason ?? 'Could not start the game.')
    })
  }

  const me = players.find(p => p.id === myPlayerId)
  const allReady = players.length > 0 && players.every(p => p.ready)
  const hasEnoughPlayers = players.length >= minPlayers
  const canStart = hasEnoughPlayers && (isLocal || allReady)

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Join / add player form (hidden for host-only games like Buzzer) */}
        <div className="bg-white border-2 border-[var(--border)] rounded-xl p-5">
          {hostOnly && isHost ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl">🎙️</span>
                <h2 className="text-lg font-extrabold">{hostOnly.title}</h2>
              </div>
              <p className="text-sm font-semibold text-[var(--muted)] leading-relaxed">
                {hostOnly.description}
              </p>
              <p className="text-xs font-semibold text-[var(--muted)] leading-relaxed">
                Share the room code above so players can join on their own phones and tap Ready.
              </p>
              <div className="flex items-center justify-between bg-[var(--cream)] border border-[var(--border)] rounded-xl px-3.5 py-2.5 text-xs font-bold">
                <span className="text-[var(--muted)]">Players Ready</span>
                <span className="text-[var(--ink)] font-mono">
                  {players.filter(p => p.ready).length} / {players.length}
                </span>
              </div>
            </div>
          ) : (
            <>
              <h2 className="text-lg font-extrabold mb-4">{isLocal ? 'Add Player' : 'Join Game'}</h2>

              {!isLocal && myPlayerId !== null && me ? (
                <div>
                  <p className="text-sm font-semibold text-[var(--muted)] mb-2">
                    You joined as <strong className="text-[var(--text)]">{me.guestName}</strong>
                  </p>
                  <button
                    onClick={handleToggleReady}
                    disabled={pending}
                    className={`w-full py-3 rounded-xl font-bold transition-all disabled:opacity-50 ${
                      me.ready
                        ? 'bg-[var(--accent)] text-white shadow-[0_2px_0_#b83208]'
                        : 'bg-[var(--cream)] border-2 border-[var(--border)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {me.ready ? '✅ Ready!' : "I'm Ready"}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <input
                    type="text"
                    placeholder="Your name…"
                    value={guestName}
                    onChange={e => setGuestName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleJoin()}
                    className="p-3 border-2 border-[var(--border)] rounded-xl bg-[var(--paper)] font-semibold outline-none focus:border-[var(--accent)] transition-colors"
                  />
                  <button
                    onClick={handleJoin}
                    disabled={pending || !guestName.trim()}
                    className="bg-[#16a34a] text-white py-3 rounded-xl font-bold hover:brightness-110 disabled:opacity-50 transition-all shadow-[0_2px_0_#166534]"
                  >
                    {isLocal ? 'Add Player' : 'Join Lobby'}
                  </button>
                  {!isLocal && (
                    <p className="text-xs font-semibold text-[var(--muted)] text-center">
                      This joins you personally, from this device. Other players join with the room code from their own device.
                    </p>
                  )}
                  {joinError && (
                    <p className="text-xs font-bold text-[#dc2626] text-center">{joinError}</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Player list */}
        <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-xl p-5">
          <h2 className="text-lg font-extrabold mb-4">
            Players{' '}
            <span className="text-[var(--muted)] font-semibold text-base">({players.length})</span>
          </h2>

          {players.length === 0 ? (
            <p className="text-sm text-[var(--muted)] font-semibold">No players yet…</p>
          ) : (
            <ul className="space-y-2 mb-5">
              {players.map(p => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 font-bold bg-white border-2 border-[var(--border)] rounded-lg px-3 py-2"
                >
                  <span className="flex items-center gap-2 truncate">
                    <span>👤</span> {p.guestName}
                  </span>
                  {isHost && (
                    <button
                      onClick={() => handleRemove(p.id)}
                      disabled={pending}
                      aria-label={`Remove ${p.guestName}`}
                      className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-full text-[var(--muted)] hover:bg-red-100 hover:text-red-600 transition-colors disabled:opacity-40 text-lg leading-none"
                    >
                      ×
                    </button>
                  )}
                  {!isLocal && (
                    <span
                      className={`text-xs font-bold uppercase tracking-wide px-2 py-1 rounded-full flex-shrink-0 ${
                        p.ready ? 'bg-[#16a34a] text-white' : 'bg-[var(--surface2)] text-[var(--muted)]'
                      }`}
                    >
                      {p.ready ? 'Ready' : 'Waiting'}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          {isHost ? (
            <>
              <button
                onClick={handleStart}
                disabled={pending || !canStart}
                className="w-full bg-[var(--accent)] text-white py-3 rounded-xl font-bold hover:brightness-110 disabled:opacity-50 transition-all shadow-[0_2px_0_#b83208]"
              >
                Start Game →
              </button>
              {!hasEnoughPlayers && (
                <p className="text-xs font-bold text-amber-700 mt-2 text-center">
                  Add at least {minPlayers} players to start ({minPlayers - players.length} more needed).
                </p>
              )}
              {hasEnoughPlayers && !isLocal && !allReady && (
                <p className="text-xs font-semibold text-[var(--muted)] mt-2 text-center">
                  Waiting for everyone to be ready…
                </p>
              )}
              {startError && (
                <p className="text-xs font-bold text-[#dc2626] mt-2 text-center">{startError}</p>
              )}
            </>
          ) : (
            players.length > 0 && (
              <p className="text-xs font-semibold text-[var(--muted)] text-center">
                Waiting for the host to start the game…
              </p>
            )
          )}
        </div>
      </div>

      {isHost && !isLocal && <PlayerRecovery sessionId={sessionId} players={players} />}
      {!isHost && !isLocal && !me && (
        <p className="mt-5 text-center text-sm text-[var(--muted)]">
          Already joined before? Ask the host for a private recovery link to restore your existing player.
        </p>
      )}

      {/* Footer hint */}
      <p className="text-center text-xs text-[var(--muted)] font-semibold mt-6">
        {isLocal
          ? 'Add everyone playing on this device, then hit Start Game.'
          : 'This screen updates automatically as players join and get ready.'}
      </p>
    </>
  )
}
