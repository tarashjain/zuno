'use server'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor } from '@/lib/room-auth'
import { shuffle } from '@/lib/shuffle'
import {
  buildMafiaRoles,
  checkMafiaWinner,
  DEFAULT_MAFIA_SETTINGS,
  normalizeMafiaSettings,
  recommendedMafiaComposition,
  ROLE_META,
  tallyMafiaVotes,
  type MafiaComposition,
  type MafiaRole,
  type MafiaSettings,
} from '@/lib/mafia'
import {
  formatMafiaNarration,
  getMafiaStory,
  MAFIA_STORIES,
  pickStoryLine,
} from '@/lib/mafia-stories'

export type MafiaPhase = 'roles' | 'night' | 'day' | 'over'
export type MafiaNightStep = 'mafia' | 'doctor' | 'detective' | 'ready'

export type MafiaStoryBeat = {
  round: number
  label: string
  text: string
}

export type MafiaVoteTally = {
  round: number
  counts: Record<string, number>
  skipCount: number
  tied: boolean
  eliminatedId: number | null
}

export type MafiaEventEntry = {
  round: number
  phase: string
  summary: string
}

export type MafiaPublic = {
  kind: 'mafia'
  phase: MafiaPhase
  round: number
  stateKey: string
  storyId?: string
  storyTitle?: string
  storyEmoji?: string
  usedStoryIds?: string[]
  narration?: string | null
  briefNarrationText?: string | null
  storyLog?: MafiaStoryBeat[]
  killCount?: number
  saveCount?: number
  composition?: MafiaComposition
  settings?: MafiaSettings
  actingHostPlayerId?: number | null
  viewedRoleIds?: number[]
  aliveIds: number[]
  eliminatedIds: number[]
  revealedRoles: Record<string, MafiaRole>
  nightStep?: MafiaNightStep
  nightStepDeadlineMs?: number | null
  nightSubmitted: { mafia: boolean; doctor: boolean; detective: boolean }
  dayEndsAtMs?: number | null
  votedPlayerIds?: number[]
  revoteCandidates?: number[] | null
  lastVoteTally?: MafiaVoteTally | null
  votes: Record<string, number | null> // kept empty during Mode A secret ballot; populated on tally if needed
  lastAnnouncement: string | null
  canUndo?: boolean
  eventLog?: MafiaEventEntry[]
  winner: 'town' | 'mafia' | null
}

type UndoSnapshot = {
  publicState: MafiaPublic
  secretState: Omit<MafiaSecret, 'undoStack'>
}

type MafiaSecret = {
  kind: 'mafia'
  roles: Record<string, MafiaRole>
  mafiaPicks: Record<string, number>
  nightTarget: number | null
  doctorSave: number | null
  lastDoctorSaveId: number | null
  detectiveTarget: number | null
  detectiveLog: { round: number; targetId: number; isMafia: boolean }[]
  secretVotes: Record<string, number | null>
  gmLog: MafiaEventEntry[]
  undoStack: UndoSnapshot[]
}

const asInputJson = (value: unknown) => value as Prisma.InputJsonValue
const NIGHT_STEP_DURATION_MS = 35_000
const MAX_UNDO_DEPTH = 5

async function getMafiaSession(sessionId: string) {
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
  if (!session || session.game.slug !== 'mafia') throw new Error('Invalid Mafia room.')
  if (session.status !== 'active') throw new Error('The game is not active.')
  const rawBoard = session.boardState as MafiaPublic | null
  const rawSecret = session.secretState as MafiaSecret | null
  return {
    mode: session.mode,
    players: session.players,
    state: rawBoard?.kind === 'mafia' ? rawBoard : null,
    secret: rawSecret?.kind === 'mafia' ? normalizeSecret(rawSecret) : null,
  }
}

function normalizeSecret(raw: Partial<MafiaSecret>): MafiaSecret {
  return {
    kind: 'mafia',
    roles: raw.roles ?? {},
    mafiaPicks: raw.mafiaPicks ?? {},
    nightTarget: raw.nightTarget ?? null,
    doctorSave: raw.doctorSave ?? null,
    lastDoctorSaveId: raw.lastDoctorSaveId ?? null,
    detectiveTarget: raw.detectiveTarget ?? null,
    detectiveLog: Array.isArray(raw.detectiveLog) ? raw.detectiveLog : [],
    secretVotes: raw.secretVotes ?? {},
    gmLog: Array.isArray(raw.gmLog) ? raw.gmLog : [],
    undoStack: Array.isArray(raw.undoStack) ? raw.undoStack : [],
  }
}

