'use server'
import prisma from '@/lib/db'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { playerCookieName, requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { createPlayerTokenSigner, readPlayerToken, PLAYER_TOKEN_MAX_AGE } from '@/lib/player-token'

const MAX_NOTE_LENGTH = 200
const MAX_ROUND_ENTRIES = 100
const MAX_ROOM_PLAYERS = 30
const HOST_ONLY_SHARE_GAMES = new Set(['buzzer', 'mafia'])
const GAME_MIN_PLAYERS: Record<string, number> = {
  mafia: 4,
  taboo: 4,
  spyfall: 3,
  tilesync: 2,
  buzzer: 2,
}

function isSameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()
}

function normalizeNotes(notes?: string): string | undefined {
  if (notes === undefined) return undefined
  if (typeof notes !== 'string') throw new Error('Notes must be text.')
  const trimmed = notes.trim()
  if (trimmed.length > MAX_NOTE_LENGTH) throw new Error(`Notes must be ${MAX_NOTE_LENGTH} characters or fewer.`)
  return trimmed || undefined
}

export async function submitScore(
  sessionId: string,
  playerId: number,
  points: number,
  round: number,
  notes?: string
) {
  const { room } = await requireRoomActor(sessionId)
  if (room.status !== 'active') throw new Error('The game is not active.')
  if (!['farkle', '5-second-rule', 'score-keeper'].includes(room.game.slug)) {
    throw new Error('Use this game’s scoring action.')
  }
  if (!Number.isInteger(points) || points < -2_147_483_648 || points > 2_147_483_647) throw new Error('Score must be a valid whole number.')
  if (!Number.isInteger(round) || round < 1 || round > 2_147_483_647) throw new Error('Round must be a positive whole number.')
  const cleanNotes = normalizeNotes(notes)

  const player = await prisma.sessionPlayer.findFirst({ where: { id: playerId, sessionId }, select: { id: true } })
  if (!player) throw new Error('Player does not belong to this room.')

  await prisma.score.create({ data: { playerId, points, round, notes: cleanNotes } })
  revalidatePath(`/room/${sessionId}/play`)
}

export async function submitRoundScores(
  sessionId: string,
  round: number,
  entries: { playerId: number; points: number; notes?: string }[]
) {
  const { room } = await requireRoomActor(sessionId)
  if (room.status !== 'active') throw new Error('The game is not active.')
  if (room.game.slug !== 'score-keeper') throw new Error('Use this game’s scoring action.')
  if (!Number.isInteger(round) || round < 1 || round > 2_147_483_647) throw new Error('Round must be a positive whole number.')
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('Enter at least one score.')
  if (entries.length > MAX_ROUND_ENTRIES) throw new Error('Too many score entries in one round.')

  const seenPlayerIds = new Set<number>()
  const normalizedEntries = entries.map(entry => {
    if (!Number.isInteger(entry.points) || entry.points < -2_147_483_648 || entry.points > 2_147_483_647) {
      throw new Error('Score must be a valid whole number.')
    }
    if (seenPlayerIds.has(entry.playerId)) {
      throw new Error('Duplicate player score in round.')
    }
    seenPlayerIds.add(entry.playerId)
    return { playerId: entry.playerId, points: entry.points, notes: normalizeNotes(entry.notes) }
  })

  const playerIds = Array.from(seenPlayerIds)
  const validPlayers = await prisma.sessionPlayer.findMany({
    where: { sessionId, id: { in: playerIds } },
    select: { id: true },
  })
  if (validPlayers.length !== playerIds.length) throw new Error('Player does not belong to this room.')

  await prisma.score.createMany({
    data: normalizedEntries.map(e => ({ playerId: e.playerId, points: e.points, round, notes: e.notes })),
  })
  revalidatePath(`/room/${sessionId}/play`)
}

export async function joinSession(
  sessionId: string,
  guestName: string
): Promise<{ ok: boolean; id?: number; reason?: string }> {
  const name = guestName.trim()
  if (!name) return { ok: false, reason: 'Enter a name.' }
  if (name.length > 40) return { ok: false, reason: 'Name must be 40 characters or fewer.' }

  const room = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      status: true,
      mode: true,
      hostEmail: true,
      game: { select: { slug: true } },
      _count: { select: { players: true } },
    },
  })
  if (!room) return { ok: false, reason: 'Room not found.' }
  if (room.status !== 'lobby') return { ok: false, reason: 'This game has already started.' }
  const maxPlayers = room.game?.slug === 'buzzer' ? 40 : MAX_ROOM_PLAYERS
  if ((room._count?.players ?? 0) >= maxPlayers) {
    return { ok: false, reason: `This room already has the maximum of ${maxPlayers} players.` }
  }

  if (room.mode === 'local') {
    const authSession = await getServerSession(authOptions)
    if (!isSameEmail(authSession?.user?.email, room.hostEmail)) {
      return { ok: false, reason: 'Only the host can add players to a local game.' }
    }
  } else {
    if (room.game?.slug && HOST_ONLY_SHARE_GAMES.has(room.game.slug)) {
      const authSession = await getServerSession(authOptions)
      if (isSameEmail(authSession?.user?.email, room.hostEmail)) {
        return {
          ok: false,
          reason:
            room.game.slug === 'buzzer'
              ? 'As the host, you run the Buzzer Host Console — share the room code for players to join.'
              : 'As the host, you run the Mafia room controls — share the room code for players to join.',
        }
      }
    }
    // In a share-code room, one device/browser may only join as a single player —
    // everyone else must join from their own device using the room code.
    const existingPlayerId = readPlayerToken(sessionId, cookies().get(playerCookieName(sessionId))?.value)
    const existingPlayer = existingPlayerId !== null
      ? await prisma.sessionPlayer.findFirst({ where: { id: existingPlayerId, sessionId }, select: { guestName: true } })
      : null
    if (existingPlayer) {
      return { ok: false, reason: `You already joined this room as "${existingPlayer.guestName}".` }
    }
  }

  const existing = await prisma.sessionPlayer.findFirst({
    where: { sessionId, guestName: { equals: name, mode: 'insensitive' } },
    select: { id: true },
  })
  if (existing) return { ok: false, reason: `"${name}" is already in this game — pick a different name.` }

  let player: { id: number }
  try {
    const signToken = createPlayerTokenSigner(sessionId)
    player = await prisma.$transaction(async tx => {
      const joined = await tx.sessionPlayer.create({ data: { sessionId, guestName: name }, select: { id: true } })
      cookies().set(playerCookieName(sessionId), signToken(joined.id), {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: PLAYER_TOKEN_MAX_AGE,
      })
      return joined
    })
  } catch {
    return { ok: false, reason: 'Could not join the room. Please try again later.' }
  }

  revalidatePath(`/room/${sessionId}`)
  return { ok: true, id: player.id }
}

