'use server'
import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { revalidatePath } from 'next/cache'

type WavelengthPublic = {
  kind: 'wavelength'
  roundKey: string
  spectrum: [string, string] // [left, right]
  psychicId: number
  phase: 'psychic-set' | 'team-guess' | 'revealed'
  clue?: string | null
  pointer?: number | null
  target?: number | null // revealed only once phase is 'revealed'
  teams?: Record<string, 'A' | 'B'>
}

type WavelengthSecret = {
  kind: 'wavelength'
  target: number
}

const asInputJson = (v: unknown) => v as Prisma.InputJsonValue

export async function startWavelengthRound(sessionId: string): Promise<WavelengthPublic> {
  const { room } = await requireRoomHost(sessionId)
  if (room.status !== 'active') throw new Error('The game is not active.')
  if (room.game.slug !== 'wavelength') throw new Error('Invalid game room.')

  const [players, spectraCount] = await Promise.all([
    prisma.sessionPlayer.findMany({ where: { sessionId }, select: { id: true }, orderBy: { joinedAt: 'asc' } }),
    prisma.wavelengthSpectrum.count(),
  ])

  const isLocal = room.mode === 'local'
  if (isLocal) {
    if (players.length < 2) throw new Error('Add at least two players so they can be split into two teams.')
  } else if (players.length < 4) {
    throw new Error('Share-code Wavelength needs at least 4 players split into two teams.')
  }

  if (spectraCount === 0) throw new Error('No Wavelength spectra are configured.')
  const chosen = await prisma.wavelengthSpectrum.findFirst({
    skip: Math.floor(Math.random() * spectraCount),
    select: { leftLabel: true, rightLabel: true },
  })
  if (!chosen) throw new Error('No Wavelength spectra are configured.')
  const psychic = players[Math.floor(Math.random() * players.length)]

  // Divide players into two teams by join order (alternating), so every round has balanced sides.
  const teams: Record<string, 'A' | 'B'> = Object.fromEntries(players.map((p, i) => [String(p.id), i % 2 === 0 ? 'A' : 'B']))

  const publicState: WavelengthPublic = {
    kind: 'wavelength',
    roundKey: randomUUID(),
    spectrum: [chosen.leftLabel, chosen.rightLabel],
    psychicId: psychic.id,
    // Local (pass-and-play) skips the separate "psychic sets clue" gate — one shared device,
    // so the psychic can just hide/peek the target and hand it over without a network round-trip.
    phase: isLocal ? 'team-guess' : 'psychic-set',
    clue: null,
    pointer: isLocal ? 50 : null,
    teams,
  }

  const secretState: WavelengthSecret = {
    kind: 'wavelength',
    target: Math.floor(Math.random() * 101),
  }

  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(publicState), secretState: asInputJson(secretState) } })
  revalidatePath(`/room/${sessionId}/play`)
  return publicState
}

export async function getWavelengthSecret(sessionId: string, requestedPlayerId: number) {
  const actor = await requireRoomActor(sessionId)
  const mayRead = actor.playerId === requestedPlayerId || (actor.isHost && actor.room.mode === 'local')
  if (!mayRead) throw new Error('You may only reveal the secret to the Psychic or the host (local mode).')

  const session = await prisma.gameSession.findUnique({ where: { id: sessionId }, select: { boardState: true, secretState: true, players: { select: { id: true, guestName: true } } } })
  const publicState = session?.boardState as WavelengthPublic | null
  const secretState = session?.secretState as WavelengthSecret | null
  if (!session || publicState?.kind !== 'wavelength' || secretState?.kind !== 'wavelength') throw new Error('No Wavelength round is active.')
  if (!session.players.some(p => p.id === requestedPlayerId)) throw new Error('Player does not belong to this room.')
  if (requestedPlayerId !== publicState.psychicId && !(actor.isHost && actor.room.mode === 'local')) {
    throw new Error('Only the Psychic can see the hidden target.')
  }

  return { target: secretState.target }
}