async function requireMafiaController(sessionId: string, state: MafiaPublic | null) {
  const actor = await requireRoomActor(sessionId)
  const isController =
    actor.isHost ||
    (actor.room.mode === 'individual' &&
      actor.playerId !== null &&
      state?.actingHostPlayerId === actor.playerId)
  if (!isController) {
    throw new Error('Only the room host can perform this action.')
  }
  return actor
}

function pickNextStory(usedStoryIds: string[]) {
  const usedSet = new Set(usedStoryIds)
  let pool = MAFIA_STORIES.filter(s => !usedSet.has(s.id))
  let nextUsed = [...usedStoryIds]
  if (pool.length === 0) {
    const lastId = usedStoryIds[usedStoryIds.length - 1]
    pool = MAFIA_STORIES.filter(s => s.id !== lastId)
    nextUsed = []
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? MAFIA_STORIES[0]
  return { story: chosen, usedStoryIds: [...nextUsed, chosen.id] }
}

function pushUndo(secret: MafiaSecret, publicState: MafiaPublic): UndoSnapshot[] {
  const { undoStack, ...restSecret } = secret
  const next = [...undoStack, { publicState, secretState: restSecret }]
  return next.slice(-MAX_UNDO_DEPTH)
}

function nextNightStepAfter(
  current: MafiaNightStep,
  comp: MafiaComposition
): MafiaNightStep {
  if (current === 'mafia') {
    if (comp.doctor > 0) return 'doctor'
    if (comp.detective > 0) return 'detective'
    return 'ready'
  }
  if (current === 'doctor') {
    if (comp.detective > 0) return 'detective'
    return 'ready'
  }
  return 'ready'
}

export async function returnMafiaToLobby(sessionId: string): Promise<{ ok: boolean }> {
  const { state } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, state)
  await prisma.gameSession.updateMany({
    where: { id: sessionId, status: 'active' },
    data: { status: 'lobby', boardState: Prisma.JsonNull, secretState: Prisma.JsonNull },
  })
  return { ok: true }
}

export async function startMafiaGame(
  sessionId: string,
  options?: {
    composition?: MafiaComposition
    settings?: Partial<MafiaSettings>
  }
): Promise<MafiaPublic> {
  const { players, state: prevState } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, prevState)

  const composition = options?.composition ?? prevState?.composition ?? recommendedMafiaComposition(players.length)
  const settings = normalizeMafiaSettings(options?.settings ?? prevState?.settings ?? DEFAULT_MAFIA_SETTINGS)
  const roleDeck = shuffle(buildMafiaRoles(players.length, composition))
  const roles: Record<string, MafiaRole> = {}
  players.forEach((p, idx) => { roles[String(p.id)] = roleDeck[idx] })

  const prevUsed = prevState?.usedStoryIds ?? (prevState?.storyId ? [prevState.storyId] : [])
  const { story, usedStoryIds } = pickNextStory(prevUsed)

  const publicState: MafiaPublic = {
    kind: 'mafia',
    phase: 'roles',
    round: 1,
    stateKey: randomUUID(),
    storyId: story.id,
    storyTitle: story.title,
    storyEmoji: story.emoji,
    usedStoryIds,
    narration: story.opening,
    briefNarrationText: 'Roles have been dealt. Check your secret role privately before Night 1 begins.',
    storyLog: [{ round: 1, label: 'Opening Story', text: story.opening }],
    killCount: 0,
    saveCount: 0,
    composition,
    settings,
    actingHostPlayerId: prevState?.actingHostPlayerId ?? null,
    viewedRoleIds: [],
    aliveIds: players.map(p => p.id),
    eliminatedIds: [],
    revealedRoles: {},
    nightStep: 'mafia',
    nightStepDeadlineMs: null,
    nightSubmitted: { mafia: false, doctor: false, detective: false },
    dayEndsAtMs: null,
    votedPlayerIds: [],
    revoteCandidates: null,
    lastVoteTally: null,
    votes: {},
    lastAnnouncement: 'Roles have been dealt privately. Check your role before Night 1!',
    canUndo: false,
    eventLog: [],
    winner: null,
  }
  const secretState: MafiaSecret = {
    kind: 'mafia',
    roles,
    mafiaPicks: {},
    nightTarget: null,
    doctorSave: null,
    lastDoctorSaveId: null,
    detectiveTarget: null,
    detectiveLog: [],
    secretVotes: {},
    gmLog: [],
    undoStack: [],
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(publicState), secretState: asInputJson(secretState) },
  })
  return publicState
}

