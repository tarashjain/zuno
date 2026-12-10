'use server'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { shuffle } from '@/lib/shuffle'

export type BollywoodSongItem = { id: number; title: string; movie: string; era: string }
export type BeatsTeam = 'A' | 'B'
export type BeatsPhase = 'spin' | 'reveal' | 'acting' | 'result' | 'gameover'

const ERA_ORDER = ['1950s-80s', '1990s', '2000s', '2010s'] as const
const TIMER_SECS = 60

export type BollywoodBeatsPublic = {
  kind: 'bollywood-beats'
  phase: BeatsPhase
  stateKey: string
  teamAName: string
  teamBName: string
  assignments: Record<string, BeatsTeam>
  teamOrder: { A: number[]; B: number[] }
  maxRounds: number
  currentTeam: BeatsTeam
  actorIdxA: number
  actorIdxB: number
  teamACards: number
  teamBCards: number
  roundsA: number
  roundsB: number
  spin: { key: string; era: string; slot: number; jitter: number; hasSong: boolean } | null
  actingEndsAt: number | null
  lastResult: { gotIt: boolean; title: string; movie: string; era: string } | null
}

type BollywoodBeatsSecret = {
  kind: 'bollywood-beats'
  pool: Record<string, BollywoodSongItem[]>
  currentSong: BollywoodSongItem | null
}

const asInputJson = (value: unknown) => value as Prisma.InputJsonValue

function currentActorId(state: BollywoodBeatsPublic): number | null {
  const list = state.currentTeam === 'A' ? state.teamOrder.A : state.teamOrder.B
  if (list.length === 0) return null
  const idx = state.currentTeam === 'A' ? state.actorIdxA : state.actorIdxB
  return list[idx % list.length]
}

async function getBeatsSession(sessionId: string) {
  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      status: true,
      boardState: true,
      secretState: true,
      game: { select: { slug: true } },
      players: { orderBy: { joinedAt: 'asc' }, select: { id: true, guestName: true } },
    },
  })
  if (!session || session.game.slug !== 'bollywood-beats') throw new Error('Invalid Bollywood Beats room.')
  if (session.status !== 'active') throw new Error('The game is not active.')
  const rawBoard = session.boardState as BollywoodBeatsPublic | null
  const rawSecret = session.secretState as BollywoodBeatsSecret | null
  return {
    players: session.players,
    state: rawBoard?.kind === 'bollywood-beats' ? rawBoard : null,
    secret: rawSecret?.kind === 'bollywood-beats' ? rawSecret : null,
  }
}

export async function getAllBollywoodSongs() {
  return prisma.bollywoodSong.findMany()
}

export async function startBollywoodBeatsGame(
  sessionId: string,
  input: { teamAName: string; teamBName: string; assignments: Record<string, BeatsTeam>; maxRounds: number }
): Promise<BollywoodBeatsPublic> {
  await requireRoomHost(sessionId)
  const [{ players }, allSongs] = await Promise.all([
    getBeatsSession(sessionId),
    prisma.bollywoodSong.findMany({ select: { id: true, title: true, movie: true, era: true } }),
  ])
  if (allSongs.length === 0) throw new Error('No Bollywood songs are seeded yet.')

  const validIds = new Set(players.map(p => p.id))
  const teamA: number[] = []
  const teamB: number[] = []
  const cleanAssignments: Record<string, BeatsTeam> = {}

  for (const player of players) {
    const team = input.assignments[String(player.id)]
    if (team === 'A') { teamA.push(player.id); cleanAssignments[String(player.id)] = 'A' }
    else if (team === 'B') { teamB.push(player.id); cleanAssignments[String(player.id)] = 'B' }
  }
  for (const idStr of Object.keys(input.assignments)) {
    if (!validIds.has(Number(idStr))) throw new Error('Unknown player in team assignment.')
  }
  if (teamA.length === 0 || teamB.length === 0) {
    throw new Error('Assign at least one player to each team before starting.')
  }

  const pool: Record<string, BollywoodSongItem[]> = {}
  for (const era of ERA_ORDER) {
    pool[era] = shuffle(allSongs.filter(s => s.era === era))
  }

  const teamAName = (input.teamAName || 'Team A').trim().slice(0, 30) || 'Team A'
  const teamBName = (input.teamBName || 'Team B').trim().slice(0, 30) || 'Team B'
  const maxRounds = Number.isInteger(input.maxRounds) && input.maxRounds > 0 ? Math.min(input.maxRounds, 50) : 0

  const publicState: BollywoodBeatsPublic = {
    kind: 'bollywood-beats',
    phase: 'spin',
    stateKey: randomUUID(),
    teamAName,
    teamBName,
    assignments: cleanAssignments,
    teamOrder: { A: teamA, B: teamB },
    maxRounds,
    currentTeam: 'A',
    actorIdxA: 0,
    actorIdxB: 0,
    teamACards: 0,
    teamBCards: 0,
    roundsA: 0,
    roundsB: 0,
    spin: null,
    actingEndsAt: null,
    lastResult: null,
  }
  const secretState: BollywoodBeatsSecret = {
    kind: 'bollywood-beats',
    pool,
    currentSong: null,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(publicState), secretState: asInputJson(secretState) },
  })
  return publicState
}

