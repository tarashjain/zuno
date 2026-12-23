'use server'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { shuffle } from '@/lib/shuffle'
import {
  autoAssignBuzzerTeams,
  buildBuzzerTeams,
  BUZZER_MAX_PLAYERS,
  BUZZER_MIN_PLAYERS,
  clampReactionMs,
  DEFAULT_BUZZER_SETTINGS,
  insertBuzzOrdered,
  normalizeBuzzerSettings,
  type BuzzerPublic,
  type BuzzerSettings,
} from '@/lib/buzzer'

type BuzzerSecret = {
  kind: 'buzzer'
  undoStack: BuzzerPublic[]
}

const asInputJson = (value: unknown) => value as Prisma.InputJsonValue
const MAX_UNDO_DEPTH = 5
const CAS_MAX_RETRIES = 6

async function getBuzzerSession(sessionId: string) {
  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    select: {
      status: true,
      mode: true,
      boardState: true,
      secretState: true,
      game: { select: { slug: true } },
      players: { orderBy: { joinedAt: 'asc' }, select: { id: true, guestName: true } },
    },
  })
  if (!session || session.game.slug !== 'buzzer') throw new Error('Invalid Buzzer room.')
  if (session.status !== 'active') throw new Error('The buzzer room is not active.')
  if (session.mode !== 'individual') throw new Error('Buzzer is only available in Share Code mode.')

  const rawBoard = session.boardState as BuzzerPublic | null
  const rawSecret = session.secretState as BuzzerSecret | null
  return {
    players: session.players,
    rawBoard: session.boardState,
    state: rawBoard?.kind === 'buzzer' ? rawBoard : null,
    secret: rawSecret?.kind === 'buzzer' ? rawSecret : { kind: 'buzzer' as const, undoStack: [] },
  }
}

function makeInitialState(playerCount: number): BuzzerPublic {
  if (playerCount < BUZZER_MIN_PLAYERS || playerCount > BUZZER_MAX_PLAYERS) {
    throw new Error(`Buzzer supports ${BUZZER_MIN_PLAYERS}–${BUZZER_MAX_PLAYERS} players.`)
  }
  return {
    kind: 'buzzer',
    revision: 1,
    stateKey: randomUUID(),
    phase: 'setup',
    questionNumber: 0,
    openedAtMs: null,
    teams: buildBuzzerTeams(2),
    playerTeams: {},
    playerScores: {},
    queue: [],
    lockedOutTeamIds: [],
    settings: DEFAULT_BUZZER_SETTINGS,
    lastBanner: 'Configure teams — Host can assign or players can pick their own team!',
    canUndo: false,
    scoresRecorded: false,
  }
}

function withNextVersion(prev: BuzzerPublic | null, next: BuzzerPublic): BuzzerPublic {
  return {
    ...next,
    revision: (prev?.revision ?? 0) + 1,
    stateKey: randomUUID(),
  }
}

function prunePlayerTeams(
  playerTeams: Record<string, string>,
  players: { id: number }[],
  validTeamIds: Set<string>
): Record<string, string> {
  const activeIds = new Set(players.map(p => String(p.id)))
  const pruned: Record<string, string> = {}
  for (const [pid, tid] of Object.entries(playerTeams)) {
    if (activeIds.has(pid) && validTeamIds.has(tid)) {
      pruned[pid] = tid
    }
  }
  return pruned
}

function boardStateEqualsClause(rawBoard: unknown) {
  return rawBoard === null || rawBoard === undefined
    ? { equals: Prisma.DbNull }
    : { equals: asInputJson(rawBoard) }
}

async function saveBuzzerCas(
  sessionId: string,
  prevRawBoard: unknown,
  state: BuzzerPublic,
  secret?: BuzzerSecret
): Promise<boolean> {
  const result = await prisma.gameSession.updateMany({
    where: {
      id: sessionId,
      status: 'active',
      boardState: boardStateEqualsClause(prevRawBoard),
    },
    data: secret
      ? { boardState: asInputJson(state), secretState: asInputJson(secret) }
      : { boardState: asInputJson(state) },
  })
  return result.count > 0
}

type BuzzerSessionSnapshot = Awaited<ReturnType<typeof getBuzzerSession>>

async function mutateBuzzer(
  sessionId: string,
  compute: (snap: BuzzerSessionSnapshot) => { state: BuzzerPublic; secret?: BuzzerSecret; unchanged?: boolean },
  maxRetries = CAS_MAX_RETRIES
): Promise<BuzzerPublic> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const snap = await getBuzzerSession(sessionId)
    const computed = compute(snap)
    if (computed.unchanged) return computed.state
    const saved = await saveBuzzerCas(sessionId, snap.rawBoard, computed.state, computed.secret)
    if (saved) return computed.state
  }
  throw new Error('Another update happened at the same time — please try again.')
}

