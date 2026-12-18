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

async function saveBuzzer(
  sessionId: string,
  state: BuzzerPublic,
  secret?: BuzzerSecret
): Promise<BuzzerPublic> {
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: secret
      ? { boardState: asInputJson(state), secretState: asInputJson(secret) }
      : { boardState: asInputJson(state) },
  })
  return state
}

function pushUndo(secret: BuzzerSecret, state: BuzzerPublic): BuzzerSecret {
  const next = [...(secret.undoStack ?? []), state].slice(-MAX_UNDO_DEPTH)
  return { kind: 'buzzer', undoStack: next }
}

export async function initBuzzerSetup(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getBuzzerSession(sessionId)
  if (state) return state
  const initial = makeInitialState(players.length)
  return saveBuzzer(sessionId, initial, { kind: 'buzzer', undoStack: [] })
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
  const { players, state } = await getBuzzerSession(sessionId)
  const base = state ?? makeInitialState(players.length)

  const teams = buildBuzzerTeams(options.teamCount, base.teams, options.teamNames)
  const validTeamIds = new Set(teams.map(t => t.id))
  const prunedAssignments: Record<string, string> = {}
  for (const [pid, tid] of Object.entries(base.playerTeams)) {
    if (validTeamIds.has(tid)) prunedAssignments[pid] = tid
  }

  const nextState: BuzzerPublic = {
    ...base,
    stateKey: randomUUID(),
    teams,
    playerTeams: prunedAssignments,
    settings: normalizeBuzzerSettings({ ...base.settings, ...(options.settings ?? {}) }),
  }
  return saveBuzzer(sessionId, nextState)
}

export async function autoAssignBuzzerPlayers(
  sessionId: string,
  onlyUnassigned = false
): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getBuzzerSession(sessionId)
  const base = state ?? makeInitialState(players.length)

  const playerIds = onlyUnassigned ? players.map(p => p.id) : shuffle(players.map(p => p.id))
  const playerTeams = autoAssignBuzzerTeams(playerIds, base.teams, base.playerTeams, onlyUnassigned)

  const nextState: BuzzerPublic = {
    ...base,
    stateKey: randomUUID(),
    playerTeams,
    lastBanner: onlyUnassigned
      ? 'Assigned remaining players evenly across teams!'
      : 'Shuffled all players evenly across teams!',
  }
  return saveBuzzer(sessionId, nextState)
}

export async function assignBuzzerPlayer(
  sessionId: string,
  playerId: number,
  teamId: string
): Promise<BuzzerPublic> {
  const actor = await requireRoomActor(sessionId)
  const { players, state } = await getBuzzerSession(sessionId)
  const base = state ?? makeInitialState(players.length)

  if (!players.some(p => p.id === playerId)) throw new Error('Player not found in this room.')
  if (!base.teams.some(t => t.id === teamId)) throw new Error('Team not found.')

  const isSelf = actor.playerId === playerId
  const isUnassigned = !base.playerTeams[String(playerId)]
  const playerCanPick =
    isSelf && base.settings.allowPlayerTeamPick && (base.phase === 'setup' || isUnassigned)

  if (!actor.isHost && !playerCanPick) {
    throw new Error('Only the host can reassign players once the game is running.')
  }

  const nextState: BuzzerPublic = {
    ...base,
    stateKey: randomUUID(),
    playerTeams: { ...base.playerTeams, [String(playerId)]: teamId },
  }
  return saveBuzzer(sessionId, nextState)
}

export async function startBuzzerPlay(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getBuzzerSession(sessionId)
  const base = state ?? makeInitialState(players.length)
  if (players.length < BUZZER_MIN_PLAYERS) {
    throw new Error(`Add at least ${BUZZER_MIN_PLAYERS} players before starting.`)
  }

  // Ensure every player has a team (auto-fill any remaining unassigned players)
  const playerTeams = autoAssignBuzzerTeams(
    players.map(p => p.id),
    base.teams,
    base.playerTeams,
    true
  )

  const nextState: BuzzerPublic = {
    ...base,
    phase: 'locked',
    stateKey: randomUUID(),
    playerTeams,
    queue: [],
    lockedOutTeamIds: [],
    openedAtMs: null,
    lastBanner: 'Teams locked in! Tap Open Buzzer when ready for the next question.',
  }
  return saveBuzzer(sessionId, nextState)
}

export async function openBuzzerSetupView(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getBuzzerSession(sessionId)
  const base = state ?? makeInitialState(players.length)
  return saveBuzzer(sessionId, {
    ...base,
    phase: 'setup',
    stateKey: randomUUID(),
    queue: [],
    lockedOutTeamIds: [],
    openedAtMs: null,
    lastBanner: 'Editing teams & settings…',
  })
}

