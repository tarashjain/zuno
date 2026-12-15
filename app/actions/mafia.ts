'use server'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/db'
import { requireRoomActor, requireRoomHost } from '@/lib/room-auth'
import { shuffle } from '@/lib/shuffle'
import { buildMafiaRoles, checkMafiaWinner, ROLE_META, type MafiaRole } from '@/lib/mafia'
import {
  formatMafiaNarration,
  getMafiaStory,
  pickRandomMafiaStory,
  pickStoryLine,
} from '@/lib/mafia-stories'

export type MafiaPhase = 'roles' | 'night' | 'day' | 'over'

export type MafiaStoryBeat = {
  round: number
  label: string
  text: string
}

export type MafiaPublic = {
  kind: 'mafia'
  phase: MafiaPhase
  round: number
  stateKey: string
  storyId?: string
  storyTitle?: string
  storyEmoji?: string
  narration?: string | null
  storyLog?: MafiaStoryBeat[]
  killCount?: number
  saveCount?: number
  aliveIds: number[]
  eliminatedIds: number[]
  revealedRoles: Record<string, MafiaRole>
  nightSubmitted: { mafia: boolean; doctor: boolean; detective: boolean }
  votes: Record<string, number | null> // voterId -> suspectId (null = skip)
  lastAnnouncement: string | null
  winner: 'town' | 'mafia' | null
}

type MafiaSecret = {
  kind: 'mafia'
  roles: Record<string, MafiaRole>
  nightTarget: number | null
  doctorSave: number | null
  detectiveTarget: number | null
  detectiveLog: { round: number; targetId: number; isMafia: boolean }[]
}

const asInputJson = (value: unknown) => value as Prisma.InputJsonValue

async function getMafiaSession(sessionId: string) {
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
  if (!session || session.game.slug !== 'mafia') throw new Error('Invalid Mafia room.')
  if (session.status !== 'active') throw new Error('The game is not active.')
  const rawBoard = session.boardState as MafiaPublic | null
  const rawSecret = session.secretState as MafiaSecret | null
  return {
    players: session.players,
    state: rawBoard?.kind === 'mafia' ? rawBoard : null,
    secret: rawSecret?.kind === 'mafia' ? rawSecret : null,
  }
}

export async function startMafiaGame(sessionId: string): Promise<MafiaPublic> {
  await requireRoomHost(sessionId)
  const { players, state: prevState } = await getMafiaSession(sessionId)
  const roleDeck = shuffle(buildMafiaRoles(players.length))
  const roles: Record<string, MafiaRole> = {}
  players.forEach((p, idx) => { roles[String(p.id)] = roleDeck[idx] })

  const story = pickRandomMafiaStory(prevState?.storyId)

  const publicState: MafiaPublic = {
    kind: 'mafia',
    phase: 'roles',
    round: 1,
    stateKey: randomUUID(),
    storyId: story.id,
    storyTitle: story.title,
    storyEmoji: story.emoji,
    narration: story.opening,
    storyLog: [{ round: 1, label: 'Opening Story', text: story.opening }],
    killCount: 0,
    saveCount: 0,
    aliveIds: players.map(p => p.id),
    eliminatedIds: [],
    revealedRoles: {},
    nightSubmitted: { mafia: false, doctor: false, detective: false },
    votes: {},
    lastAnnouncement: 'Roles have been dealt privately. Read the opening story aloud as everyone checks their role!',
    winner: null,
  }
  const secretState: MafiaSecret = {
    kind: 'mafia',
    roles,
    nightTarget: null,
    doctorSave: null,
    detectiveTarget: null,
    detectiveLog: [],
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(publicState), secretState: asInputJson(secretState) },
  })
  return publicState
}

export async function getMafiaRole(sessionId: string, requestedPlayerId: number) {
  const actor = await requireRoomActor(sessionId)
  const mayRead = actor.playerId === requestedPlayerId || (actor.isHost && actor.room.mode === 'local')
  if (!mayRead) throw new Error('You may only view your own secret role.')

  const { players, state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret) throw new Error('No Mafia game is active.')
  const role = secret.roles[String(requestedPlayerId)]
  if (!role) throw new Error('Player does not belong to this game.')

  const fellowMafia = role === 'mafia'
    ? players.filter(p => p.id !== requestedPlayerId && secret.roles[String(p.id)] === 'mafia').map(p => p.guestName)
    : []

  const detectiveLog = role === 'detective'
    ? secret.detectiveLog.map(entry => ({
        round: entry.round,
        targetName: players.find(p => p.id === entry.targetId)?.guestName ?? 'Unknown',
        isMafia: entry.isMafia,
      }))
    : []

  return { role, fellowMafia, detectiveLog }
}