function pushUndo(secret: BuzzerSecret, state: BuzzerPublic): BuzzerSecret {
  const next = [...(secret.undoStack ?? []), state].slice(-MAX_UNDO_DEPTH)
  return { kind: 'buzzer', undoStack: next }
}

export async function initBuzzerSetup(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ players, state }) => {
    if (state) return { state, unchanged: true }
    return {
      state: makeInitialState(players.length),
      secret: { kind: 'buzzer', undoStack: [] },
    }
  })
}

export async function configureBuzzerSetup(
  sessionId: string,
  options: {
    teamCount: number
    teamNames?: Record<string, string>
    settings?: Partial<BuzzerSettings>
  }
): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ players, state }) => {
    const base = state ?? makeInitialState(players.length)
    if (base.phase !== 'setup') {
      throw new Error('Open Edit Teams before changing team configuration.')
    }

    const teams = buildBuzzerTeams(options.teamCount, base.teams, options.teamNames)
    const validTeamIds = new Set(teams.map(t => t.id))
    const prunedAssignments = prunePlayerTeams(base.playerTeams, players, validTeamIds)

    const nextState = withNextVersion(base, {
      ...base,
      teams,
      playerTeams: prunedAssignments,
      queue: base.queue.filter(q => validTeamIds.has(q.teamId)),
      lockedOutTeamIds: base.lockedOutTeamIds.filter(tid => validTeamIds.has(tid)),
      settings: normalizeBuzzerSettings({ ...base.settings, ...(options.settings ?? {}) }),
      canUndo: false,
    })
    return { state: nextState, secret: { kind: 'buzzer', undoStack: [] } }
  })
}

export async function autoAssignBuzzerPlayers(
  sessionId: string,
  onlyUnassigned = false
): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ players, state }) => {
    const base = state ?? makeInitialState(players.length)
    if (base.phase !== 'setup') {
      throw new Error('Open Edit Teams before auto-assigning players.')
    }

    const playerIds = onlyUnassigned ? players.map(p => p.id) : shuffle(players.map(p => p.id))
    const playerTeams = autoAssignBuzzerTeams(playerIds, base.teams, base.playerTeams, onlyUnassigned)

    const nextState = withNextVersion(base, {
      ...base,
      playerTeams,
      lastBanner: onlyUnassigned
        ? 'Assigned remaining players evenly across teams!'
        : 'Shuffled all players evenly across teams!',
    })
    return { state: nextState }
  })
}

export async function assignBuzzerPlayer(
  sessionId: string,
  playerId: number,
  teamId: string
): Promise<BuzzerPublic> {
  const actor = await requireRoomActor(sessionId)
  return mutateBuzzer(sessionId, ({ players, state }) => {
    if (!state && !actor.isHost) {
      throw new Error('Waiting for the host to initialize teams.')
    }
    const base = state ?? makeInitialState(players.length)
    if (base.phase === 'over') {
      throw new Error('Cannot change teams after the quiz has ended.')
    }

    if (!players.some(p => p.id === playerId)) throw new Error('Player not found in this room.')
    if (!base.teams.some(t => t.id === teamId)) throw new Error('Team not found.')

    const isSelf = actor.playerId === playerId
    const isUnassigned = !base.playerTeams[String(playerId)]
    const playerCanPick =
      isSelf && base.settings.allowPlayerTeamPick && (base.phase === 'setup' || isUnassigned)

    if (!actor.isHost && !playerCanPick) {
      throw new Error('Only the host can reassign players once the game is running.')
    }

    const nextState = withNextVersion(base, {
      ...base,
      playerTeams: { ...base.playerTeams, [String(playerId)]: teamId },
    })
    return { state: nextState }
  })
}

export async function startBuzzerPlay(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ players, state }) => {
    const base = state ?? makeInitialState(players.length)
    if (players.length < BUZZER_MIN_PLAYERS) {
      throw new Error(`Add at least ${BUZZER_MIN_PLAYERS} players before starting.`)
    }

    const validTeamIds = new Set(base.teams.map(t => t.id))
    const pruned = prunePlayerTeams(base.playerTeams, players, validTeamIds)
    const playerTeams = autoAssignBuzzerTeams(
      players.map(p => p.id),
      base.teams,
      pruned,
      true
    )

    const nextState = withNextVersion(base, {
      ...base,
      phase: 'locked',
      playerTeams,
      queue: [],
      lockedOutTeamIds: [],
      openedAtMs: null,
      canUndo: false,
      lastBanner: 'Teams locked in! Tap Open Buzzer when ready for the next question.',
    })
    return { state: nextState, secret: { kind: 'buzzer', undoStack: [] } }
  })
}

