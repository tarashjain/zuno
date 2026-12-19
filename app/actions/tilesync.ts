'use server'
import { randomInt, randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import {
  buildAssignments,
  COUNTDOWN_MS,
  DUEL_TOTAL_ROUNDS,
  ECHO_MAX_LIVES,
  evaluateDuelRound,
  generateDuelDelayMs,
  generateEchoSequence,
  generateHoldPads,
  generateRushSchedule,
  HOLD_MAX_LIVES,
  HOLD_TOTAL_STAGES,
  RUSH_DURATION_MS,
  type TileSyncMode,
  type TileSyncPublic,
} from '@/lib/tilesync'

const asInputJson = (value: unknown) => value as Prisma.InputJsonValue
const VALID_MODES = new Set<TileSyncMode>(['rush', 'echo', 'hold', 'duel'])
const RUSH_CAS_MAX_RETRIES = 8

function makeSeed(): number {
  return randomInt(1, 2_147_483_646)
}

async function getTileSyncSession(sessionId: string) {
  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      status: true,
      mode: true,
      boardState: true,
      game: { select: { slug: true } },
      players: { orderBy: { joinedAt: 'asc' }, select: { id: true, guestName: true } },
    },
  })
  if (!session || session.game.slug !== 'tilesync') throw new Error('Invalid TileSync room.')
  if (session.status !== 'active') throw new Error('The game is not active.')
  if (session.mode !== 'individual') throw new Error('TileSync is only available in Share Code mode.')
  const raw = session.boardState as TileSyncPublic | null
  return {
    players: session.players,
    rawBoard: session.boardState,
    state: raw?.kind === 'tilesync' ? raw : null,
  }
}

async function persistBoard(sessionId: string, state: TileSyncPublic, recordFinalScores = false): Promise<TileSyncPublic> {
  const versioned: TileSyncPublic = { ...state, revision: (state.revision ?? 0) + 1 }
  if (recordFinalScores && !versioned.scoresRecorded) {
    const finalState: TileSyncPublic = { ...versioned, scoresRecorded: true }
    const scoreRows = finalState.assignments.map(a => ({
      playerId: a.playerId,
      points: finalState.scores[String(a.playerId)] ?? 0,
      round: finalState.round,
      notes: `tilesync:${finalState.mode}`,
    }))
    await prisma.$transaction([
      prisma.gameSession.update({
        where: { id: sessionId },
        data: { boardState: asInputJson(finalState) },
      }),
      prisma.score.createMany({ data: scoreRows }),
    ])
    return finalState
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(versioned) },
  })
  return versioned
}

function buildRoundPayload(
  mode: TileSyncMode,
  playerIds: number[],
  round: number,
  nowMs: number,
  seed: number
): Partial<TileSyncPublic> {
  const startAtMs = nowMs + COUNTDOWN_MS
  if (mode === 'rush') {
    return {
      startAtMs,
      rushDurationMs: RUSH_DURATION_MS,
      rushTargets: generateRushSchedule(playerIds, seed),
      rushClaimed: {},
      rushStreaks: {},
      lastBanner: '60 seconds! Tap YOUR color & icon (+1 pt) — dodge 💀 bombs (-1 pt)!',
    }
  }
  if (mode === 'echo') {
    const { steps, inputStartOffsetMs } = generateEchoSequence(playerIds, round, seed)
    return {
      startAtMs,
      echoSteps: steps,
      echoInputStartMs: startAtMs + inputStartOffsetMs,
      echoProgress: 0,
      lastBanner: `Round ${round}: Watch the ${steps.length}-hop sequence across the table!`,
    }
  }
  if (mode === 'hold') {
    const pads = generateHoldPads(playerIds, round, seed)
    return {
      startAtMs,
      holdStage: round,
      holdPads: pads,
      lastBanner:
        round === 1
          ? 'Stage 1: Press and hold your color until every ring closes!'
          : round >= 4
            ? `Stage ${round}: Multi-screen holds! Coordinate hands across phones!`
            : `Stage ${round}: Reach across the table and hold your color!`,
    }
  }
  const delayMs = generateDuelDelayMs(seed)
  return {
    startAtMs,
    duelGoAtMs: startAtMs + delayMs,
    duelSubmissions: {},
    duelLastWinnerId: null,
    lastBanner: `Duel Round ${round} of ${DUEL_TOTAL_ROUNDS}: Wait for your color to flash…`,
  }
}

