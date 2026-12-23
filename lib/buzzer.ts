export const BUZZER_MIN_PLAYERS = 2
export const BUZZER_MAX_PLAYERS = 40
export const BUZZER_MIN_TEAMS = 2
export const BUZZER_MAX_TEAMS = 10
export const BUZZER_MAX_QUEUE = 5

export type BuzzerPhase = 'setup' | 'locked' | 'open' | 'buzzed' | 'over'
export type BuzzerQueueMode = 'queue' | 'first-only'

export type TeamPalette = {
  index: number
  label: string
  bg: string
  border: string
  text: string
  lightBg: string
}

export const BUZZER_TEAM_PALETTES: TeamPalette[] = [
  { index: 0, label: 'Red', bg: '#ef4444', border: '#b91c1c', text: '#ffffff', lightBg: '#fef2f2' },
  { index: 1, label: 'Blue', bg: '#2563eb', border: '#1d4ed8', text: '#ffffff', lightBg: '#eff6ff' },
  { index: 2, label: 'Green', bg: '#16a34a', border: '#15803d', text: '#ffffff', lightBg: '#f0fdf4' },
  { index: 3, label: 'Gold', bg: '#eab308', border: '#a16207', text: '#111827', lightBg: '#fefce8' },
  { index: 4, label: 'Purple', bg: '#7c3aed', border: '#5b21b6', text: '#ffffff', lightBg: '#f5f3ff' },
  { index: 5, label: 'Orange', bg: '#ea580c', border: '#c2410c', text: '#ffffff', lightBg: '#fff7ed' },
  { index: 6, label: 'Cyan', bg: '#0891b2', border: '#0e7490', text: '#ffffff', lightBg: '#ecfeff' },
  { index: 7, label: 'Pink', bg: '#db2777', border: '#9d174d', text: '#ffffff', lightBg: '#fdf2f8' },
  { index: 8, label: 'Teal', bg: '#0d9488', border: '#115e59', text: '#ffffff', lightBg: '#f0fdfa' },
  { index: 9, label: 'Indigo', bg: '#4f46e5', border: '#3730a3', text: '#ffffff', lightBg: '#eef2ff' },
]

export type BuzzerTeam = {
  id: string
  name: string
  colorIndex: number
  score: number
}

export type BuzzerSettings = {
  pointsPerCorrect: number
  wrongPenalty: number
  teamLockoutOnWrong: boolean
  queueMode: BuzzerQueueMode
  allowPlayerTeamPick: boolean
}

export const DEFAULT_BUZZER_SETTINGS: BuzzerSettings = {
  pointsPerCorrect: 10,
  wrongPenalty: 0,
  teamLockoutOnWrong: true,
  queueMode: 'queue',
  allowPlayerTeamPick: true,
}

export type BuzzerQueueEntry = {
  playerId: number
  guestName: string
  teamId: string
  reactionMs: number
  serverReceivedMs: number
}

export type BuzzerPublic = {
  kind: 'buzzer'
  revision?: number
  stateKey: string
  phase: BuzzerPhase
  questionNumber: number
  openedAtMs: number | null
  teams: BuzzerTeam[]
  playerTeams: Record<string, string> // playerId -> teamId
  playerScores: Record<string, number>
  queue: BuzzerQueueEntry[]
  lockedOutTeamIds: string[]
  settings: BuzzerSettings
  lastBanner: string | null
  canUndo: boolean
  scoresRecorded: boolean
}

export function getTeamPalette(colorIndex: number): TeamPalette {
  const safe =
    ((colorIndex % BUZZER_TEAM_PALETTES.length) + BUZZER_TEAM_PALETTES.length) %
    BUZZER_TEAM_PALETTES.length
  return BUZZER_TEAM_PALETTES[safe]
}

export function normalizeTeamCount(raw: number): number {
  if (!Number.isInteger(raw) || raw < BUZZER_MIN_TEAMS || raw > BUZZER_MAX_TEAMS) {
    throw new Error(`Team count must be between ${BUZZER_MIN_TEAMS} and ${BUZZER_MAX_TEAMS}.`)
  }
  return raw
}