export async function markMafiaRoleViewed(sessionId: string, playerId: number): Promise<MafiaPublic> {
  const actor = await requireRoomActor(sessionId)
  const mayMark = actor.playerId === playerId || (actor.isHost && actor.room.mode === 'local')
  if (!mayMark) throw new Error('You may only mark your own role as viewed.')

  const { state } = await getMafiaSession(sessionId)
  if (!state || state.phase !== 'roles') throw new Error('Not in role reveal phase.')

  const viewed = new Set(state.viewedRoleIds ?? [])
  if (viewed.has(playerId)) return state
  viewed.add(playerId)

  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    viewedRoleIds: Array.from(viewed),
  }
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic) },
  })
  return nextPublic
}

export async function getMafiaRole(sessionId: string, requestedPlayerId: number) {
  const actor = await requireRoomActor(sessionId)
  const mayRead = actor.playerId === requestedPlayerId || (actor.isHost && actor.room.mode === 'local')
  if (!mayRead) throw new Error('You may only view your own secret role.')

  const { players, state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret) throw new Error('No Mafia game is active.')
  const role = secret.roles[String(requestedPlayerId)]
  if (!role) throw new Error('Player does not belong to this game.')

  const fellowMafia =
    role === 'mafia'
      ? players
          .filter(p => p.id !== requestedPlayerId && secret.roles[String(p.id)] === 'mafia')
          .map(p => p.guestName)
      : []

  const mafiaPicks =
    role === 'mafia'
      ? Object.entries(secret.mafiaPicks).map(([mafiaId, targetId]) => ({
          mafiaName: players.find(p => p.id === Number(mafiaId))?.guestName ?? 'Mafia',
          targetId,
          targetName: players.find(p => p.id === targetId)?.guestName ?? 'Unknown',
        }))
      : []

  const detectiveLog =
    role === 'detective'
      ? secret.detectiveLog.map(entry => ({
          round: entry.round,
          targetName: players.find(p => p.id === entry.targetId)?.guestName ?? 'Unknown',
          isMafia: entry.isMafia,
        }))
      : []

  const lastDoctorSaveId = role === 'doctor' ? secret.lastDoctorSaveId : null

  return { role, fellowMafia, mafiaPicks, detectiveLog, lastDoctorSaveId }
}

export async function getMafiaGmRoster(sessionId: string) {
  const actor = await requireRoomActor(sessionId)
  if (!actor.isHost || actor.room.mode !== 'local') {
    throw new Error('GM roster is only available to the host in GM-Led mode.')
  }
  const { players, state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret) throw new Error('No Mafia game is active.')

  const roster = players.map(p => ({
    id: p.id,
    guestName: p.guestName,
    role: secret.roles[String(p.id)] ?? 'villager',
    alive: state.aliveIds.includes(p.id),
  }))

  const detectiveLog = secret.detectiveLog.map(entry => ({
    round: entry.round,
    targetId: entry.targetId,
    targetName: players.find(p => p.id === entry.targetId)?.guestName ?? 'Unknown',
    isMafia: entry.isMafia,
  }))

  return {
    roster,
    lastDoctorSaveId: secret.lastDoctorSaveId,
    detectiveLog,
    gmLog: secret.gmLog,
  }
}

export async function beginMafiaNight(sessionId: string): Promise<MafiaPublic> {
  const { state, secret } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, state)
  if (!state || !secret || state.phase !== 'roles') throw new Error('Mafia roles must be dealt first.')

  const story = getMafiaStory(state.storyId)

  const nextPublic: MafiaPublic = {
    ...state,
    phase: 'night',
    stateKey: randomUUID(),
    storyId: story.id,
    storyTitle: story.title,
    storyEmoji: story.emoji,
    narration: story.nightPrompt,
    briefNarrationText: 'Night 1: Everyone close your eyes. Mafia, Doctor, and Detective take their turns.',
    nightStep: 'mafia',
    nightStepDeadlineMs: Date.now() + NIGHT_STEP_DURATION_MS,
    nightSubmitted: { mafia: false, doctor: false, detective: false },
    lastAnnouncement: 'Night falls over the town. Close your eyes…',
  }
  const nextSecret: MafiaSecret = {
    ...secret,
    mafiaPicks: {},
    nightTarget: null,
    doctorSave: null,
    detectiveTarget: null,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function advanceMafiaNightStep(sessionId: string): Promise<MafiaPublic> {
  const { state, secret } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, state)
  if (!state || !secret || state.phase !== 'night') throw new Error('No night phase is active.')

  const comp = state.composition ?? recommendedMafiaComposition(state.aliveIds.length + state.eliminatedIds.length)
  const current = state.nightStep ?? 'mafia'
  const nextStep = nextNightStepAfter(current, comp)

  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    nightStep: nextStep,
    nightStepDeadlineMs: nextStep === 'ready' ? null : Date.now() + NIGHT_STEP_DURATION_MS,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic) },
  })
  return nextPublic
}