export async function startTileSyncMatch(sessionId: string, mode: TileSyncMode): Promise<TileSyncPublic> {
  await requireRoomHost(sessionId)
  if (!VALID_MODES.has(mode)) throw new Error('Invalid TileSync mode.')

  const { players } = await getTileSyncSession(sessionId)
  const assignments = buildAssignments(players)
  const playerIds = assignments.map(a => a.playerId)
  const scores = Object.fromEntries(playerIds.map(id => [String(id), 0]))
  const nowMs = Date.now()
  const roundPayload = buildRoundPayload(mode, playerIds, 1, nowMs, makeSeed())

  const nextState: TileSyncPublic = {
    kind: 'tilesync',
    stateKey: randomUUID(),
    revision: 0,
    mode,
    phase: 'playing',
    round: 1,
    startAtMs: roundPayload.startAtMs ?? nowMs + COUNTDOWN_MS,
    assignments,
    scores,
    echoLives: mode === 'echo' ? ECHO_MAX_LIVES : undefined,
    echoBestLength: mode === 'echo' ? 0 : undefined,
    holdLives: mode === 'hold' ? HOLD_MAX_LIVES : undefined,
    scoresRecorded: false,
    ...roundPayload,
  }

  return persistBoard(sessionId, nextState)
}

export async function resetTileSyncLobby(sessionId: string): Promise<TileSyncPublic | null> {
  await requireRoomHost(sessionId)
  await getTileSyncSession(sessionId)
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: Prisma.JsonNull },
  })
  return null
}

export async function claimRushTarget(sessionId: string, targetId: number): Promise<TileSyncPublic> {
  const actor = await requireRoomActor(sessionId)

  for (let attempt = 0; attempt < RUSH_CAS_MAX_RETRIES; attempt++) {
    const { state, rawBoard } = await getTileSyncSession(sessionId)
    if (!state || state.mode !== 'rush' || state.phase !== 'playing') {
      throw new Error('Rush Mode is not currently running.')
    }
    const target = (state.rushTargets ?? []).find(t => t.id === targetId)
    if (!target) throw new Error('Target not found.')
    if (actor.playerId !== null && actor.playerId !== target.phonePlayerId && !actor.isHost) {
      throw new Error('Tap targets directly on the phone displaying them.')
    }

    const claimed = { ...(state.rushClaimed ?? {}) }
    if (claimed[String(targetId)]) {
      return state
    }

    const scores = { ...state.scores }
    let delta: number
    if (target.isHazard) {
      // Bomb deducts 1 point from the phone owner (clamped at 0)
      const victimKey = String(target.phonePlayerId)
      delta = -1
      scores[victimKey] = Math.max(0, (scores[victimKey] ?? 0) + delta)
    } else {
      // Flat +1 point to the owner of the tapped color
      const ownerKey = String(target.ownerPlayerId)
      delta = 1
      scores[ownerKey] = (scores[ownerKey] ?? 0) + delta
    }

    claimed[String(targetId)] = {
      ownerPlayerId: target.ownerPlayerId,
      isHazard: !!target.isHazard,
      delta,
    }

    const nextState: TileSyncPublic = {
      ...state,
      stateKey: randomUUID(),
      revision: (state.revision ?? 0) + 1,
      scores,
      rushClaimed: claimed,
    }

    // Atomic Compare-And-Swap so simultaneous taps across phones never overwrite each other
    const updated = await prisma.gameSession.updateMany({
      where: {
        id: sessionId,
        status: 'active',
        boardState: { equals: rawBoard as Prisma.InputJsonValue },
      },
      data: { boardState: asInputJson(nextState) },
    })

    if (updated.count > 0) {
      return nextState
    }
  }

  // Fallback after max CAS retries: return freshest persisted state
  const { state: latest } = await getTileSyncSession(sessionId)
  if (!latest) throw new Error('Rush Mode is not currently running.')
  return latest
}

export async function finishRushMatch(sessionId: string): Promise<TileSyncPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state } = await getTileSyncSession(sessionId)
  if (!state || state.mode !== 'rush') throw new Error('No Rush match is active.')
  if (state.phase === 'over') return state

  const endsAt = state.startAtMs + (state.rushDurationMs ?? RUSH_DURATION_MS)
  if (!actor.isHost && Date.now() + 1500 < endsAt) {
    throw new Error('Rush Mode timer has not finished yet.')
  }

  const nextState: TileSyncPublic = {
    ...state,
    phase: 'over',
    stateKey: randomUUID(),
    lastBanner: 'Time’s up! Check the final Rush leaderboard!',
  }
  return persistBoard(sessionId, nextState, true)
}