export async function toggleReady(sessionId: string, playerId: number) {
  const mine = readPlayerToken(sessionId, cookies().get(playerCookieName(sessionId))?.value)
  if (mine !== playerId) return { ok: false, reason: 'Not your player.' }

  const player = await prisma.sessionPlayer.findUnique({
    where: { id: playerId },
    select: { sessionId: true, ready: true, session: { select: { status: true } } },
  })
  if (!player || player.sessionId !== sessionId) return { ok: false, reason: 'Player not found.' }
  if (player.session.status !== 'lobby') return { ok: false, reason: 'This game has already started.' }

  await prisma.sessionPlayer.update({ where: { id: playerId }, data: { ready: !player.ready } })
  revalidatePath(`/room/${sessionId}`)
  return { ok: true }
}

export async function removePlayer(
  sessionId: string,
  playerId: number
): Promise<{ ok: boolean; reason?: string }> {
  const [authSession, room] = await Promise.all([
    getServerSession(authOptions),
    prisma.gameSession.findUnique({ where: { id: sessionId }, select: { status: true, hostEmail: true } }),
  ])
  if (!room) return { ok: false, reason: 'Room not found.' }
  if (!isSameEmail(authSession?.user?.email, room.hostEmail)) {
    return { ok: false, reason: 'Only the host can remove players.' }
  }
  if (room.status !== 'lobby') return { ok: false, reason: 'The game has already started.' }
  const removed = await prisma.sessionPlayer.deleteMany({ where: { id: playerId, sessionId, session: { status: 'lobby' } } })
  if (!removed.count) return { ok: false, reason: 'Player not found or the game has already started.' }
  revalidatePath(`/room/${sessionId}`)
  return { ok: true }
}

export async function startSession(sessionId: string): Promise<{ ok: boolean; reason?: string }> {
  const [authSession, gameSession] = await Promise.all([
    getServerSession(authOptions),
    prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: {
        status: true,
        mode: true,
        hostEmail: true,
        game: { select: { slug: true } },
        players: { select: { id: true, ready: true } },
      },
    }),
  ])

  if (!gameSession) return { ok: false, reason: 'Room not found.' }

  if (!isSameEmail(authSession?.user?.email, gameSession.hostEmail)) {
    return { ok: false, reason: 'Only the host can start the game.' }
  }

  if (gameSession.status !== 'lobby') return { ok: false, reason: 'This game has already started or ended.' }

  const minPlayers = GAME_MIN_PLAYERS[gameSession.game?.slug ?? ''] ?? 1
  if (gameSession.players.length < minPlayers) {
    return {
      ok: false,
      reason:
        minPlayers === 1
          ? 'Add at least one player first.'
          : `Add at least ${minPlayers} players before starting.`,
    }
  }

  if (gameSession.mode === 'individual' && !gameSession.players.every(p => p.ready)) {
    return { ok: false, reason: 'Waiting for all players to be ready.' }
  }

  const started = await prisma.gameSession.updateMany({ where: { id: sessionId, status: 'lobby' }, data: { status: 'active' } })
  if (!started.count) return { ok: false, reason: 'This game has already started or ended.' }
  revalidatePath(`/room/${sessionId}`)
  redirect(`/room/${sessionId}/play`)
}

export async function endGameSession(sessionId: string): Promise<{ ok: boolean; reason?: string }> {
  const { room } = await requireRoomHost(sessionId)
  if (room.status !== 'active') return { ok: false, reason: 'This game is not active.' }

  const ended = await prisma.gameSession.updateMany({
    where: { id: sessionId, status: 'active' },
    data: { status: 'completed' },
  })
  if (!ended.count) return { ok: false, reason: 'This game has already ended.' }

  revalidatePath(`/room/${sessionId}`)
  revalidatePath(`/room/${sessionId}/play`)
  revalidatePath('/history')
  return { ok: true }
}