export async function submitMafiaNightAction(
  sessionId: string,
  playerId: number,
  targetId: number
): Promise<{ state: MafiaPublic; investigation?: { targetName: string; isMafia: boolean } }> {
  const actor = await requireRoomActor(sessionId)
  const allowed = actor.playerId === playerId || (actor.isHost && actor.room.mode === 'local')
  if (!allowed) throw new Error('You can only submit your own night action.')

  const { players, state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret || state.phase !== 'night') throw new Error('Night actions are only allowed during the Night phase.')
  if (!state.aliveIds.includes(playerId)) throw new Error('Eliminated players cannot act.')
  if (!state.aliveIds.includes(targetId)) throw new Error('Choose a living player.')

  const role = secret.roles[String(playerId)]
  if (!role || role === 'villager') throw new Error('Villagers sleep through the night.')

  const settings = normalizeMafiaSettings(state.settings)
  const comp = state.composition ?? recommendedMafiaComposition(players.length)
  const nextSecret: MafiaSecret = {
    ...secret,
    mafiaPicks: { ...secret.mafiaPicks },
    detectiveLog: [...secret.detectiveLog],
    gmLog: [...secret.gmLog],
  }
  const nightSubmitted = { ...state.nightSubmitted }
  let nightStep: MafiaNightStep = state.nightStep ?? 'mafia'
  let nightStepDeadlineMs = state.nightStepDeadlineMs ?? null
  let investigation: { targetName: string; isMafia: boolean } | undefined

  if (role === 'mafia') {
    if (secret.roles[String(targetId)] === 'mafia') {
      throw new Error('Mafia cannot target another Mafia member.')
    }
    nextSecret.mafiaPicks[String(playerId)] = targetId
    nextSecret.nightTarget = targetId
    nightSubmitted.mafia = true

    const livingMafiaIds = state.aliveIds.filter(id => secret.roles[String(id)] === 'mafia')
    const allMafiaPicked = livingMafiaIds.every(id => nextSecret.mafiaPicks[String(id)] !== undefined)
    if (nightStep === 'mafia' && allMafiaPicked) {
      nightStep = nextNightStepAfter('mafia', comp)
      nightStepDeadlineMs = nightStep === 'ready' ? null : Date.now() + NIGHT_STEP_DURATION_MS
    }
  } else if (role === 'doctor') {
    if (!settings.allowDoctorSelfSave && targetId === playerId) {
      throw new Error('House rules forbid the Doctor from saving themselves.')
    }
    if (!settings.allowDoctorRepeatSave && secret.lastDoctorSaveId === targetId) {
      throw new Error('Doctor cannot save the same player two nights in a row.')
    }
    nextSecret.doctorSave = targetId
    nightSubmitted.doctor = true
    if (nightStep === 'doctor') {
      nightStep = nextNightStepAfter('doctor', comp)
      nightStepDeadlineMs = nightStep === 'ready' ? null : Date.now() + NIGHT_STEP_DURATION_MS
    }
  } else if (role === 'detective') {
    if (nextSecret.detectiveTarget !== null) throw new Error('You already investigated someone tonight.')
    if (targetId === playerId) throw new Error('Choose another player to investigate.')
    nextSecret.detectiveTarget = targetId
    nightSubmitted.detective = true
    const isMafia = secret.roles[String(targetId)] === 'mafia'
    const targetName = players.find(p => p.id === targetId)?.guestName ?? 'Unknown'
    nextSecret.detectiveLog.push({ round: state.round, targetId, isMafia })
    nextSecret.gmLog.push({
      round: state.round,
      phase: `Night ${state.round}`,
      summary: `Detective checked ${targetName}: ${isMafia ? 'MAFIA' : 'Not Mafia'}`,
    })
    investigation = { targetName, isMafia }
    if (nightStep === 'detective') {
      nightStep = 'ready'
      nightStepDeadlineMs = null
    }
  }

  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    nightStep,
    nightStepDeadlineMs,
    nightSubmitted,
  }
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return { state: nextPublic, investigation }
}

