'use server'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { shuffle } from '@/lib/shuffle'
import { TABOO_CARDS, TABOO_CARDS_BY_ID, type TabooCard } from '@/lib/taboo-cards'

export type TabooTeam = 'red' | 'blue'
export type TabooPhase = 'setup' | 'ready' | 'playing' | 'summary' | 'over'

export type TabooPublic = {
  kind: 'taboo'
  phase: TabooPhase
  turnKey: string
  playerTeams: Record<string, TabooTeam>
  teamOrder: { red: number[]; blue: number[] }
  teamCursors: { red: number; blue: number }
  scores: { red: number; blue: number }
  turnSeconds: number
  turn: TabooTeam
  clueGiverId: number | null
  turnEndsAt: number | null
  roundNumber: number
  turnStats: { correct: number; taboo: number; skipped: number }
  winner: TabooTeam | 'tie' | null
}

type TabooSecret = {
  kind: 'taboo'
  deck: number[]
  deckIndex: number
  currentCardId: number | null
}

const asInputJson = (value: unknown) => value as Prisma.InputJsonValue

function nextCardFromDeck(secret: TabooSecret): { cardId: number; secret: TabooSecret } {
  let deck = secret.deck
  let idx = secret.deckIndex
  if (idx >= deck.length) {
    deck = shuffle(TABOO_CARDS.map(c => c.id))
    idx = 0
  }
  const cardId = deck[idx]
  return {
    cardId,
    secret: { kind: 'taboo', deck, deckIndex: idx + 1, currentCardId: cardId },
  }
}

async function getTabooSession(sessionId: string) {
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
  if (!session || session.game.slug !== 'taboo') throw new Error('Invalid Taboo room.')
  if (session.status !== 'active') throw new Error('The game is not active.')
  const rawBoard = session.boardState as TabooPublic | null
  const rawSecret = session.secretState as TabooSecret | null
  return {
    players: session.players,
    state: rawBoard?.kind === 'taboo' ? rawBoard : null,
    secret: rawSecret?.kind === 'taboo' ? rawSecret : null,
  }
}

function defaultSetupState(playerTeams: Record<string, TabooTeam>, turnSeconds = 60): TabooPublic {
  return {
    kind: 'taboo',
    phase: 'setup',
    turnKey: randomUUID(),
    playerTeams,
    teamOrder: { red: [], blue: [] },
    teamCursors: { red: 0, blue: 0 },
    scores: { red: 0, blue: 0 },
    turnSeconds,
    turn: 'red',
    clueGiverId: null,
    turnEndsAt: null,
    roundNumber: 1,
    turnStats: { correct: 0, taboo: 0, skipped: 0 },
    winner: null,
  }
}

export async function setTabooTeams(
  sessionId: string,
  playerTeams: Record<string, TabooTeam>,
  turnSeconds = 60
): Promise<TabooPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getTabooSession(sessionId)
  if (state && state.phase !== 'setup') throw new Error('Teams can only be changed before the game starts.')
  const validIds = new Set(players.map(p => p.id))
  for (const idStr of Object.keys(playerTeams)) {
    if (!validIds.has(Number(idStr))) throw new Error('Unknown player in team assignment.')
  }
  const safeSeconds = [30, 60, 90].includes(turnSeconds) ? turnSeconds : 60
  const next = defaultSetupState(playerTeams, safeSeconds)
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(next) } })
  return next
}

export async function randomizeTabooTeams(sessionId: string, turnSeconds = 60): Promise<TabooPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getTabooSession(sessionId)
  if (state && state.phase !== 'setup') throw new Error('Teams can only be changed before the game starts.')
  if (players.length < 2) throw new Error('Add at least 2 players to split into teams.')

  const shuffled = shuffle(players.map(p => p.id))
  const mid = Math.ceil(shuffled.length / 2)
  const playerTeams: Record<string, TabooTeam> = {}
  shuffled.forEach((id, idx) => { playerTeams[String(id)] = idx < mid ? 'red' : 'blue' })

  const safeSeconds = [30, 60, 90].includes(turnSeconds) ? turnSeconds : 60
  const next = defaultSetupState(playerTeams, safeSeconds)
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(next) } })
  return next
}