export async function spinBollywoodBeatsWheel(sessionId: string): Promise<BollywoodBeatsPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getBeatsSession(sessionId)
  if (!state || !secret || state.phase !== 'spin') throw new Error('The wheel is not ready to spin.')

  const actorId = currentActorId(state)
  const allowed = actor.isHost || (actor.playerId !== null && actor.playerId === actorId)
  if (!allowed) throw new Error('Only the active player or host can spin the wheel.')

  const eraIdx = Math.floor(Math.random() * ERA_ORDER.length)
  const era = ERA_ORDER[eraIdx]
  const eraSongs = secret.pool[era] ?? []
  const song = eraSongs.length > 0 ? eraSongs[0] : null
  const updatedPool = song
    ? { ...secret.pool, [era]: eraSongs.slice(1) }
    : secret.pool

  const slot = Math.random() < 0.5 ? eraIdx : eraIdx + 4
  const jitter = (Math.random() - 0.5) * 20

  const nextPublic: BollywoodBeatsPublic = {
    ...state,
    stateKey: randomUUID(),
    spin: { key: randomUUID(), era, slot, jitter, hasSong: song !== null },
  }
  const nextSecret: BollywoodBeatsSecret = {
    kind: 'bollywood-beats',
    pool: updatedPool,
    currentSong: song,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function finishBollywoodBeatsSpin(sessionId: string): Promise<BollywoodBeatsPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getBeatsSession(sessionId)
  if (!state || !secret) throw new Error('No Bollywood Beats game is active.')
  if (state.phase !== 'spin' || !state.spin) return state

  const actorId = currentActorId(state)
  const allowed = actor.isHost || (actor.playerId !== null && actor.playerId === actorId)
  if (!allowed) throw new Error('Only the active player or host can advance after the spin.')

  let nextPhase: BeatsPhase = 'reveal'
  if (!secret.currentSong) {
    const anyLeft = ERA_ORDER.some(e => (secret.pool[e]?.length ?? 0) > 0)
    nextPhase = anyLeft ? 'spin' : 'gameover'
  }

  const nextPublic: BollywoodBeatsPublic = {
    ...state,
    phase: nextPhase,
    stateKey: randomUUID(),
  }

  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } })
  return nextPublic
}

export async function getBollywoodBeatsSong(sessionId: string): Promise<BollywoodSongItem> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getBeatsSession(sessionId)
  if (!state || !secret || !secret.currentSong || !['reveal', 'acting'].includes(state.phase)) {
    throw new Error('No song card is active right now.')
  }

  const actorId = currentActorId(state)
  const isLocalHost = actor.isHost && actor.room.mode === 'local'
  const isActingPlayer = actor.playerId !== null && actor.playerId === actorId
  if (!isLocalHost && !isActingPlayer) {
    throw new Error('Only the acting player can see the secret song card.')
  }

  return secret.currentSong
}