export async function recordLocalDetectiveCheck(
  sessionId: string,
  targetId: number
): Promise<{ targetName: string; isMafia: boolean; state: MafiaPublic }> {
  const actor = await requireRoomActor(sessionId)
  if (!actor.isHost || actor.room.mode !== 'local') {
    throw new Error('GM Detective checks are only available in GM-Led mode.')
  }

  const { players, state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret || state.phase !== 'night') throw new Error('Detective checks happen during the Night phase.')
  if (!state.aliveIds.includes(targetId)) throw new Error('Choose a living player to investigate.')

  const targetName = players.find(p => p.id === targetId)?.guestName ?? 'Unknown'
  const isMafia = secret.roles[String(targetId)] === 'mafia'

  const filteredLog = secret.detectiveLog.filter(entry => entry.round !== state.round)
  const nextDetectiveLog = [...filteredLog, { round: state.round, targetId, isMafia }]
  const nextGmLog = [
    ...secret.gmLog,
    {
      round: state.round,
      phase: `Night ${state.round}`,
      summary: `Detective checked ${targetName}: ${isMafia ? 'MAFIA (thumbs up)' : 'Not Mafia (thumbs down)'}`,
    },
  ]

  const nextSecret: MafiaSecret = {
    ...secret,
    detectiveTarget: targetId,
    detectiveLog: nextDetectiveLog,
    gmLog: nextGmLog,
  }
  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    nightSubmitted: { ...state.nightSubmitted, detective: true },
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return { targetName, isMafia, state: nextPublic }
}