export async function submitEchoTap(sessionId: string, phonePlayerId: number): Promise<TileSyncPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state } = await getTileSyncSession(sessionId)
  if (!state || state.mode !== 'echo' || state.phase !== 'playing') {
    throw new Error('Echo Mode is not currently running.')
  }
  if (actor.playerId !== null && actor.playerId !== phonePlayerId && !actor.isHost) {
    throw new Error('Tap each phone directly in sequence.')
  }

  const steps = state.echoSteps ?? []
  const progress = state.echoProgress ?? 0
  const expected = steps[progress]
  if (!expected) return state

  const scores = { ...state.scores }
  if (expected.phonePlayerId === phonePlayerId) {
    const nextProgress = progress + 1
    for (const a of state.assignments) {
      scores[String(a.playerId)] = (scores[String(a.playerId)] ?? 0) + 10
    }
    if (nextProgress >= steps.length) {
      const nextState: TileSyncPublic = {
        ...state,
        phase: 'round-result',
        stateKey: randomUUID(),
        scores,
        echoProgress: nextProgress,
        echoBestLength: Math.max(state.echoBestLength ?? 0, steps.length),
        lastBanner: `Perfect! You echoed all ${steps.length} hops across the table!`,
      }
      return persistBoard(sessionId, nextState)
    }
    const nextState: TileSyncPublic = {
      ...state,
      stateKey: randomUUID(),
      scores,
      echoProgress: nextProgress,
      lastBanner: `Step ${nextProgress} / ${steps.length} — keep going!`,
    }
    return persistBoard(sessionId, nextState)
  }

  // Wrong phone tapped!
  const remainingLives = Math.max(0, (state.echoLives ?? ECHO_MAX_LIVES) - 1)
  if (remainingLives === 0) {
    const nextState: TileSyncPublic = {
      ...state,
      phase: 'over',
      stateKey: randomUUID(),
      echoLives: 0,
      coopWon: false,
      lastBanner: `Out of lives! Best sequence echoed: ${state.echoBestLength ?? 0} hops.`,
    }
    return persistBoard(sessionId, nextState, true)
  }

  const replayStartMs = Date.now() + 2000
  const lastStep = steps[steps.length - 1]
  const replayInputOffset = lastStep ? lastStep.litOffsetMs + lastStep.durationMs + 450 : 2000
  const nextState: TileSyncPublic = {
    ...state,
    stateKey: randomUUID(),
    startAtMs: replayStartMs,
    echoInputStartMs: replayStartMs + replayInputOffset,
    echoProgress: 0,
    echoLives: remainingLives,
    lastBanner: `Wrong tile! ${remainingLives} ${remainingLives === 1 ? 'life' : 'lives'} left — watch the sequence again!`,
  }
  return persistBoard(sessionId, nextState)
}

export async function updateHoldPad(
  sessionId: string,
  padId: string,
  action: 'holding' | 'completed' | 'released-early'
): Promise<TileSyncPublic> {
  const actor = await requireRoomActor(sessionId)
  const { state } = await getTileSyncSession(sessionId)
  if (!state || state.mode !== 'hold' || state.phase !== 'playing') {
    throw new Error('Hold Mode is not currently running.')
  }

  const pads = [...(state.holdPads ?? [])]
  const idx = pads.findIndex(p => p.id === padId)
  if (idx === -1) throw new Error('Hold pad not found.')
  const target = pads[idx]
  if (actor.playerId !== null && actor.playerId !== target.phonePlayerId && !actor.isHost) {
    throw new Error('Hold pads must be pressed on the phone displaying them.')
  }
  if (target.status === 'completed') return state

  if (action === 'holding') {
    if (target.status === 'holding') return state
    pads[idx] = { ...target, status: 'holding' }
    return persistBoard(sessionId, { ...state, stateKey: randomUUID(), holdPads: pads })
  }

  if (action === 'released-early') {
    pads[idx] = { ...target, status: 'pending' }
    const remainingLives = Math.max(0, (state.holdLives ?? HOLD_MAX_LIVES) - 1)
    if (remainingLives === 0) {
      const nextState: TileSyncPublic = {
        ...state,
        phase: 'over',
        stateKey: randomUUID(),
        holdPads: pads,
        holdLives: 0,
        coopWon: false,
        lastBanner: `Released too early! Team reached Stage ${state.holdStage ?? state.round}.`,
      }
      return persistBoard(sessionId, nextState, true)
    }
    return persistBoard(sessionId, {
      ...state,
      stateKey: randomUUID(),
      holdPads: pads,
      holdLives: remainingLives,
      lastBanner: `Lifted early! ${remainingLives} ${remainingLives === 1 ? 'heart' : 'hearts'} left — hold until the ring closes!`,
    })
  }

  // Completed!
  pads[idx] = { ...target, status: 'completed' }
  const allDone = pads.every(p => p.status === 'completed')
  if (!allDone) {
    const doneCount = pads.filter(p => p.status === 'completed').length
    return persistBoard(sessionId, {
      ...state,
      stateKey: randomUUID(),
      holdPads: pads,
      lastBanner: `${doneCount} / ${pads.length} rings locked! Keep holding!`,
    })
  }

  const scores = { ...state.scores }
  const stage = state.holdStage ?? state.round
  for (const a of state.assignments) {
    scores[String(a.playerId)] = (scores[String(a.playerId)] ?? 0) + 50
  }

  if (stage >= HOLD_TOTAL_STAGES) {
    const nextState: TileSyncPublic = {
      ...state,
      phase: 'over',
      stateKey: randomUUID(),
      scores,
      holdPads: pads,
      coopWon: true,
      lastBanner: `All ${HOLD_TOTAL_STAGES} stages cleared! Unstoppable teamwork!`,
    }
    return persistBoard(sessionId, nextState, true)
  }

  return persistBoard(sessionId, {
    ...state,
    phase: 'round-result',
    stateKey: randomUUID(),
    scores,
    holdPads: pads,
    lastBanner: `Stage ${stage} cleared! Get ready for Stage ${stage + 1}!`,
  })
}