export async function openBuzzerSetupView(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ players, state }) => {
    const base = state ?? makeInitialState(players.length)
    const validTeamIds = new Set(base.teams.map(t => t.id))
    const nextState = withNextVersion(base, {
      ...base,
      phase: 'setup',
      playerTeams: prunePlayerTeams(base.playerTeams, players, validTeamIds),
      queue: [],
      lockedOutTeamIds: [],
      openedAtMs: null,
      canUndo: false,
      scoresRecorded: false,
      lastBanner: 'Editing teams & settings…',
    })
    return { state: nextState, secret: { kind: 'buzzer', undoStack: [] } }
  })
}

export async function returnBuzzerToLobby(sessionId: string): Promise<{ ok: boolean }> {
  await requireRoomHost(sessionId)
  const { state, rawBoard } = await getBuzzerSession(sessionId)
  // Preserve teams & scores on boardState, moving phase to 'setup' so newly added players can join teams seamlessly
  const preserved: BuzzerPublic | null = state
    ? withNextVersion(state, {
        ...state,
        phase: 'setup',
        queue: [],
        lockedOutTeamIds: [],
        openedAtMs: null,
        canUndo: false,
        scoresRecorded: false,
        lastBanner: 'Returned to lobby — assign new players to teams and tap Launch Buzzer!',
      })
    : null

  await prisma.gameSession.updateMany({
    where: { id: sessionId, status: 'active', boardState: boardStateEqualsClause(rawBoard) },
    data: {
      status: 'lobby',
      boardState: preserved ? asInputJson(preserved) : Prisma.JsonNull,
      secretState: asInputJson({ kind: 'buzzer', undoStack: [] }),
    },
  })
  return { ok: true }
}

export async function openBuzzer(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ state }) => {
    if (!state || state.phase === 'setup' || state.phase === 'over') {
      throw new Error('Start the buzzer session first.')
    }

    const nextQuestion = state.phase === 'locked' ? state.questionNumber + 1 : state.questionNumber
    const qNum = Math.max(1, nextQuestion)
    const nextState = withNextVersion(state, {
      ...state,
      phase: 'open',
      questionNumber: qNum,
      openedAtMs: Date.now(),
      queue: [],
      lockedOutTeamIds: [],
      lastBanner: `Question ${qNum} — Buzzer is LIVE!`,
    })
    return { state: nextState }
  })
}

export async function lockBuzzer(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ state }) => {
    if (!state || state.phase === 'over') throw new Error('No active buzzer session.')

    const nextState = withNextVersion(state, {
      ...state,
      phase: 'locked',
      openedAtMs: null,
      queue: [],
      lockedOutTeamIds: [],
      lastBanner: 'Buzzer locked. Tap Open Buzzer for the next question.',
    })
    return { state: nextState }
  })
}

export async function pressBuzzer(
  sessionId: string,
  clientReactionMs?: number | null,
  expectedQuestionNumber?: number | null,
  expectedOpenedAtMs?: number | null
): Promise<BuzzerPublic> {
  const actor = await requireRoomActor(sessionId)
  if (actor.isHost) throw new Error('The host runs the Host Console and cannot buzz in.')
  if (actor.playerId === null) throw new Error('Join as a player to buzz in.')

  return mutateBuzzer(sessionId, ({ players, state }) => {
    if (!state) throw new Error('Buzzer is not ready.')
    if (state.phase !== 'open' && !(state.phase === 'buzzed' && state.settings.queueMode === 'queue')) {
      return { state, unchanged: true }
    }
    if (
      typeof expectedQuestionNumber === 'number' &&
      state.questionNumber !== expectedQuestionNumber
    ) {
      return { state, unchanged: true }
    }
    if (
      typeof expectedOpenedAtMs === 'number' &&
      state.openedAtMs !== null &&
      state.openedAtMs !== expectedOpenedAtMs
    ) {
      return { state, unchanged: true }
    }

    const player = players.find(p => p.id === actor.playerId)
    if (!player) throw new Error('Player not found.')
    const teamId = state.playerTeams[String(player.id)]
    if (!teamId) throw new Error('Pick a team before buzzing in.')
    if (state.lockedOutTeamIds.includes(teamId)) {
      throw new Error('Your team is locked out for this question.')
    }

    const serverNow = Date.now()
    const openedAt = state.openedAtMs ?? serverNow
    const reactionMs = clampReactionMs(clientReactionMs, openedAt, serverNow)

    const nextQueue = insertBuzzOrdered(
      state.queue,
      {
        playerId: player.id,
        guestName: player.guestName,
        teamId,
        reactionMs,
        serverReceivedMs: serverNow,
      },
      state.settings.queueMode
    )

    if (nextQueue === state.queue) {
      return { state, unchanged: true }
    }

    const leader = nextQueue[0]
    const leaderTeam = state.teams.find(t => t.id === leader.teamId)
    const nextState = withNextVersion(state, {
      ...state,
      phase: 'buzzed',
      queue: nextQueue,
      lastBanner: `🔔 ${leader.guestName} (${leaderTeam?.name ?? 'Team'}) buzzed first!`,
    })
    return { state: nextState }
  })
}