export async function resolveMafiaNight(
  sessionId: string,
  localOverride?: { mafiaTargetId: number | null; doctorSaveId: number | null }
): Promise<MafiaPublic> {
  const { mode, players, state, secret } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, state)
  if (!state || !secret || state.phase !== 'night') throw new Error('No night phase is active.')

  if (localOverride && mode !== 'local') {
    throw new Error('Manual night overrides are only allowed in local mode.')
  }

  const settings = normalizeMafiaSettings(state.settings)
  const mafiaTarget = localOverride ? localOverride.mafiaTargetId : secret.nightTarget
  const doctorSave = localOverride ? localOverride.doctorSaveId : secret.doctorSave

  if (doctorSave !== null) {
    const doctorId = Object.entries(secret.roles).find(([, r]) => r === 'doctor')?.[0]
    if (!settings.allowDoctorSelfSave && doctorId && Number(doctorId) === doctorSave) {
      throw new Error('House rules forbid the Doctor from saving themselves.')
    }
    if (!settings.allowDoctorRepeatSave && secret.lastDoctorSaveId === doctorSave) {
      throw new Error('Doctor cannot save the same player two nights in a row.')
    }
  }

  const undoStack = pushUndo(secret, state)
  const story = getMafiaStory(state.storyId)
  let killCount = state.killCount ?? 0
  let saveCount = state.saveCount ?? 0
  const storyLog = [...(state.storyLog ?? [])]
  const eventLog = [...(state.eventLog ?? [])]
  const gmLog = [...secret.gmLog]

  let aliveIds = [...state.aliveIds]
  let eliminatedIds = [...state.eliminatedIds]
  let revealedRoles = { ...state.revealedRoles }
  let announcement = 'Dawn breaks — everyone survived the night!'
  let narration = pickStoryLine(story.peacefulNarrations, state.round - 1)
  let briefText = `Dawn ${state.round}: Everyone survived the night.`
  let beatLabel = `Dawn ${state.round}`

  if (mafiaTarget !== null && aliveIds.includes(mafiaTarget)) {
    const targetName = players.find(p => p.id === mafiaTarget)?.guestName ?? 'A player'
    if (mafiaTarget === doctorSave) {
      announcement = 'The Mafia struck in the dark, but the Doctor saved their target! Nobody was eliminated.'
      narration = pickStoryLine(story.saveNarrations, saveCount)
      briefText = `Dawn ${state.round}: Doctor saved the Mafia's target — nobody died!`
      saveCount += 1
      beatLabel = `Dawn ${state.round} · Saved`
      eventLog.push({ round: state.round, phase: `Night ${state.round}`, summary: 'Doctor blocked the Mafia strike — no death.' })
      gmLog.push({ round: state.round, phase: `Night ${state.round}`, summary: `Mafia targeted ${targetName}, Doctor saved ${targetName}.` })
    } else {
      aliveIds = aliveIds.filter(id => id !== mafiaTarget)
      eliminatedIds = [...eliminatedIds, mafiaTarget]
      const victimRole = secret.roles[String(mafiaTarget)]
      if (settings.revealRoleOnDeath && victimRole) {
        revealedRoles[String(mafiaTarget)] = victimRole
      }
      announcement = settings.revealRoleOnDeath && victimRole
        ? `${targetName} was eliminated during the night (${ROLE_META[victimRole].label}).`
        : `${targetName} was eliminated during the night.`
      narration = formatMafiaNarration(pickStoryLine(story.killNarrations, killCount), { victim: targetName })
      briefText = `Dawn ${state.round}: ${targetName} was eliminated overnight.`
      killCount += 1
      beatLabel = `Dawn ${state.round} · ${targetName} Fell`
      eventLog.push({ round: state.round, phase: `Night ${state.round}`, summary: announcement })
      gmLog.push({ round: state.round, phase: `Night ${state.round}`, summary: `Mafia eliminated ${targetName} (${victimRole ?? 'unknown'}).` })
    }
  } else {
    eventLog.push({ round: state.round, phase: `Night ${state.round}`, summary: 'Quiet night — nobody eliminated.' })
    gmLog.push({ round: state.round, phase: `Night ${state.round}`, summary: 'No Mafia elimination.' })
  }

  storyLog.push({ round: state.round, label: beatLabel, text: narration })

  const winner = checkMafiaWinner(aliveIds, secret.roles)
  if (winner) {
    revealedRoles = { ...secret.roles }
    const ending = winner === 'town' ? story.townWinEnding : story.mafiaWinEnding
    narration = `${narration} ${ending}`
    briefText = `${briefText} ${winner === 'town' ? 'Town wins!' : 'Mafia wins!'}`
    storyLog.push({ round: state.round, label: 'Finale', text: ending })
  }

  const dayEndsAtMs =
    !winner && settings.discussionTimerSec > 0
      ? Date.now() + settings.discussionTimerSec * 1000
      : null

  const nextPublic: MafiaPublic = {
    ...state,
    phase: winner ? 'over' : 'day',
    stateKey: randomUUID(),
    storyId: story.id,
    storyTitle: story.title,
    storyEmoji: story.emoji,
    narration,
    briefNarrationText: briefText,
    storyLog,
    killCount,
    saveCount,
    aliveIds,
    eliminatedIds,
    revealedRoles,
    dayEndsAtMs,
    votedPlayerIds: [],
    revoteCandidates: null,
    lastVoteTally: null,
    votes: {},
    lastAnnouncement: announcement,
    canUndo: undoStack.length > 0,
    eventLog,
    winner,
  }
  const nextSecret: MafiaSecret = {
    ...secret,
    mafiaPicks: {},
    nightTarget: null,
    doctorSave: null,
    lastDoctorSaveId: doctorSave,
    detectiveTarget: null,
    secretVotes: {},
    gmLog,
    undoStack,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function castMafiaVote(
  sessionId: string,
  voterId: number,
  suspectId: number | null
): Promise<MafiaPublic> {
  const actor = await requireRoomActor(sessionId)
  const allowed = actor.playerId === voterId || (actor.isHost && actor.room.mode === 'local')
  if (!allowed) throw new Error('You can only cast your own vote.')

  const { state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret || state.phase !== 'day') throw new Error('Voting is only open during the Day phase.')
  if (!state.aliveIds.includes(voterId)) throw new Error('Eliminated players cannot vote.')
  if (suspectId !== null && !state.aliveIds.includes(suspectId)) throw new Error('Vote for a living player.')
  if (suspectId !== null && state.revoteCandidates && !state.revoteCandidates.includes(suspectId)) {
    throw new Error('Revote is restricted to the tied candidates.')
  }

  // Secret ballot stored in secretState; boardState exposes only who has voted (never who they picked)
  const secretVotes = { ...secret.secretVotes, [String(voterId)]: suspectId }
  const votedPlayerIds = Object.keys(secretVotes)
    .map(Number)
    .filter(id => state.aliveIds.includes(id))

  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    votedPlayerIds,
    votes: {},
  }
  const nextSecret: MafiaSecret = {
    ...secret,
    secretVotes,
  }
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function resolveMafiaDay(
  sessionId: string,
  localEliminatedId?: number | null
): Promise<MafiaPublic> {
  const { mode, players, state, secret } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, state)
  if (!state || !secret || state.phase !== 'day') throw new Error('No day phase is active.')

  if (localEliminatedId !== undefined && mode !== 'local') {
    throw new Error('Manual day elimination is only allowed in local mode.')
  }

  const settings = normalizeMafiaSettings(state.settings)
  const undoStack = pushUndo(secret, state)

  let eliminatedId: number | null = null
  let lastVoteTally: MafiaVoteTally | null = null

  if (localEliminatedId !== undefined) {
    eliminatedId = localEliminatedId
  } else {
    const ballotSource =
      Object.keys(secret.secretVotes).length > 0 ? secret.secretVotes : state.votes
    const tally = tallyMafiaVotes(ballotSource, state.aliveIds, state.revoteCandidates)
    lastVoteTally = {
      round: state.round,
      counts: tally.counts,
      skipCount: tally.skipCount,
      tied: tally.tied,
      eliminatedId: tally.eliminatedId,
    }

    // Revote tie rule (once per day — if already a revote, falls through to No Elimination)
    if (tally.tied && settings.tieRule === 'revote' && !state.revoteCandidates) {
      const tiedNames = tally.topCandidates
        .map(id => players.find(p => p.id === id)?.guestName ?? 'Player')
        .join(' & ')
      const revotePublic: MafiaPublic = {
        ...state,
        stateKey: randomUUID(),
        votedPlayerIds: [],
        revoteCandidates: tally.topCandidates,
        lastVoteTally,
        votes: {},
        lastAnnouncement: `Tie between ${tiedNames}! Revote between tied players only.`,
        canUndo: undoStack.length > 0,
      }
      const revoteSecret: MafiaSecret = {
        ...secret,
        secretVotes: {},
        undoStack,
      }
      await prisma.gameSession.update({
        where: { id: sessionId },
        data: { boardState: asInputJson(revotePublic), secretState: asInputJson(revoteSecret) },
      })
      return revotePublic
    }

    eliminatedId = tally.eliminatedId
  }

  const story = getMafiaStory(state.storyId)
  const storyLog = [...(state.storyLog ?? [])]
  const eventLog = [...(state.eventLog ?? [])]
  const gmLog = [...secret.gmLog]

  let aliveIds = [...state.aliveIds]
  let eliminatedIds = [...state.eliminatedIds]
  let revealedRoles = { ...state.revealedRoles }
  let announcement = 'The town could not agree — nobody was voted out today.'
  let dayBeat: string | null = null

  if (eliminatedId !== null && aliveIds.includes(eliminatedId)) {
    aliveIds = aliveIds.filter(id => id !== eliminatedId)
    eliminatedIds = [...eliminatedIds, eliminatedId]
    const role = secret.roles[String(eliminatedId)]
    if (settings.revealRoleOnDeath && role) {
      revealedRoles[String(eliminatedId)] = role
    }
    const name = players.find(p => p.id === eliminatedId)?.guestName ?? 'A player'
    announcement = settings.revealRoleOnDeath
      ? `${name} was voted out — they were ${role === 'mafia' ? 'MAFIA!' : 'innocent (' + role + ').'}`
      : `${name} was voted out by the town.`
    const roleLabel = ROLE_META[role]?.label.toLowerCase() ?? role
    dayBeat = settings.revealRoleOnDeath
      ? formatMafiaNarration(role === 'mafia' ? story.dayExileMafia : story.dayExileInnocent, {
          victim: name,
          role: roleLabel,
        })
      : `${name} was exiled from the town without revealing their allegiance.`
    storyLog.push({ round: state.round, label: `Day ${state.round} · ${name} Exiled`, text: dayBeat })
    eventLog.push({ round: state.round, phase: `Day ${state.round}`, summary: announcement })
    gmLog.push({ round: state.round, phase: `Day ${state.round}`, summary: `${name} voted out (${role}).` })
  } else {
    eventLog.push({ round: state.round, phase: `Day ${state.round}`, summary: 'No elimination (tie or skip).' })
    gmLog.push({ round: state.round, phase: `Day ${state.round}`, summary: 'Day vote ended with no elimination.' })
  }

  const winner = checkMafiaWinner(aliveIds, secret.roles)
  let narration = dayBeat ? `${dayBeat} ${story.nightPrompt}` : story.nightPrompt
  let briefText = dayBeat
    ? `${announcement} Night ${state.round + 1}: Close your eyes…`
    : `No elimination. Night ${state.round + 1}: Close your eyes…`

  if (winner) {
    revealedRoles = { ...secret.roles }
    const ending = winner === 'town' ? story.townWinEnding : story.mafiaWinEnding
    narration = dayBeat ? `${dayBeat} ${ending}` : ending
    briefText = `${announcement} ${winner === 'town' ? 'Town wins!' : 'Mafia wins!'}`
    storyLog.push({ round: state.round, label: 'Finale', text: ending })
  }

  const nextPublic: MafiaPublic = {
    ...state,
    phase: winner ? 'over' : 'night',
    round: winner ? state.round : state.round + 1,
    stateKey: randomUUID(),
    storyId: story.id,
    storyTitle: story.title,
    storyEmoji: story.emoji,
    narration,
    briefNarrationText: briefText,
    storyLog,
    aliveIds,
    eliminatedIds,
    revealedRoles,
    nightStep: 'mafia',
    nightStepDeadlineMs: winner ? null : Date.now() + NIGHT_STEP_DURATION_MS,
    nightSubmitted: { mafia: false, doctor: false, detective: false },
    dayEndsAtMs: null,
    votedPlayerIds: [],
    revoteCandidates: null,
    lastVoteTally,
    votes: {},
    lastAnnouncement: announcement,
    canUndo: undoStack.length > 0,
    eventLog,
    winner,
  }
  const nextSecret: MafiaSecret = {
    ...secret,
    mafiaPicks: {},
    nightTarget: null,
    doctorSave: null,
    detectiveTarget: null,
    secretVotes: {},
    gmLog,
    undoStack,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}

export async function undoLastMafiaAction(sessionId: string): Promise<MafiaPublic> {
  const { state, secret } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, state)
  if (!state || !secret || secret.undoStack.length === 0) {
    throw new Error('Nothing to undo.')
  }

  const nextStack = [...secret.undoStack]
  const snapshot = nextStack.pop()!
  const restoredPublic: MafiaPublic = {
    ...snapshot.publicState,
    stateKey: randomUUID(),
    canUndo: nextStack.length > 0,
    lastAnnouncement: '↩️ Last action undone. Review and re-enter cleanly.',
  }
  const restoredSecret: MafiaSecret = {
    ...snapshot.secretState,
    gmLog: [
      ...snapshot.secretState.gmLog,
      { round: state.round, phase: 'Undo', summary: 'Host undid the previous step.' },
    ],
    undoStack: nextStack,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(restoredPublic), secretState: asInputJson(restoredSecret) },
  })
  return restoredPublic
}

