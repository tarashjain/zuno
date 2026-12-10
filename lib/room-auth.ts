import { cookies } from 'next/headers'
import { getServerSession } from 'next-auth'
import prisma from '@/lib/db'
import { authOptions } from '@/lib/auth'
import { readPlayerToken } from '@/lib/player-token'

export const playerCookieName = (sessionId: string) => `zuno_player_${sessionId}`

function isSameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()
}

export type RoomSummary = {
  id: string
  hostEmail: string | null
  mode: string
  status: string
  game: { slug: string }
}

export async function resolveRoomActor<TRoom extends Pick<RoomSummary, 'id' | 'hostEmail'>>(
  room: TRoom,
  options?: { includePlayer?: boolean }
) {
  const includePlayer = options?.includePlayer ?? true
  const parsedPlayerId = includePlayer
    ? readPlayerToken(room.id, cookies().get(playerCookieName(room.id))?.value)
    : null

  const [authSession, player] = await Promise.all([
    getServerSession(authOptions),
    parsedPlayerId !== null
      ? prisma.sessionPlayer.findFirst({ where: { id: parsedPlayerId, sessionId: room.id }, select: { id: true } })
      : Promise.resolve(null),
  ])

  const isHost = isSameEmail(authSession?.user?.email, room.hostEmail)

  return {
    room,
    isHost,
    playerId: player?.id ?? null,
    authorized: isHost || !!player,
  }
}

export async function getRoomActor(sessionId: string, options?: { includePlayer?: boolean }) {
  const includePlayer = options?.includePlayer ?? true
  const parsedPlayerId = includePlayer
    ? readPlayerToken(sessionId, cookies().get(playerCookieName(sessionId))?.value)
    : null

  const [room, authSession] = await Promise.all([
    prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: { id: true, hostEmail: true, mode: true, status: true, game: { select: { slug: true } } },
    }),
    getServerSession(authOptions),
  ])

  if (!room) return { room: null, isHost: false, playerId: null, authorized: false }

  const isHost = isSameEmail(authSession?.user?.email, room.hostEmail)
  const player = parsedPlayerId !== null
    ? await prisma.sessionPlayer.findFirst({ where: { id: parsedPlayerId, sessionId }, select: { id: true } })
    : null

  return {
    room,
    isHost,
    playerId: player?.id ?? null,
    authorized: isHost || !!player,
  }
}

export async function requireRoomActor(sessionId: string) {
  const actor = await getRoomActor(sessionId)
  if (!actor.room) throw new Error('Room not found.')
  if (!actor.authorized) throw new Error('You are not authorized to update this room.')
  return actor
}

export async function requireRoomHost(sessionId: string) {
  const actor = await getRoomActor(sessionId, { includePlayer: false })
  if (!actor.room) throw new Error('Room not found.')
  if (!actor.isHost) throw new Error('Only the room host can perform this action.')
  return actor
}