export function normalizeBuzzerSettings(partial?: Partial<BuzzerSettings> | null): BuzzerSettings {
  const pts = partial?.pointsPerCorrect
  const pen = partial?.wrongPenalty
  return {
    pointsPerCorrect:
      typeof pts === 'number' && [1, 5, 10, 25, 50, 100].includes(pts)
        ? pts
        : DEFAULT_BUZZER_SETTINGS.pointsPerCorrect,
    wrongPenalty:
      typeof pen === 'number' && [0, 5, 10, 25].includes(pen)
        ? pen
        : DEFAULT_BUZZER_SETTINGS.wrongPenalty,
    teamLockoutOnWrong:
      typeof partial?.teamLockoutOnWrong === 'boolean'
        ? partial.teamLockoutOnWrong
        : DEFAULT_BUZZER_SETTINGS.teamLockoutOnWrong,
    queueMode: partial?.queueMode === 'first-only' ? 'first-only' : 'queue',
    allowPlayerTeamPick:
      typeof partial?.allowPlayerTeamPick === 'boolean'
        ? partial.allowPlayerTeamPick
        : DEFAULT_BUZZER_SETTINGS.allowPlayerTeamPick,
  }
}

export function buildBuzzerTeams(
  teamCount: number,
  existingTeams: BuzzerTeam[] = [],
  customNames?: Record<string, string>
): BuzzerTeam[] {
  const count = normalizeTeamCount(teamCount)
  const teams: BuzzerTeam[] = []
  for (let i = 0; i < count; i++) {
    const id = `team-${i + 1}`
    const prev = existingTeams.find(t => t.id === id)
    const rawCustom = customNames?.[id]
    const cleanName =
      typeof rawCustom === 'string' && rawCustom.trim()
        ? rawCustom.trim().slice(0, 28)
        : (prev?.name ?? `Team ${i + 1}`)
    teams.push({
      id,
      name: cleanName,
      colorIndex: i % BUZZER_TEAM_PALETTES.length,
      score: prev?.score ?? 0,
    })
  }
  return teams
}

export function autoAssignBuzzerTeams(
  playerIds: number[],
  teams: BuzzerTeam[],
  existingAssignments: Record<string, string> = {},
  onlyUnassigned = false
): Record<string, string> {
  if (teams.length < BUZZER_MIN_TEAMS) {
    throw new Error(`At least ${BUZZER_MIN_TEAMS} teams are required.`)
  }
  const validTeamIds = new Set(teams.map(t => t.id))
  const next: Record<string, string> = {}
  const counts = new Map<string, number>(teams.map(t => [t.id, 0]))

  if (onlyUnassigned) {
    for (const pid of playerIds) {
      const existing = existingAssignments[String(pid)]
      if (existing && validTeamIds.has(existing)) {
        next[String(pid)] = existing
        counts.set(existing, (counts.get(existing) ?? 0) + 1)
      }
    }
  }

  for (const pid of playerIds) {
    if (next[String(pid)]) continue
    // Assign to whichever team currently has the fewest players
    let bestTeam = teams[0].id
    let bestCount = counts.get(bestTeam) ?? 0
    for (const team of teams) {
      const c = counts.get(team.id) ?? 0
      if (c < bestCount) {
        bestTeam = team.id
        bestCount = c
      }
    }
    next[String(pid)] = bestTeam
    counts.set(bestTeam, bestCount + 1)
  }

  return next
}

export function insertBuzzOrdered(
  queue: BuzzerQueueEntry[],
  entry: BuzzerQueueEntry,
  queueMode: BuzzerQueueMode
): BuzzerQueueEntry[] {
  if (queueMode === 'first-only' && queue.length >= 1) {
    return queue
  }
  if (queue.some(q => q.playerId === entry.playerId || q.teamId === entry.teamId)) {
    return queue
  }
  const combined = [...queue, entry]
    .sort((a, b) => {
      if (a.reactionMs !== b.reactionMs) return a.reactionMs - b.reactionMs
      return a.serverReceivedMs - b.serverReceivedMs
    })
    .slice(0, BUZZER_MAX_QUEUE)

  if (!combined.some(q => q.playerId === entry.playerId)) {
    return queue
  }
  return combined
}

export function clampReactionMs(
  clientReactionMs: number | null | undefined,
  openedAtMs: number,
  serverNowMs: number
): number {
  const serverElapsed = Math.max(1, serverNowMs - openedAtMs)
  if (typeof clientReactionMs !== 'number' || !Number.isFinite(clientReactionMs) || clientReactionMs < 1) {
    return serverElapsed
  }
  const rounded = Math.round(clientReactionMs)
  // Keep clock-compensated tolerance tight (±250ms) so clients cannot spoof large timing advantages
  const minAllowed = Math.max(1, serverElapsed - 250)
  const maxAllowed = serverElapsed + 250
  return Math.max(minAllowed, Math.min(maxAllowed, rounded))
}