export async function returnBuzzerToLobby(sessionId: string): Promise<{ ok: boolean }> {
  await requireRoomHost(sessionId)
  const { state } = await getBuzzerSession(sessionId)
  // Preserve teams & scores on boardState, moving phase to 'setup' so newly added players can join teams seamlessly
  const preserved: BuzzerPublic | null = state
    ? {
        ...state,
        phase: 'setup',
        stateKey: randomUUID(),
        queue: [],
        lockedOutTeamIds: [],
        openedAtMs: null,
        lastBanner: 'Returned to lobby — assign new players to teams and tap Launch Buzzer!',
      }
    : null

  await prisma.gameSession.updateMany({
    where: { id: sessionId, status: 'active' },
    data: {
      status: 'lobby',
      boardState: preserved ? asInputJson(preserved) : Prisma.JsonNull,
    },
  })
  return { ok: true }
}

export async function openBuzzer(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { state } = await getBuzzerSession(sessionId)
  if (!state || state.phase === 'setup' || state.phase === 'over') {
    throw new Error('Start the buzzer session first.')
  }

  const nextQuestion = state.phase === 'locked' ? state.questionNumber + 1 : state.questionNumber
  const nextState: BuzzerPublic = {
    ...state,
    phase: 'open',
    stateKey: randomUUID(),
    questionNumber: Math.max(1, nextQuestion),
    openedAtMs: Date.now(),
    queue: [],
    lockedOutTeamIds: [],
    lastBanner: `Question ${Math.max(1, nextQuestion)} — Buzzer is LIVE!`,
  }
  return saveBuzzer(sessionId, nextState)
}

export async function lockBuzzer(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { state } = await getBuzzerSession(sessionId)
  if (!state || state.phase === 'over') throw new Error('No active buzzer session.')

  const nextState: BuzzerPublic = {
    ...state,
    phase: 'locked',
    stateKey: randomUUID(),
    openedAtMs: null,
    queue: [],
    lockedOutTeamIds: [],
    lastBanner: 'Buzzer locked. Tap Open Buzzer for the next question.',
  }
  return saveBuzzer(sessionId, nextState)
}

export async function pressBuzzer(
  sessionId: string,
  clientReactionMs?: number | null
): Promise<BuzzerPublic> {
  const actor = await requireRoomActor(sessionId)
  if (actor.isHost) throw new Error('The host runs the Host Console and cannot buzz in.')
  if (actor.playerId === null) throw new Error('Join as a player to buzz in.')

  const { players, state } = await getBuzzerSession(sessionId)
  if (!state) throw new Error('Buzzer is not ready.')
  if (state.phase !== 'open' && !(state.phase === 'buzzed' && state.settings.queueMode === 'queue')) {
    return state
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
    return state
  }

  const leader = nextQueue[0]
  const leaderTeam = state.teams.find(t => t.id === leader.teamId)
  const nextState: BuzzerPublic = {
    ...state,
    phase: 'buzzed',
    stateKey: randomUUID(),
    queue: nextQueue,
    lastBanner: `🔔 ${leader.guestName} (${leaderTeam?.name ?? 'Team'}) buzzed first!`,
  }
  return saveBuzzer(sessionId, nextState)
}