export async function beginMafiaNight(sessionId: string): Promise<MafiaPublic> {
  await requireRoomHost(sessionId)
  const { state, secret } = await getMafiaSession(sessionId)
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
    nightSubmitted: { mafia: false, doctor: false, detective: false },
    lastAnnouncement: 'Night falls over the town. Close your eyes…',
  }
  const nextSecret: MafiaSecret = {
    ...secret,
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

  const nextSecret: MafiaSecret = { ...secret, detectiveLog: [...secret.detectiveLog] }
  const nightSubmitted = { ...state.nightSubmitted }
  let investigation: { targetName: string; isMafia: boolean } | undefined

  if (role === 'mafia') {
    if (secret.roles[String(targetId)] === 'mafia') throw new Error('Mafia cannot target another Mafia member.')
    nextSecret.nightTarget = targetId
    nightSubmitted.mafia = true
  } else if (role === 'doctor') {
    nextSecret.doctorSave = targetId
    nightSubmitted.doctor = true
  } else if (role === 'detective') {
    if (nextSecret.detectiveTarget !== null) throw new Error('You already investigated someone tonight.')
    nextSecret.detectiveTarget = targetId
    nightSubmitted.detective = true
    const isMafia = secret.roles[String(targetId)] === 'mafia'
    nextSecret.detectiveLog.push({ round: state.round, targetId, isMafia })
    investigation = {
      targetName: players.find(p => p.id === targetId)?.guestName ?? 'Unknown',
      isMafia,
    }
  }

  const nextPublic: MafiaPublic = { ...state, stateKey: randomUUID(), nightSubmitted }
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: asInputJson(nextPublic), secretState: asInputJson(nextSecret) },
  })
  return { state: nextPublic, investigation }
}

export async function resolveMafiaNight(
  sessionId: string,
  localOverride?: { mafiaTargetId: number | null; doctorSaveId: number | null }
): Promise<MafiaPublic> {
  const { room } = await requireRoomHost(sessionId)
  const { players, state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret || state.phase !== 'night') throw new Error('No night phase is active.')

  if (localOverride && room.mode !== 'local') {
    throw new Error('Manual night overrides are only allowed in local mode.')
  }

  const mafiaTarget = localOverride ? localOverride.mafiaTargetId : secret.nightTarget
  const doctorSave = localOverride ? localOverride.doctorSaveId : secret.doctorSave

  const story = getMafiaStory(state.storyId)
  let killCount = state.killCount ?? 0
  let saveCount = state.saveCount ?? 0
  const storyLog = [...(state.storyLog ?? [])]

  let aliveIds = [...state.aliveIds]
  let eliminatedIds = [...state.eliminatedIds]
  let revealedRoles = { ...state.revealedRoles }
  let announcement = 'Dawn breaks — everyone survived the night!'
  let narration = pickStoryLine(story.peacefulNarrations, state.round - 1)
  let beatLabel = `Dawn ${state.round}`

  if (mafiaTarget !== null && aliveIds.includes(mafiaTarget)) {
    if (mafiaTarget === doctorSave) {
      announcement = 'The Mafia struck in the dark, but the Doctor saved their target! Nobody was eliminated.'
      narration = pickStoryLine(story.saveNarrations, saveCount)
      saveCount += 1
      beatLabel = `Dawn ${state.round} · Saved`
    } else {
      aliveIds = aliveIds.filter(id => id !== mafiaTarget)
      eliminatedIds = [...eliminatedIds, mafiaTarget]
      revealedRoles[String(mafiaTarget)] = secret.roles[String(mafiaTarget)]
      const victimName = players.find(p => p.id === mafiaTarget)?.guestName ?? 'A player'
      announcement = `${victimName} was eliminated during the night.`
      narration = formatMafiaNarration(pickStoryLine(story.killNarrations, killCount), { victim: victimName })
      killCount += 1
      beatLabel = `Dawn ${state.round} · ${victimName} Fell`
    }
  }

  storyLog.push({ round: state.round, label: beatLabel, text: narration })

  const winner = checkMafiaWinner(aliveIds, secret.roles)
  if (winner) {
    revealedRoles = { ...secret.roles }
    const ending = winner === 'town' ? story.townWinEnding : story.mafiaWinEnding
    narration = `${narration} ${ending}`
    storyLog.push({ round: state.round, label: 'Finale', text: ending })
  }

  const nextPublic: MafiaPublic = {
    ...state,
    phase: winner ? 'over' : 'day',
    stateKey: randomUUID(),
    storyId: story.id,
    storyTitle: story.title,
    storyEmoji: story.emoji,
    narration,
    storyLog,
    killCount,
    saveCount,
    aliveIds,
    eliminatedIds,
    revealedRoles,
    votes: {},
    lastAnnouncement: announcement,
    winner,
  }
  const nextSecret: MafiaSecret = { ...secret, nightTarget: null, doctorSave: null, detectiveTarget: null }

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

  const { state } = await getMafiaSession(sessionId)
  if (!state || state.phase !== 'day') throw new Error('Voting is only open during the Day phase.')
  if (!state.aliveIds.includes(voterId)) throw new Error('Eliminated players cannot vote.')
  if (suspectId !== null && !state.aliveIds.includes(suspectId)) throw new Error('Vote for a living player.')

  const nextPublic: MafiaPublic = {
    ...state,
    stateKey: randomUUID(),
    votes: { ...state.votes, [String(voterId)]: suspectId },
  }
  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } })
  return nextPublic
}