export async function transferMafiaHost(
  sessionId: string,
  nextHostPlayerId: number
): Promise<MafiaPublic> {
  const { mode, players, state } = await getMafiaSession(sessionId)
  if (mode !== 'individual') throw new Error('Host transfer is only used in Multi-Phone rooms.')
  await requireMafiaController(sessionId, state)
  if (!state) throw new Error('Start the game first.')
  const target = players.find(p => p.id === nextHostPlayerId)
  if (!target) throw new Error('Player not found in this room.')

  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    actingHostPlayerId: target.id,
    lastAnnouncement: `👑 ${target.guestName} is now controlling host actions.`,
  }
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic) },
  })
  return nextPublic
}

export async function claimMafiaHost(sessionId: string): Promise<MafiaPublic> {
  const actor = await requireRoomActor(sessionId)
  if (actor.room.mode !== 'individual' || actor.playerId === null) {
    throw new Error('Only a joined player in a Multi-Phone room can claim host controls.')
  }
  const { players, state } = await getMafiaSession(sessionId)
  if (!state) throw new Error('No Mafia game is active.')
  const claimant = players.find(p => p.id === actor.playerId)
  if (!claimant) throw new Error('Player not found.')

  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    actingHostPlayerId: claimant.id,
    lastAnnouncement: `👑 ${claimant.guestName} took over host controls so the game can continue.`,
  }
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic) },
  })
  return nextPublic
}