export async function judgeBuzzer(
  sessionId: string,
  decision: 'correct' | 'wrong-next' | 'wrong-reopen'
): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { state, secret } = await getBuzzerSession(sessionId)
  if (!state || state.phase !== 'buzzed' || state.queue.length === 0) {
    throw new Error('No player is currently buzzed in.')
  }

  const nextSecret = pushUndo(secret, state)
  const [active, ...restQueue] = state.queue
  const team = state.teams.find(t => t.id === active.teamId)
  const teamName = team?.name ?? 'Team'

  if (decision === 'correct') {
    const pts = state.settings.pointsPerCorrect
    const teams = state.teams.map(t => (t.id === active.teamId ? { ...t, score: t.score + pts } : t))
    const playerScores = {
      ...state.playerScores,
      [String(active.playerId)]: (state.playerScores[String(active.playerId)] ?? 0) + pts,
    }
    const nextState: BuzzerPublic = {
      ...state,
      phase: 'locked',
      stateKey: randomUUID(),
      openedAtMs: null,
      teams,
      playerScores,
      queue: [],
      lockedOutTeamIds: [],
      lastBanner: `✅ Correct! +${pts} pts for ${active.guestName} (${teamName})!`,
      canUndo: true,
    }
    return saveBuzzer(sessionId, nextState, nextSecret)
  }

  // Wrong answer!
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
  const allTeamsLockedOut = lockedOutTeamIds.length >= state.teams.length
  const penaltyText = pen > 0 ? ` (-${pen} pts)` : ''

  if (decision === 'wrong-next' && remainingQueue.length > 0) {
    const nextUp = remainingQueue[0]
    const nextTeam = state.teams.find(t => t.id === nextUp.teamId)?.name ?? 'Team'
    const nextState: BuzzerPublic = {
      ...state,
      phase: 'buzzed',
      stateKey: randomUUID(),
      teams,
      playerScores,
      queue: remainingQueue,
      lockedOutTeamIds,
      lastBanner: `❌ ${active.guestName} (${teamName}) wrong${penaltyText}. Next up: 🔔 ${nextUp.guestName} (${nextTeam})!`,
      canUndo: true,
    }
    return saveBuzzer(sessionId, nextState, nextSecret)
  }

  if (allTeamsLockedOut) {
    const nextState: BuzzerPublic = {
      ...state,
      phase: 'locked',
      stateKey: randomUUID(),
      openedAtMs: null,
      teams,
      playerScores,
      queue: [],
      lockedOutTeamIds: [],
      lastBanner: `❌ ${active.guestName} (${teamName}) wrong${penaltyText}. All teams tried — buzzer locked.`,
      canUndo: true,
    }
    return saveBuzzer(sessionId, nextState, nextSecret)
  }

  // Reopen buzzer for remaining unlocked teams!
  const nextState: BuzzerPublic = {
    ...state,
    phase: 'open',
    stateKey: randomUUID(),
    openedAtMs: Date.now(),
    teams,
    playerScores,
    queue: [],
    lockedOutTeamIds,
    lastBanner: `❌ ${active.guestName} (${teamName}) wrong${penaltyText}. Buzzer re-opened for steal!`,
    canUndo: true,
  }
  return saveBuzzer(sessionId, nextState, nextSecret)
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
  const { state, secret } = await getBuzzerSession(sessionId)
  if (!state) throw new Error('No active buzzer session.')
  const team = state.teams.find(t => t.id === teamId)
  if (!team) throw new Error('Team not found.')

  const nextSecret = pushUndo(secret, state)
  const teams = state.teams.map(t => (t.id === teamId ? { ...t, score: t.score + delta } : t))
  const nextState: BuzzerPublic = {
    ...state,
    stateKey: randomUUID(),
    teams,
    lastBanner: `${delta > 0 ? '+' : ''}${delta} pts adjusted for ${team.name}.`,
    canUndo: true,
  }
  return saveBuzzer(sessionId, nextState, nextSecret)
}

export async function undoBuzzerAction(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { state, secret } = await getBuzzerSession(sessionId)
  if (!state || secret.undoStack.length === 0) throw new Error('Nothing to undo.')

  const nextStack = [...secret.undoStack]
  const restored = nextStack.pop()!
  const nextState: BuzzerPublic = {
    ...restored,
    stateKey: randomUUID(),
    canUndo: nextStack.length > 0,
    lastBanner: '↩️ Last scoring action undone.',
  }
  return saveBuzzer(sessionId, nextState, { kind: 'buzzer', undoStack: nextStack })
}

export async function finishBuzzerSession(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { players, state } = await getBuzzerSession(sessionId)
  if (!state) throw new Error('No active buzzer session.')

  const finalState: BuzzerPublic = {
    ...state,
    phase: 'over',
    stateKey: randomUUID(),
    openedAtMs: null,
    queue: [],
    lockedOutTeamIds: [],
    scoresRecorded: true,
    lastBanner: 'Quiz complete! Final team standings locked.',
  }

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
    await prisma.$transaction([
      prisma.gameSession.update({
        where: { id: sessionId },
        data: { boardState: asInputJson(finalState) },
      }),
      prisma.score.createMany({ data: scoreRows }),
    ])
    return finalState
  }

  return saveBuzzer(sessionId, finalState)
}

export async function resetBuzzerMatch(sessionId: string): Promise<BuzzerPublic> {
  await requireRoomHost(sessionId)
  const { state } = await getBuzzerSession(sessionId)
  if (!state) throw new Error('No buzzer session found.')

  const nextState: BuzzerPublic = {
    ...state,
    phase: 'locked',
    stateKey: randomUUID(),
    questionNumber: 0,
    openedAtMs: null,
    teams: state.teams.map(t => ({ ...t, score: 0 })),
    playerScores: {},
    queue: [],
    lockedOutTeamIds: [],
    lastBanner: 'Scores reset — same teams ready for a new quiz!',
    canUndo: false,
    scoresRecorded: false,
  }
  return saveBuzzer(sessionId, nextState, { kind: 'buzzer', undoStack: [] })
}