export async function startBollywoodBeatsTimer(sessionId: string): Promise<BollywoodBeatsPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state } = await getBeatsSession(sessionId)
  if (!state || state.phase !== 'reveal') throw new Error('Reveal the song before starting the timer.')

  const actorId = currentActorId(state)
  const allowed = actor.isHost || (actor.playerId !== null && actor.playerId === actorId)
  if (!allowed) throw new Error('Only the acting player or host can start the timer.')

  const nextPublic: BollywoodBeatsPublic = {
    ...state,
    phase: 'acting',
    stateKey: randomUUID(),
    actingEndsAt: Date.now() + TIMER_SECS * 1000,
  }
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } })
  return nextPublic
}

export async function recordBollywoodBeatsResult(sessionId: string, gotIt: boolean): Promise<BollywoodBeatsPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getBeatsSession(sessionId)
  if (!state || !secret) throw new Error('No Bollywood Beats game is active.')
  if (state.phase !== 'acting') return state

  const actorId = currentActorId(state)
  const allowed = actor.isHost || (actor.playerId !== null && actor.playerId === actorId)
  if (!allowed) throw new Error('Only the acting player or host can score the turn.')

  const song = secret.currentSong
  const nextPublic: BollywoodBeatsPublic = {
    ...state,
    phase: 'result',
    stateKey: randomUUID(),
    actingEndsAt: null,
    teamACards: state.currentTeam === 'A' && gotIt ? state.teamACards + 1 : state.teamACards,
    teamBCards: state.currentTeam === 'B' && gotIt ? state.teamBCards + 1 : state.teamBCards,
    actorIdxA: state.currentTeam === 'A' ? state.actorIdxA + 1 : state.actorIdxA,
    actorIdxB: state.currentTeam === 'B' ? state.actorIdxB + 1 : state.actorIdxB,
    roundsA: state.currentTeam === 'A' ? state.roundsA + 1 : state.roundsA,
    roundsB: state.currentTeam === 'B' ? state.roundsB + 1 : state.roundsB,
    lastResult: song ? { gotIt, title: song.title, movie: song.movie, era: song.era } : null,
  }
  const nextSecret: BollywoodBeatsSecret = { ...secret, currentSong: null }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function continueBollywoodBeats(sessionId: string): Promise<BollywoodBeatsPublic> {
  const actor = await requireRoomActor(sessionId)
  const { players, state, secret } = await getBeatsSession(sessionId)
  if (!state || !secret || state.phase !== 'result') throw new Error('Finish the current turn first.')

  const allowed = actor.isHost || actor.playerId !== null
  if (!allowed) throw new Error('You are not authorized to continue.')

  const anyLeft = ERA_ORDER.some(e => (secret.pool[e]?.length ?? 0) > 0)
  const maxReached = state.maxRounds > 0 && state.roundsA >= state.maxRounds && state.roundsB >= state.maxRounds
  const gameOver = !anyLeft || maxReached

  const nextPublic: BollywoodBeatsPublic = gameOver
    ? { ...state, phase: 'gameover', stateKey: randomUUID(), spin: null, actingEndsAt: null }
    : {
        ...state,
        phase: 'spin',
        stateKey: randomUUID(),
        currentTeam: state.currentTeam === 'A' ? 'B' : 'A',
        spin: null,
        actingEndsAt: null,
        lastResult: null,
      }

  if (gameOver) {
    const scoreRows: Prisma.ScoreCreateManyInput[] = players
      .filter(p => state.assignments[String(p.id)])
      .map(p => {
        const team = state.assignments[String(p.id)]
        return {
          playerId: p.id,
          round: Math.max(state.roundsA, state.roundsB, 1),
          points: team === 'A' ? state.teamACards : state.teamBCards,
          notes: team === 'A' ? state.teamAName : state.teamBName,
        }
      })
    await prisma.$transaction([
      ...(scoreRows.length > 0 ? [prisma.score.createMany({ data: scoreRows })] : []),
      prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } }),
    ])
  } else {
    await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } })
  }
  return nextPublic
}

export async function resetBollywoodBeatsGame(sessionId: string): Promise<null> {
  await requireRoomHost(sessionId)
  await getBeatsSession(sessionId)
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: Prisma.JsonNull, secretState: Prisma.JsonNull },
  })
  return null
}