export async function judgeBuzzer(
  sessionId: string,
  decision: 'correct' | 'wrong-next' | 'wrong-reopen',
  expectedActivePlayerId?: number | null
): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ players, state, secret }) => {
    if (!state || state.phase !== 'buzzed' || state.queue.length === 0) {
      throw new Error('No player is currently buzzed in.')
    }

    const [active, ...restQueue] = state.queue
    if (typeof expectedActivePlayerId === 'number' && active.playerId !== expectedActivePlayerId) {
      throw new Error('Buzz queue updated with a faster buzz — review #1 before judging.')
    }

    const nextSecret = pushUndo(secret, state)
    const team = state.teams.find(t => t.id === active.teamId)
    const teamName = team?.name ?? 'Team'

    if (decision === 'correct') {
      const pts = state.settings.pointsPerCorrect
      const teams = state.teams.map(t => (t.id === active.teamId ? { ...t, score: t.score + pts } : t))
      const playerScores = {
        ...state.playerScores,
        [String(active.playerId)]: (state.playerScores[String(active.playerId)] ?? 0) + pts,
      }
      const nextState = withNextVersion(state, {
        ...state,
        phase: 'locked',
        openedAtMs: null,
        teams,
        playerScores,
        queue: [],
        lockedOutTeamIds: [],
        lastBanner: `✅ Correct! +${pts} pts for ${active.guestName} (${teamName})!`,
        canUndo: true,
      })
      return { state: nextState, secret: nextSecret }
    }

    // Wrong answer
    const pen = state.settings.wrongPenalty
    const teams =
      pen > 0
        ? state.teams.map(t => (t.id === active.teamId ? { ...t, score: t.score - pen } : t))
        : state.teams
    const playerScores =
      pen > 0
        ? {
            ...state.playerScores,
            [String(active.playerId)]: (state.playerScores[String(active.playerId)] ?? 0) - pen,
          }
        : state.playerScores

    const lockedOutTeamIds = state.settings.teamLockoutOnWrong
      ? Array.from(new Set([...state.lockedOutTeamIds, active.teamId]))
      : state.lockedOutTeamIds

    const remainingQueue = restQueue.filter(q => !lockedOutTeamIds.includes(q.teamId))

    // Count only populated teams so empty teams don't keep a dead question open
    const populatedTeamIds = new Set(
      players
        .map(p => state.playerTeams[String(p.id)])
        .filter((tid): tid is string => Boolean(tid && state.teams.some(t => t.id === tid)))
    )
    const eligibleTeams = populatedTeamIds.size > 0 ? Array.from(populatedTeamIds) : state.teams.map(t => t.id)
    const allTeamsLockedOut = eligibleTeams.every(tid => lockedOutTeamIds.includes(tid))
    const penaltyText = pen > 0 ? ` (-${pen} pts)` : ''

    if (decision === 'wrong-next' && remainingQueue.length > 0) {
      const nextUp = remainingQueue[0]
      const nextTeam = state.teams.find(t => t.id === nextUp.teamId)?.name ?? 'Team'
      const nextState = withNextVersion(state, {
        ...state,
        phase: 'buzzed',
        teams,
        playerScores,
        queue: remainingQueue,
        lockedOutTeamIds,
        lastBanner: `❌ ${active.guestName} (${teamName}) wrong${penaltyText}. Next up: 🔔 ${nextUp.guestName} (${nextTeam})!`,
        canUndo: true,
      })
      return { state: nextState, secret: nextSecret }
    }

    if (allTeamsLockedOut) {
      const nextState = withNextVersion(state, {
        ...state,
        phase: 'locked',
        openedAtMs: null,
        teams,
        playerScores,
        queue: [],
        lockedOutTeamIds: [],
        lastBanner: `❌ ${active.guestName} (${teamName}) wrong${penaltyText}. All teams tried — buzzer locked.`,
        canUndo: true,
      })
      return { state: nextState, secret: nextSecret }
    }

    // Reopen buzzer for remaining unlocked teams
    const nextState = withNextVersion(state, {
      ...state,
      phase: 'open',
      openedAtMs: Date.now(),
      teams,
      playerScores,
      queue: [],
      lockedOutTeamIds,
      lastBanner: `❌ ${active.guestName} (${teamName}) wrong${penaltyText}. Buzzer re-opened for steal!`,
      canUndo: true,
    })
    return { state: nextState, secret: nextSecret }
  })
}

