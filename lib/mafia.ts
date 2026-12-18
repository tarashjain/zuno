export type MafiaRole = 'mafia' | 'doctor' | 'detective' | 'villager'
export type MafiaTieRule = 'no-elim' | 'revote'

export type MafiaComposition = {
  mafia: number
  doctor: number
  detective: number
}

export type MafiaSettings = {
  allowDoctorSelfSave: boolean
  allowDoctorRepeatSave: boolean
  revealRoleOnDeath: boolean
  tieRule: MafiaTieRule
  briefNarration: boolean
  discussionTimerSec: number // 0 = off, 60, 120, 180
  dimRoleCard: boolean
}

export const DEFAULT_MAFIA_SETTINGS: MafiaSettings = {
  allowDoctorSelfSave: true,
  allowDoctorRepeatSave: false,
  revealRoleOnDeath: true,
  tieRule: 'no-elim',
  briefNarration: false,
  discussionTimerSec: 120,
  dimRoleCard: true,
}

export const MAFIA_MIN_PLAYERS = 4

export const ROLE_META: Record<
  MafiaRole,
  { label: string; emoji: string; team: 'mafia' | 'town'; summary: string; briefCue: string }
> = {
  mafia: {
    label: 'Mafia',
    emoji: '🔪',
    team: 'mafia',
    summary: 'Eliminate one townsperson each night and blend in during the day.',
    briefCue: 'Mafia wake up and silently agree on a target.',
  },
  doctor: {
    label: 'Doctor',
    emoji: '🩺',
    team: 'town',
    summary: 'Each night, choose one player to protect from the Mafia.',
    briefCue: 'Doctor wake up and point to one player to protect.',
  },
  detective: {
    label: 'Detective',
    emoji: '🔍',
    team: 'town',
    summary: 'Each night, investigate one player to learn if they are Mafia.',
    briefCue: 'Detective wake up and point to one player to check (thumbs up = Mafia, down = innocent).',
  },
  villager: {
    label: 'Villager',
    emoji: '🏡',
    team: 'town',
    summary: 'Discuss clues each day and vote out the Mafia before they outnumber you.',
    briefCue: 'Town discusses clues and votes to exile a suspect.',
  },
}

export function recommendedMafiaComposition(playerCount: number): MafiaComposition {
  if (playerCount < MAFIA_MIN_PLAYERS) {
    throw new Error('Mafia needs at least 4 players.')
  }
  let mafia = 1
  if (playerCount >= 16) mafia = Math.floor(playerCount / 4)
  else if (playerCount >= 15) mafia = 4
  else if (playerCount >= 9) mafia = 3
  else if (playerCount >= 6) mafia = 2

  return {
    mafia,
    doctor: 1,
    detective: 1,
  }
}

export function validateMafiaComposition(
  playerCount: number,
  comp: MafiaComposition
): { ok: true; villagers: number } | { ok: false; error: string } {
  if (playerCount < MAFIA_MIN_PLAYERS) {
    return { ok: false, error: `Mafia needs at least ${MAFIA_MIN_PLAYERS} players.` }
  }
  const { mafia, doctor, detective } = comp
  if (!Number.isInteger(mafia) || !Number.isInteger(doctor) || !Number.isInteger(detective)) {
    return { ok: false, error: 'Role counts must be whole numbers.' }
  }
  if (mafia < 1) {
    return { ok: false, error: 'At least 1 Mafia member is required.' }
  }
  if (doctor < 0 || doctor > 1) {
    return { ok: false, error: 'Doctor count must be 0 or 1.' }
  }
  if (detective < 0 || detective > 1) {
    return { ok: false, error: 'Detective count must be 0 or 1.' }
  }
  const maxMafia = Math.max(1, Math.ceil(playerCount / 2) - 1)
  if (mafia > maxMafia) {
    return {
      ok: false,
      error: `Too many Mafia (${mafia}) for ${playerCount} players — max is ${maxMafia} so Town starts ahead.`,
    }
  }
  const specialTotal = mafia + doctor + detective
  if (specialTotal > playerCount) {
    return {
      ok: false,
      error: `Assigned roles (${specialTotal}) exceed player count (${playerCount}).`,
    }
  }
  return { ok: true, villagers: playerCount - specialTotal }
}