export async function startTabooMatch(sessionId: string, turnSeconds = 60): Promise<TabooPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getTabooSession(sessionId)
  const playerTeams = state?.playerTeams ?? {}
  const red = players.map(p => p.id).filter(id => playerTeams[String(id)] === 'red')
  const blue = players.map(p => p.id).filter(id => playerTeams[String(id)] === 'blue')
  if (red.length < 1 || blue.length < 1) {
    throw new Error('Assign at least 1 player to each team before starting.')
  }

  const safeSeconds = [30, 60, 90].includes(turnSeconds) ? turnSeconds : (state?.turnSeconds ?? 60)
  const nextPublic: TabooPublic = {
    kind: 'taboo',
    phase: 'ready',
    turnKey: randomUUID(),
    playerTeams,
    teamOrder: { red, blue },
    teamCursors: { red: 0, blue: 0 },
    scores: { red: 0, blue: 0 },
    turnSeconds: safeSeconds,
    turn: 'red',
    clueGiverId: red[0],
    turnEndsAt: null,
    roundNumber: 1,
    turnStats: { correct: 0, taboo: 0, skipped: 0 },
    winner: null,
  }
  const nextSecret: TabooSecret = {
    kind: 'taboo',
    deck: shuffle(TABOO_CARDS.map(c => c.id)),
    deckIndex: 0,
    currentCardId: null,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function startTabooTurn(sessionId: string): Promise<{ state: TabooPublic; card: TabooCard }> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getTabooSession(sessionId)
  if (!state || !secret || state.phase !== 'ready') throw new Error('No turn is ready to start.')

  const allowed = actor.isHost || actor.playerId === state.clueGiverId
  if (!allowed) throw new Error('Only the active Clue Giver or host can start the turn.')

  const drawn = nextCardFromDeck(secret)
  const card = TABOO_CARDS_BY_ID.get(drawn.cardId)
  if (!card) throw new Error('Taboo deck is unavailable.')

  const nextPublic: TabooPublic = {
    ...state,
    phase: 'playing',
    turnKey: randomUUID(),
    turnEndsAt: Date.now() + state.turnSeconds * 1000,
    turnStats: { correct: 0, taboo: 0, skipped: 0 },
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(drawn.secret) },
  })
  return { state: nextPublic, card }
}

export async function getTabooCard(sessionId: string): Promise<{ card: TabooCard }> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getTabooSession(sessionId)
  if (!state || !secret || state.phase !== 'playing' || secret.currentCardId === null) {
    throw new Error('No Taboo card is active right now.')
  }

  const isLocalHost = actor.isHost && actor.room.mode === 'local'
  const myTeam = actor.playerId !== null ? state.playerTeams[String(actor.playerId)] : undefined
  const isClueGiver = actor.playerId !== null && actor.playerId === state.clueGiverId
  const isOpposingWatcher = myTeam !== undefined && myTeam !== state.turn

  if (!isLocalHost && !isClueGiver && !isOpposingWatcher) {
    throw new Error('Guessing teammates cannot peek at the Taboo card.')
  }

  const card = TABOO_CARDS_BY_ID.get(secret.currentCardId)
  if (!card) throw new Error('Taboo card is unavailable.')
  return { card }
}