export async function startTeamGuessing(sessionId: string, clue: string) {
  const actor = await requireRoomActor(sessionId)
  if (actor.room.status !== 'active') throw new Error('The game is not active.')
  const cleanedClue = typeof clue === 'string' ? clue.trim() : ''
  if (!cleanedClue) throw new Error('Enter a clue before starting team guessing.')
  if (cleanedClue.length > 80) throw new Error('Clue must be 80 characters or fewer.')

  const session = await prisma.gameSession.findUnique({ where: { id: sessionId }, select: { boardState: true } })
  const publicState = session?.boardState as WavelengthPublic | null
  if (!session || publicState?.kind !== 'wavelength') throw new Error('No Wavelength round is active.')
  if (publicState.psychicId !== actor.playerId && !actor.isHost) throw new Error('Only the Psychic can start team guessing.')
  if (publicState.phase !== 'psychic-set') throw new Error('Team guessing has already started.')

  const nextState: WavelengthPublic = { ...publicState, phase: 'team-guess', clue: cleanedClue, pointer: 50 }
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } })
  revalidatePath(`/room/${sessionId}/play`)
  return nextState
}

export async function setWavelengthPointer(sessionId: string, pointer: number) {
  const actor = await requireRoomActor(sessionId)
  if (actor.room.status !== 'active') throw new Error('The game is not active.')
  if (!Number.isFinite(pointer) || pointer < 0 || pointer > 100) throw new Error('Pointer must be between 0 and 100.')

  const session = await prisma.gameSession.findUnique({ where: { id: sessionId }, select: { boardState: true } })
  const publicState = session?.boardState as WavelengthPublic | null
  if (!session || publicState?.kind !== 'wavelength') throw new Error('No Wavelength round is active.')
  if (publicState.phase !== 'team-guess') throw new Error('Not in the guessing phase.')

  // Local mode trusts the host to move the pointer for whichever team is huddled around the
  // shared device. In a share-code room, only the psychic's own teammates may move it —
  // not the psychic (who already knows the target) and not the opposing team.
  const isLocalHost = actor.isHost && actor.room.mode === 'local'
  if (!isLocalHost) {
    if (!actor.playerId) throw new Error('Join as a player to move the pointer.')
    if (actor.playerId === publicState.psychicId) throw new Error('The Psychic cannot move the pointer.')
    const psychicTeam = publicState.teams?.[String(publicState.psychicId)]
    const myTeam = publicState.teams?.[String(actor.playerId)]
    if (!myTeam || myTeam !== psychicTeam) throw new Error("Only the Psychic's team can move the pointer.")
  }

  const nextState: WavelengthPublic = { ...publicState, pointer }
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } })
  revalidatePath(`/room/${sessionId}/play`)
  return nextState
}

export async function revealWavelengthRound(sessionId: string) {
  await requireRoomHost(sessionId)
  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: { id: true, boardState: true, secretState: true, players: { select: { id: true, scores: { select: { round: true } } } } },
  })
  const publicState = session?.boardState as WavelengthPublic | null
  const secretState = session?.secretState as WavelengthSecret | null
  if (!session || publicState?.kind !== 'wavelength' || secretState?.kind !== 'wavelength') throw new Error('No Wavelength round is active.')
  if (publicState.phase !== 'team-guess') throw new Error('Team must be guessing first.')
  if (publicState.pointer === undefined || publicState.pointer === null) throw new Error('Team must set the pointer.')

  // compute points based on distance from target
  const pointer = publicState.pointer
  const target = secretState.target
  const dist = Math.abs(pointer - target)
  let points = 0
  if (dist <= 4) points = 4
  else if (dist <= 12) points = 3
  else if (dist <= 25) points = 2

  const players = session.players
  const teamOf = (pId: number) => publicState.teams?.[String(pId)] ?? (players.findIndex(p => p.id === pId) % 2 === 0 ? 'A' : 'B')
  const psychicTeam = teamOf(publicState.psychicId)

  // award points to all players on psychicTeam
  const round = Math.max(0, ...players.flatMap(p => p.scores.map(s => s.round))) + 1
  const nextState: WavelengthPublic = { ...publicState, phase: 'revealed', target, pointer }
  const scoreRows = points > 0
    ? players.filter(p => teamOf(p.id) === psychicTeam).map(p => ({ playerId: p.id, points, round, notes: 'Wavelength' }))
    : []

  await prisma.$transaction([
    ...(scoreRows.length > 0 ? [prisma.score.createMany({ data: scoreRows })] : []),
    prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } }),
  ])
  revalidatePath(`/room/${sessionId}/play`)

  return { state: nextState, points, distance: dist }
}