export async function kickMafiaPlayer(
  sessionId: string,
  targetPlayerId: number
): Promise<MafiaPublic> {
  const { players, state, secret } = await getMafiaSession(sessionId)
  await requireMafiaController(sessionId, state)
  if (!state || !secret || state.phase === 'over') throw new Error('Game is not active.')
  if (!state.aliveIds.includes(targetPlayerId)) throw new Error('Player is already eliminated.')

  const undoStack = pushUndo(secret, state)
  const targetName = players.find(p => p.id === targetPlayerId)?.guestName ?? 'A player'
  const aliveIds = state.aliveIds.filter(id => id !== targetPlayerId)
  const eliminatedIds = [...state.eliminatedIds, targetPlayerId]
  let revealedRoles = { ...state.revealedRoles }
  const role = secret.roles[String(targetPlayerId)]
  if ((state.settings?.revealRoleOnDeath ?? true) && role) {
    revealedRoles[String(targetPlayerId)] = role
  }

  const winner = checkMafiaWinner(aliveIds, secret.roles)
  if (winner) revealedRoles = { ...secret.roles }

  const nextPublic: MafiaPublic = {
    ...state,
    phase: winner ? 'over' : state.phase,
    stateKey: randomUUID(),
    aliveIds,
    eliminatedIds,
    revealedRoles,
    lastAnnouncement: `${targetName} left the game${winner ? ` — ${winner === 'town' ? 'Town' : 'Mafia'} wins!` : '.'}`,
    canUndo: undoStack.length > 0,
    eventLog: [
      ...(state.eventLog ?? []),
      { round: state.round, phase: 'Removed', summary: `${targetName} left mid-game.` },
    ],
    winner,
  }
  const nextSecret: MafiaSecret = {
    ...secret,
    gmLog: [
      ...secret.gmLog,
      { round: state.round, phase: 'Removed', summary: `${targetName} removed mid-game (${role ?? 'unknown'}).` },
    ],
    undoStack,
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return nextPublic
}
