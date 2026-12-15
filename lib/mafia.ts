export type MafiaRole = 'mafia' | 'doctor' | 'detective' | 'villager'

export const ROLE_META: Record<MafiaRole, { label: string; emoji: string; team: 'mafia' | 'town'; summary: string }> = {
  mafia: {
    label: 'Mafia',
    emoji: '🔪',
    team: 'mafia',
    summary: 'Eliminate one townsperson each night and blend in during the day.',
  },
  doctor: {
    label: 'Doctor',
    emoji: '🩺',
    team: 'town',
    summary: 'Each night, choose one player to protect from the Mafia.',
  },
  detective: {
    label: 'Detective',
    emoji: '🔍',
    team: 'town',
    summary: 'Each night, investigate one player to learn if they are Mafia.',
  },
  villager: {
    label: 'Villager',
    emoji: '🏡',
    team: 'town',
    summary: 'Discuss clues each day and vote out the Mafia before they outnumber you.',
  },
}

export function buildMafiaRoles(playerCount: number): MafiaRole[] {
  if (playerCount < 4) throw new Error('Mafia needs at least 4 players.')
  const mafiaCount = playerCount >= 9 ? Math.floor(playerCount / 3) : playerCount >= 6 ? 2 : 1
  const roles: MafiaRole[] = []
  for (let i = 0; i < mafiaCount; i++) roles.push('mafia')
  roles.push('doctor')
  roles.push('detective')
  while (roles.length < playerCount) roles.push('villager')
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