export async function tabooCardAction(
  sessionId: string,
  action: 'correct' | 'taboo' | 'skip'
): Promise<{ state: TabooPublic; card: TabooCard }> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getTabooSession(sessionId)
  if (!state || !secret || state.phase !== 'playing') throw new Error('No turn is currently active.')

  const isLocalHost = actor.isHost && actor.room.mode === 'local'
  const myTeam = actor.playerId !== null ? state.playerTeams[String(actor.playerId)] : undefined
  const isClueGiver = actor.playerId !== null && actor.playerId === state.clueGiverId
  const isOpposingWatcher = myTeam !== undefined && myTeam !== state.turn

  if (!isLocalHost && !actor.isHost && !isClueGiver && !isOpposingWatcher) {
    throw new Error('Guessing teammates cannot score cards.')
  }

  const otherTeam: TabooTeam = state.turn === 'red' ? 'blue' : 'red'
  const scores = { ...state.scores }
  const turnStats = { ...state.turnStats }

  if (action === 'correct') {
    scores[state.turn] += 1
    turnStats.correct += 1
  } else if (action === 'taboo') {
    scores[otherTeam] += 1
    turnStats.taboo += 1
  } else {
    turnStats.skipped += 1
  }

  const drawn = nextCardFromDeck(secret)
  const card = TABOO_CARDS_BY_ID.get(drawn.cardId)
  if (!card) throw new Error('Taboo deck is unavailable.')

  const nextPublic: TabooPublic = {
    ...state,
    turnKey: randomUUID(),
    scores,
    turnStats,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(drawn.secret) },
  })
  return { state: nextPublic, card }
}

export async function endTabooTurn(sessionId: string): Promise<TabooPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state, secret } = await getTabooSession(sessionId)
  if (!state || !secret || state.phase !== 'playing') return state!

  const myTeam = actor.playerId !== null ? state.playerTeams[String(actor.playerId)] : undefined
  const allowed = actor.isHost || actor.playerId === state.clueGiverId || (myTeam !== undefined && myTeam !== state.turn)
  if (!allowed) throw new Error('Only the Clue Giver, opposing team, or host can end the turn.')

  const nextPublic: TabooPublic = { ...state, phase: 'summary', turnEndsAt: null, turnKey: randomUUID() }
  const nextSecret: TabooSecret = { ...secret, currentCardId: null }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function nextTabooTurn(sessionId: string): Promise<TabooPublic> {
  await requireRoomHost(sessionId)
  const { state } = await getTabooSession(sessionId)
  if (!state || state.phase !== 'summary') throw new Error('Finish the current turn first.')

  const prevTeam = state.turn
  const nextTeam: TabooTeam = prevTeam === 'red' ? 'blue' : 'red'
  const teamCursors = {
    ...state.teamCursors,
    [prevTeam]: (state.teamCursors[prevTeam] + 1) % Math.max(1, state.teamOrder[prevTeam].length),
  }
  const nextClueGiverId = state.teamOrder[nextTeam][teamCursors[nextTeam]] ?? null

  const nextPublic: TabooPublic = {
    ...state,
    phase: 'ready',
    turnKey: randomUUID(),
    turn: nextTeam,
    teamCursors,
    clueGiverId: nextClueGiverId,
    roundNumber: nextTeam === 'red' ? state.roundNumber + 1 : state.roundNumber,
    turnStats: { correct: 0, taboo: 0, skipped: 0 },
  }

  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } })
  return nextPublic
}

export async function finishTabooGame(sessionId: string): Promise<TabooPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getTabooSession(sessionId)
  if (!state || state.phase === 'setup') throw new Error('Start the game first.')

  const winner: TabooTeam | 'tie' =
    state.scores.red > state.scores.blue ? 'red'
    : state.scores.blue > state.scores.red ? 'blue'
    : 'tie'

  const nextPublic: TabooPublic = {
    ...state,
    phase: 'over',
    turnKey: randomUUID(),
    turnEndsAt: null,
    winner,
  }

  const scoreRows: Prisma.ScoreCreateManyInput[] = players
    .filter(p => state.playerTeams[String(p.id)])
    .map(p => {
      const team = state.playerTeams[String(p.id)]
      return {
        playerId: p.id,
        round: state.roundNumber,
        points: state.scores[team],
        notes: `${team === 'red' ? 'Red' : 'Blue'} Team`,
      }
    })

  await prisma.$transaction([
    ...(scoreRows.length > 0 ? [prisma.score.createMany({ data: scoreRows })] : []),
    prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } }),
  ])
  return nextPublic
}

export async function resetTabooGame(sessionId: string): Promise<TabooPublic> {
  await requireRoomHost(sessionId)
  const { state } = await getTabooSession(sessionId)
  const next = defaultSetupState(state?.playerTeams ?? {}, state?.turnSeconds ?? 60)
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(next), secretState: Prisma.JsonNull } })
  return next
}