export async function adjustBuzzerTeamScore(
  sessionId: string,
  teamId: string,
  delta: number
): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000) {
    throw new Error('Adjustment must be a whole number between -1000 and 1000.')
  }
  return mutateBuzzer(sessionId, ({ state, secret }) => {
    if (!state || state.phase === 'over') throw new Error('No active buzzer session.')
    const team = state.teams.find(t => t.id === teamId)
    if (!team) throw new Error('Team not found.')

    const nextSecret = pushUndo(secret, state)
    const teams = state.teams.map(t => (t.id === teamId ? { ...t, score: t.score + delta } : t))
    const nextState = withNextVersion(state, {
      ...state,
      teams,
      lastBanner: `${delta > 0 ? '+' : ''}${delta} pts adjusted for ${team.name}.`,
      canUndo: true,
    })
    return { state: nextState, secret: nextSecret }
  })
}

export async function undoBuzzerAction(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ state, secret }) => {
    if (!state || secret.undoStack.length === 0) throw new Error('Nothing to undo.')

    const nextStack = [...secret.undoStack]
    const restored = nextStack.pop()!
    const nextState = withNextVersion(state, {
      ...restored,
      canUndo: nextStack.length > 0,
      lastBanner: '↩️ Last scoring action undone.',
    })
    return { state: nextState, secret: { kind: 'buzzer', undoStack: nextStack } }
  })
}

export async function finishBuzzerSession(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)

  for (let attempt = 0; attempt < CAS_MAX_RETRIES; attempt++) {
    const { players, state, rawBoard } = await getBuzzerSession(sessionId)
    if (!state) throw new Error('No active buzzer session.')

    const finalState = withNextVersion(state, {
      ...state,
      phase: 'over',
      openedAtMs: null,
      queue: [],
      lockedOutTeamIds: [],
      canUndo: false,
      scoresRecorded: true,
      lastBanner: 'Quiz complete! Final team standings locked.',
    })

    if (!state.scoresRecorded) {
      const scoreRows = players.map(p => {
        const tid = state.playerTeams[String(p.id)]
        const team = state.teams.find(t => t.id === tid)
        return {
          playerId: p.id,
          points: team?.score ?? state.playerScores[String(p.id)] ?? 0,
          round: Math.max(1, state.questionNumber),
          notes: team ? `buzzer:${team.name}` : 'buzzer',
        }
      })

      const saved = await prisma.$transaction(async tx => {
        const updated = await tx.gameSession.updateMany({
          where: {
            id: sessionId,
            status: 'active',
            boardState: boardStateEqualsClause(rawBoard),
          },
          data: {
            boardState: asInputJson(finalState),
            secretState: asInputJson({ kind: 'buzzer', undoStack: [] }),
          },
        })
        if (updated.count === 0) return false
        if (players.length > 0) {
          await tx.score.deleteMany({
            where: {
              playerId: { in: players.map(p => p.id) },
              notes: { startsWith: 'buzzer' },
            },
          })
        }
        if (scoreRows.length > 0) {
          await tx.score.createMany({ data: scoreRows })
        }
        return true
      })

      if (saved) return finalState
      continue
    }

    const saved = await saveBuzzerCas(sessionId, rawBoard, finalState, { kind: 'buzzer', undoStack: [] })
    if (saved) return finalState
  }

  throw new Error('Could not finish buzzer session due to a concurrent update — please try again.')
}

export async function resetBuzzerMatch(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  return mutateBuzzer(sessionId, ({ state }) => {
    if (!state) throw new Error('No buzzer session found.')

    const nextState = withNextVersion(state, {
      ...state,
      phase: 'locked',
      questionNumber: 0,
      openedAtMs: null,
      teams: state.teams.map(t => ({ ...t, score: 0 })),
      playerScores: {},
      queue: [],
      lockedOutTeamIds: [],
      lastBanner: 'Scores reset — same teams ready for a new quiz!',
      canUndo: false,
      scoresRecorded: false,
    })
    return { state: nextState, secret: { kind: 'buzzer', undoStack: [] } }
  })
}
