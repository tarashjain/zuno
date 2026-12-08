'use server'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { shuffle } from '@/lib/shuffle'
import { SPYFALL_BY_ID, SPYFALL_LOCATIONS } from '@/lib/spyfall-locations'

export type SpyfallPublic = {
  kind: 'spyfall'
  roundKey: string
  phase: 'playing' | 'revealed'
  durationMinutes: number
  roundEndsAt: number
  firstAskerId: number
  reveal: {
    spyId: number
    spyName: string
    locationName: string
    locationEmoji: string
    guessedLocationName: string | null
    spyWon: boolean | null
    roles: { playerId: number; guestName: string; role: string }[]
  } | null
}

type SpyfallSecret = {
  kind: 'spyfall'
  locationId: string
  spyId: number
  roles: Record<string, string> // playerId -> role name (excluding spy)
}

const asInputJson = (value: unknown) => value as Prisma.InputJsonValue

export async function startSpyfallRound(sessionId: string, durationMinutes = 8): Promise<SpyfallPublic> {
  const { room } = await requireRoomHost(sessionId)
  if (room.status !== 'active') throw new Error('The game is not active.')
  if (room.game.slug !== 'spyfall') throw new Error('Invalid Spyfall room.')

  const players = await prisma.sessionPlayer.findMany({
    where: { sessionId },
    orderBy: { joinedAt: 'asc' },
    select: { id: true },
  })
  if (players.length < 3) throw new Error('Spyfall needs at least 3 players.')

  const safeMinutes = [5, 6, 8, 10].includes(durationMinutes) ? durationMinutes : 8
  const location = SPYFALL_LOCATIONS[Math.floor(Math.random() * SPYFALL_LOCATIONS.length)]
  const spy = players[Math.floor(Math.random() * players.length)]
  const firstAsker = players[Math.floor(Math.random() * players.length)]

  const shuffledRoles = shuffle(location.roles)
  const roles: Record<string, string> = {}
  let roleIdx = 0
  for (const player of players) {
    if (player.id === spy.id) continue
    roles[String(player.id)] = shuffledRoles[roleIdx % shuffledRoles.length]
    roleIdx++
  }

  const publicState: SpyfallPublic = {
    kind: 'spyfall',
    roundKey: randomUUID(),
    phase: 'playing',
    durationMinutes: safeMinutes,
    roundEndsAt: Date.now() + safeMinutes * 60 * 1000,
    firstAskerId: firstAsker.id,
    reveal: null,
  }
  const secretState: SpyfallSecret = {
    kind: 'spyfall',
    locationId: location.id,
    spyId: spy.id,
    roles,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(publicState), secretState: asInputJson(secretState) },
  })
  return publicState
}

export async function getSpyfallSecret(sessionId: string, requestedPlayerId: number) {
  const actor = await requireRoomActor(sessionId)
  if (actor.room.game.slug !== 'spyfall') throw new Error('Invalid Spyfall room.')
  const mayRead = actor.playerId === requestedPlayerId || (actor.isHost && actor.room.mode === 'local')
  if (!mayRead) throw new Error('You may only view your own Spyfall card.')

  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      boardState: true,
      secretState: true,
      players: { select: { id: true } },
    },
  })
  const publicState = session?.boardState as SpyfallPublic | null
  const secretState = session?.secretState as SpyfallSecret | null
  if (!session || publicState?.kind !== 'spyfall' || secretState?.kind !== 'spyfall') {
    throw new Error('No Spyfall round is active.')
  }
  if (!session.players.some(p => p.id === requestedPlayerId)) {
    throw new Error('Player does not belong to this room.')
  }

  if (requestedPlayerId === secretState.spyId) {
    return { isSpy: true as const }
  }

  const location = SPYFALL_BY_ID.get(secretState.locationId)
  if (!location) throw new Error('Location is unavailable.')
  return {
    isSpy: false as const,
    locationName: location.name,
    locationEmoji: location.emoji,
    role: secretState.roles[String(requestedPlayerId)] ?? 'Visitor',
  }
}

function buildReveal(
  players: { id: number; guestName: string }[],
  secret: SpyfallSecret,
  guessedLocationId: string | null
): SpyfallPublic['reveal'] {
  const location = SPYFALL_BY_ID.get(secret.locationId)
  const guessed = guessedLocationId ? SPYFALL_BY_ID.get(guessedLocationId) : null
  const spy = players.find(p => p.id === secret.spyId)
  return {
    spyId: secret.spyId,
    spyName: spy?.guestName ?? 'Unknown',
    locationName: location?.name ?? 'Unknown',
    locationEmoji: location?.emoji ?? '📍',
    guessedLocationName: guessed?.name ?? null,
    spyWon: guessedLocationId !== null ? guessedLocationId === secret.locationId : null,
    roles: players.map(p => ({
      playerId: p.id,
      guestName: p.guestName,
      role: p.id === secret.spyId ? '🕵️ The Spy' : (secret.roles[String(p.id)] ?? 'Visitor'),
    })),
  }
}

export async function guessSpyfallLocation(sessionId: string, locationId: string): Promise<SpyfallPublic> {
  const actor = await requireRoomActor(sessionId)
  if (actor.room.status !== 'active' || actor.room.game.slug !== 'spyfall') {
    throw new Error('No active Spyfall round in this room.')
  }
  if (!SPYFALL_BY_ID.has(locationId)) throw new Error('Choose a valid location.')

  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      boardState: true,
      secretState: true,
      players: { orderBy: { joinedAt: 'asc' }, select: { id: true, guestName: true } },
    },
  })
  const publicState = session?.boardState as SpyfallPublic | null
  const secretState = session?.secretState as SpyfallSecret | null
  if (!session || publicState?.kind !== 'spyfall' || secretState?.kind !== 'spyfall' || publicState.phase !== 'playing') {
    throw new Error('No active Spyfall round to guess on.')
  }

  const allowed = actor.playerId === secretState.spyId || (actor.isHost && actor.room.mode === 'local')
  if (!allowed) throw new Error('Only the Spy (or host in local mode) can submit a location guess.')

  const nextState: SpyfallPublic = {
    ...publicState,
    phase: 'revealed',
    reveal: buildReveal(session.players, secretState, locationId),
  }

  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } })
  return nextState
}

export async function revealSpyfallRound(sessionId: string): Promise<SpyfallPublic> {
  const { room } = await requireRoomHost(sessionId)
  if (room.status !== 'active' || room.game.slug !== 'spyfall') throw new Error('Invalid Spyfall room.')

  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      boardState: true,
      secretState: true,
      players: { orderBy: { joinedAt: 'asc' }, select: { id: true, guestName: true } },
    },
  })
  const publicState = session?.boardState as SpyfallPublic | null
  const secretState = session?.secretState as SpyfallSecret | null
  if (!session || publicState?.kind !== 'spyfall' || secretState?.kind !== 'spyfall') {
    throw new Error('No Spyfall round is active.')
  }

  const nextState: SpyfallPublic = {
    ...publicState,
    phase: 'revealed',
    reveal: buildReveal(session.players, secretState, null),
  }

  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } })
  return nextState
}
