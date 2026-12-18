import prisma from '@/lib/db'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import LobbyLive from '@/components/room/LobbyLive'
import ShareCodeButtons from '@/components/room/ShareCodeButtons'
import { resolveRoomActor } from '@/lib/room-auth'
import { roomHasExpired } from '@/lib/room-expiry'
import { hasCustomDisplayName, isMissingColumnError } from '@/lib/display-name'

export default async function GameRoom({ params }: { params: { id: string } }) {
  const session = await prisma.gameSession.findUnique({
    where: { id: params.id },
    select: {
      id: true,
      code: true,
      mode: true,
      status: true,
      hostEmail: true,
      createdAt: true,
      game: { select: { name: true, slug: true } },
      players: {
        orderBy: { joinedAt: 'asc' },
        select: {
          id: true,
          guestName: true,
          ready: true,
          scores: { select: { points: true } },
        },
      },
    },
  })

  if (!session) return notFound()

  let status = session.status
  if (roomHasExpired(session.game.slug, status, session.createdAt)) {
    await prisma.gameSession.updateMany({
      where: { id: params.id, status: { not: 'completed' } },
      data: { status: 'completed' },
    })
    status = 'completed'
  }

  const actor = await resolveRoomActor({ ...session, status })

  // Only verified room members may enter an active game.
  if (status === 'active') {
    if (actor.authorized) redirect(`/room/${params.id}/play`)
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-3xl font-bold">Need to reconnect?</h1>
        <p className="mt-5 text-[var(--muted)]">This game has already started. Ask the host to open “Help a player reconnect” on the game board and send you a private recovery link.</p>
        <p className="mt-3 text-sm text-[var(--muted)]">The link restores your existing player and scores on this device.</p>
      </main>
    )
  }

  // Completed games show a summary — never allow rejoining.
  if (status === 'completed') {
    const topScores = session.players.map(p => ({
      id: p.id,
      name: p.guestName,
      total: p.scores.reduce((sum, s) => sum + s.points, 0),
    })).sort((a, b) => b.total - a.total)
    const maxScore = topScores[0]?.total ?? 0
    return (
      <main className="max-w-2xl mx-auto px-4 py-10">
        <div className="flex flex-wrap items-baseline gap-2 sm:gap-3 mb-6 pb-4 border-b-2 border-[var(--ink)]">
          <Link href="/" className="text-3xl font-extrabold tracking-tight leading-none">
            ZU<span className="text-[var(--accent)]">N</span>O
          </Link>
          <span className="text-[var(--muted)] font-semibold text-sm">| {session.game.name}</span>
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-1">Game Ended</p>
        <h1 className="text-3xl font-black mb-1">{session.game.name}</h1>
        <p className="text-sm text-[var(--muted)] mb-8">
          {new Date(session.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
        </p>
        {topScores.length > 0 ? (
          <ul className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl divide-y divide-[var(--border)] mb-8">
            {topScores.map((p, i) => (
              <li key={p.id} className={`flex items-center justify-between px-5 py-4 ${p.total === maxScore && maxScore > 0 ? 'bg-yellow-50' : ''}`}>
                <span className="font-bold">{i === 0 && maxScore > 0 ? '🏆 ' : ''}{p.name}</span>
                <span className="text-xl font-black">{p.total} pt{p.total !== 1 ? 's' : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[var(--muted)] mb-8">No scores recorded for this session.</p>
        )}
        <Link href="/history" className="inline-block px-6 py-3 bg-[var(--accent)] text-white font-bold rounded-xl hover:brightness-110 transition-all">
          ← Back to My Games
        </Link>
      </main>
    )
  }

  const isLocal = session.mode === 'local'
  const roomCode = session.code

  const isHost = actor.isHost
  const myPlayerId = actor.playerId

  const [hostUser, viewerSession] = await Promise.all([
    session.hostEmail
      ? prisma.user.findUnique({
          where: { email: session.hostEmail.trim().toLowerCase() },
          select: { displayName: true },
        }).catch(err => {
          if (isMissingColumnError(err)) return null
          throw err
        })
      : Promise.resolve(null),
    !isLocal ? getServerSession(authOptions) : Promise.resolve(null),
  ])
  const hostDisplayName = hostUser?.displayName?.trim() || null
  const defaultGuestName = !isLocal && hasCustomDisplayName(viewerSession?.user?.name, viewerSession?.user?.email)
    ? viewerSession?.user?.name ?? undefined
    : undefined

  const minPlayers =
    session.game.slug === 'mafia' || session.game.slug === 'taboo'
      ? 4
      : session.game.slug === 'spyfall'
        ? 3
        : session.game.slug === 'tilesync' || session.game.slug === 'buzzer'
          ? 2
          : 1

  return (
    <main className="max-w-2xl mx-auto p-6 md:p-10">
      {/* Header */}
      <div className="flex flex-wrap items-baseline gap-2 sm:gap-3 mb-6 pb-4 border-b-2 border-[var(--ink)]">
        <Link href="/" className="text-3xl font-extrabold tracking-tight leading-none">
          ZU<span className="text-[var(--accent)]">N</span>O
        </Link>
        <span className="text-[var(--muted)] font-semibold text-sm break-words">| {session.game.name}</span>
        {hostDisplayName && (
          <span className="ml-auto text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--cream)] border border-[var(--border)] text-[var(--muted)]">
            Hosted by <strong className="text-[var(--ink)]">{hostDisplayName}</strong>
          </span>
        )}
      </div>

      {/* Mode banner */}
      {isLocal ? (
        <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-xl p-4 mb-6 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Local Game</p>
            <p className="text-sm font-semibold mt-1">Add every player below on this device — no code needed.</p>
          </div>
          <span className="text-4xl">🖥️</span>
        </div>
      ) : (
        <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-xl p-4 mb-6 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Room Code</p>
            <p className="text-2xl sm:text-3xl font-extrabold tracking-widest mt-1 break-all">{roomCode}</p>
            <p className="text-xs font-semibold text-[var(--muted)] mt-1">
              Share this code — each player joins from their own device via Join Room.
            </p>
            <ShareCodeButtons code={roomCode} gameName={session.game.name} />
          </div>
          <span className="text-4xl">📱</span>
        </div>
      )}

      {!isHost && (
        <div className="bg-[var(--surface2)] border border-[var(--border)] rounded-xl p-3 mb-6 text-xs font-semibold text-[var(--muted)] text-center">
          {hostDisplayName
            ? `Only ${hostDisplayName} (the host) can start the game.`
            : 'Only the host who created this room can start the game.'}
        </div>
      )}

      <LobbyLive
        sessionId={params.id}
        mode={session.mode}
        isHost={isHost}
        initialStatus={status}
        initialPlayers={session.players.map(p => ({ id: p.id, guestName: p.guestName, ready: p.ready }))}
        initialMyPlayerId={myPlayerId}
        defaultGuestName={defaultGuestName}
        minPlayers={minPlayers}
        hostOnly={
          session.game.slug === 'buzzer'
            ? {
                title: 'You’re the Quiz Host',
                description:
                  'You configure teams, open & lock the buzzer, and judge answers — you don’t join as a player.',
              }
            : session.game.slug === 'mafia' && !isLocal
              ? {
                  title: 'You’re the Room Host',
                  description:
                    'You run Mafia phases, timers, and room controls — you don’t join as a player.',
                }
              : null
        }
      />
    </main>
  )
}
