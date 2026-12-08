'use server'
import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { revalidatePath } from 'next/cache'

export type JudgementPublic = {
  kind: 'judgement'
  round: number
  roundKey: string
  bids: Record<string, number | null>
  won: Record<string, number | null>
}

const asInputJson = (v: unknown) => v as Prisma.InputJsonValue

function defaultState(playerIds: number[]): JudgementPublic {
  return {
    kind: 'judgement',
    round: 1,
    roundKey: randomUUID(),
    bids: Object.fromEntries(playerIds.map(id => [String(id), null])),
    won: Object.fromEntries(playerIds.map(id => [String(id), null])),
  }
}

async function getOrInitState(sessionId: string) {
  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      status: true,
      boardState: true,
      game: { select: { slug: true } },
      players: { select: { id: true } },
    },
  })
  if (!session) throw new Error('Session not found')
  if (session.game.slug !== 'judgement-card-game' || session.status !== 'active') throw new Error('No active Judgement game in this room.')
  const existing = session.boardState as JudgementPublic | null
  if (existing?.kind === 'judgement') return { session, state: existing }

  const state = defaultState(session.players.map(p => p.id))
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(state) } })
  return { session, state }
}

export async function submitJudgementBid(sessionId: string, playerId: number, bid: number) {
  const actor = await requireRoomActor(sessionId)
  if (actor.room.status !== 'active') throw new Error('The game is not active.')
  const allowed = actor.playerId === playerId || (actor.isHost && actor.room.mode === 'local')
  if (!allowed) throw new Error('You can only enter your own bid.')

  const { state } = await getOrInitState(sessionId)
  if (!Object.prototype.hasOwnProperty.call(state.bids, String(playerId))) throw new Error('Player does not belong to this room.')

  const nextState: JudgementPublic = { ...state, bids: { ...state.bids, [String(playerId)]: bid } }
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } })
  revalidatePath(`/room/${sessionId}/play`)
  return nextState
}

export async function submitJudgementWon(sessionId: string, playerId: number, won: number) {
  const { room, isHost } = await requireRoomActor(sessionId)
  if (room.status !== 'active') throw new Error('The game is not active.')
  if (!isHost) throw new Error('Only the host records tricks won.')

  const { state } = await getOrInitState(sessionId)
  if (!Object.prototype.hasOwnProperty.call(state.won, String(playerId))) throw new Error('Player does not belong to this room.')

  const nextState: JudgementPublic = { ...state, won: { ...state.won, [String(playerId)]: won } }
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } })
  revalidatePath(`/room/${sessionId}/play`)
  return nextState
}

export async function completeJudgementRound(
  sessionId: string,
  localRound?: { bids: Record<string, number>; won: Record<string, number> }
) {
  const { room } = await requireRoomHost(sessionId)
  const { session, state } = await getOrInitState(sessionId)

  const useLocal = localRound !== undefined
  if (useLocal && room.mode !== 'local') throw new Error('Batch round submission is only allowed in local mode.')

  const bids = useLocal ? localRound.bids : state.bids
  const wonMap = useLocal ? localRound.won : state.won

  const scoreRows: Prisma.ScoreCreateManyInput[] = []
  for (const player of session.players) {
    const key = String(player.id)
    const bid = bids[key]
    const won = wonMap[key]
    if (bid === null || bid === undefined || won === null || won === undefined || !Number.isInteger(bid) || !Number.isInteger(won)) {
      throw new Error('Every player needs a bid and a tricks-won value before completing the round.')
    }
    const points = bid === won ? 10 + won : 0
    scoreRows.push({ playerId: player.id, round: state.round, points, notes: `Bid: ${bid}, Won: ${won}` })
  }

  const nextState = defaultState(session.players.map(p => p.id))
  nextState.round = state.round + 1

  await prisma.$transaction([
    ...(scoreRows.length > 0 ? [prisma.score.createMany({ data: scoreRows })] : []),
    prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextState) } }),
  ])
  revalidatePath(`/room/${sessionId}/play`)
  return nextState
}