export async function resolveMafiaDay(
  sessionId: string,
  localEliminatedId?: number | null
): Promise<MafiaPublic> {
  const { room } = await requireRoomHost(sessionId)
  const { players, state, secret } = await getMafiaSession(sessionId)
  if (!state || !secret || state.phase !== 'day') throw new Error('No day phase is active.')

  if (localEliminatedId !== undefined && room.mode !== 'local') {
    throw new Error('Manual day elimination is only allowed in local mode.')
  }

  let eliminatedId: number | null = null
  if (localEliminatedId !== undefined) {
    eliminatedId = localEliminatedId
  } else {
    const counts = new Map<number, number>()
    for (const [voterStr, target] of Object.entries(state.votes)) {
      if (!state.aliveIds.includes(Number(voterStr)) || target === null) continue
      counts.set(target, (counts.get(target) ?? 0) + 1)
    }
    let topCount = 0
    let tied = false
    for (const [candidate, count] of Array.from(counts.entries())) {
      if (count > topCount) {
        topCount = count
        eliminatedId = candidate
        tied = false
      } else if (count === topCount) {
        tied = true
      }
    }
    if (tied) eliminatedId = null
  }

  const story = getMafiaStory(state.storyId)
  const storyLog = [...(state.storyLog ?? [])]

  let aliveIds = [...state.aliveIds]
  let eliminatedIds = [...state.eliminatedIds]
  let revealedRoles = { ...state.revealedRoles }
  let announcement = 'The town could not agree — nobody was voted out today.'
  let dayBeat: string | null = null

  if (eliminatedId !== null && aliveIds.includes(eliminatedId)) {
    aliveIds = aliveIds.filter(id => id !== eliminatedId)
    eliminatedIds = [...eliminatedIds, eliminatedId]
    const role = secret.roles[String(eliminatedId)]
    revealedRoles[String(eliminatedId)] = role
    const name = players.find(p => p.id === eliminatedId)?.guestName ?? 'A player'
    announcement = `${name} was voted out — they were ${role === 'mafia' ? 'MAFIA!' : 'innocent (' + role + ').'}`
    const roleLabel = ROLE_META[role]?.label.toLowerCase() ?? role
    dayBeat = formatMafiaNarration(
      role === 'mafia' ? story.dayExileMafia : story.dayExileInnocent,
      { victim: name, role: roleLabel }
    )
    storyLog.push({ round: state.round, label: `Day ${state.round} · ${name} Exiled`, text: dayBeat })
  }

  const winner = checkMafiaWinner(aliveIds, secret.roles)
  let narration = dayBeat ? `${dayBeat} ${story.nightPrompt}` : story.nightPrompt
  if (winner) {
    revealedRoles = { ...secret.roles }
    const ending = winner === 'town' ? story.townWinEnding : story.mafiaWinEnding
    narration = dayBeat ? `${dayBeat} ${ending}` : ending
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
    storyLog,
    aliveIds,
    eliminatedIds,
    revealedRoles,
    nightSubmitted: { mafia: false, doctor: false, detective: false },
    votes: {},
    lastAnnouncement: announcement,
    winner,
  }

  await prisma.gameSession.update({ where: { id: sessionId }, data: { boardState: asInputJson(nextPublic) } })
  return nextPublic
}