export function normalizeMafiaSettings(partial?: Partial<MafiaSettings> | null): MafiaSettings {
  const timer = partial?.discussionTimerSec
  const cleanTimer =
    typeof timer === 'number' && [0, 60, 120, 180, 300].includes(timer)
      ? timer
      : DEFAULT_MAFIA_SETTINGS.discussionTimerSec
  return {
    allowDoctorSelfSave:
      typeof partial?.allowDoctorSelfSave === 'boolean'
        ? partial.allowDoctorSelfSave
        : DEFAULT_MAFIA_SETTINGS.allowDoctorSelfSave,
    allowDoctorRepeatSave:
      typeof partial?.allowDoctorRepeatSave === 'boolean'
        ? partial.allowDoctorRepeatSave
        : DEFAULT_MAFIA_SETTINGS.allowDoctorRepeatSave,
    revealRoleOnDeath:
      typeof partial?.revealRoleOnDeath === 'boolean'
        ? partial.revealRoleOnDeath
        : DEFAULT_MAFIA_SETTINGS.revealRoleOnDeath,
    tieRule: partial?.tieRule === 'revote' ? 'revote' : 'no-elim',
    briefNarration:
      typeof partial?.briefNarration === 'boolean'
        ? partial.briefNarration
        : DEFAULT_MAFIA_SETTINGS.briefNarration,
    discussionTimerSec: cleanTimer,
    dimRoleCard:
      typeof partial?.dimRoleCard === 'boolean'
        ? partial.dimRoleCard
        : DEFAULT_MAFIA_SETTINGS.dimRoleCard,
  }
}

export function buildMafiaRoles(
  playerCount: number,
  custom?: MafiaComposition
): MafiaRole[] {
  const comp = custom ?? recommendedMafiaComposition(playerCount)
  const check = validateMafiaComposition(playerCount, comp)
  if (!check.ok) throw new Error(check.error)

  const roles: MafiaRole[] = []
  for (let i = 0; i < comp.mafia; i++) roles.push('mafia')
  for (let i = 0; i < comp.doctor; i++) roles.push('doctor')
  for (let i = 0; i < comp.detective; i++) roles.push('detective')
  for (let i = 0; i < check.villagers; i++) roles.push('villager')
  return roles
}

export function checkMafiaWinner(
  aliveIds: number[],
  roles: Record<string, MafiaRole>
): 'town' | 'mafia' | null {
  let mafiaAlive = 0
  let townAlive = 0
  for (const id of aliveIds) {
    if (roles[String(id)] === 'mafia') mafiaAlive++
    else townAlive++
  }
  if (mafiaAlive === 0) return 'town'
  if (mafiaAlive >= townAlive) return 'mafia'
  return null
}

export function tallyMafiaVotes(
  votes: Record<string, number | null>,
  aliveIds: number[],
  allowedCandidates?: number[] | null
): {
  counts: Record<string, number>
  skipCount: number
  topCandidates: number[]
  topCount: number
  eliminatedId: number | null
  tied: boolean
} {
  const aliveSet = new Set(aliveIds)
  const candidateSet = allowedCandidates && allowedCandidates.length > 0 ? new Set(allowedCandidates) : null
  const countsMap = new Map<number, number>()
  let skipCount = 0

  for (const [voterStr, target] of Object.entries(votes)) {
    if (!aliveSet.has(Number(voterStr))) continue
    if (target === null) {
      skipCount++
      continue
    }
    if (!aliveSet.has(target)) continue
    if (candidateSet && !candidateSet.has(target)) continue
    countsMap.set(target, (countsMap.get(target) ?? 0) + 1)
  }

  let topCount = 0
  let topCandidates: number[] = []
  for (const [candidate, count] of Array.from(countsMap.entries())) {
    if (count > topCount) {
      topCount = count
      topCandidates = [candidate]
    } else if (count === topCount && count > 0) {
      topCandidates.push(candidate)
    }
  }

  const tied = topCandidates.length > 1
  const eliminatedId = topCount > 0 && !tied ? topCandidates[0] : null
  const counts: Record<string, number> = {}
  for (const [candidate, count] of Array.from(countsMap.entries())) {
    counts[String(candidate)] = count
  }

  return { counts, skipCount, topCandidates, topCount, eliminatedId, tied }
}