export async function submitDuelTap(
  sessionId: string,
  reactionMs: number | null
): Promise<TileSyncPublic> {
  const actor = await requireRoomActor(sessionId)
  if (actor.playerId === null) throw new Error('Join as a player to compete in Duel Mode.')

  const { state } = await getTileSyncSession(sessionId)
  if (!state || state.mode !== 'duel' || state.phase !== 'playing') {
    throw new Error('Duel Mode is not currently running.')
  }
  if (reactionMs !== null && (!Number.isFinite(reactionMs) || reactionMs < 1 || reactionMs > 30_000)) {
    throw new Error('Invalid reaction time.')
  }

  const submissions = { ...(state.duelSubmissions ?? {}) }
  const key = String(actor.playerId)
  if (submissions[key]) return state

  submissions[key] = {
    playerId: actor.playerId,
    reactionMs: reactionMs === null ? null : Math.round(reactionMs),
  }

  const allSubmitted = state.assignments.every(a => Boolean(submissions[String(a.playerId)]))
  if (!allSubmitted) {
    return persistBoard(sessionId, {
      ...state,
      stateKey: randomUUID(),
      duelSubmissions: submissions,
    })
  }

  return finalizeDuelRoundState(sessionId, { ...state, duelSubmissions: submissions })
}

export async function resolveDuelRound(sessionId: string): Promise<TileSyncPublic> {
  await requireRoomHost(sessionId)
  const { state } = await getTileSyncSession(sessionId)
  if (!state || state.mode !== 'duel' || state.phase !== 'playing') {
    throw new Error('Duel round is not currently active.')
  }
  return finalizeDuelRoundState(sessionId, state)
}

async function finalizeDuelRoundState(sessionId: string, state: TileSyncPublic): Promise<TileSyncPublic> {
  const submissions = state.duelSubmissions ?? {}
  const evaluated = evaluateDuelRound(submissions)
  const scores = { ...state.scores }

  let banner = 'No valid reactions this round!'
  if (evaluated.winnerId !== null && evaluated.fastestMs !== null) {
    const key = String(evaluated.winnerId)
    scores[key] = (scores[key] ?? 0) + 1
    const winnerName =
      state.assignments.find(a => a.playerId === evaluated.winnerId)?.guestName ?? 'Player'
    banner = `${winnerName} wins Round ${state.round} in ${evaluated.fastestMs} ms! ⚡`
  }

  const isFinal = state.round >= DUEL_TOTAL_ROUNDS
  const nextState: TileSyncPublic = {
    ...state,
    phase: isFinal ? 'over' : 'round-result',
    stateKey: randomUUID(),
    scores,
    duelLastWinnerId: evaluated.winnerId,
    lastBanner: banner,
  }
  return persistBoard(sessionId, nextState, isFinal)
}

export async function advanceTileSyncRound(sessionId: string): Promise<TileSyncPublic> {
  await requireRoomHost(sessionId)
  const { state } = await getTileSyncSession(sessionId)
  if (!state || state.phase !== 'round-result') {
    throw new Error('No completed round waiting to advance.')
  }

  const nextRound = state.round + 1
  const playerIds = state.assignments.map(a => a.playerId)
  const roundPayload = buildRoundPayload(state.mode, playerIds, nextRound, Date.now(), makeSeed())

  const nextState: TileSyncPublic = {
    ...state,
    phase: 'playing',
    round: nextRound,
    stateKey: randomUUID(),
    ...roundPayload,
  }
  return persistBoard(sessionId, nextState)
}
