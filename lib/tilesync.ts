export type TileSyncMode = 'rush' | 'echo' | 'hold' | 'duel'
export type TileSyncPhase = 'select' | 'playing' | 'round-result' | 'over'

export type TileIdentity = {
  index: number
  name: string
  symbol: string
  bg: string
  ring: string
  text: string
  freq: number
}

export const TILESYNC_MIN_PLAYERS = 2
export const TILESYNC_MAX_PLAYERS = 16
export const RUSH_DURATION_MS = 60_000
export const RUSH_SLOT_COUNT = 2
export const RUSH_SLOT_GAP_MS = 220
export const COUNTDOWN_MS = 3_000
export const DUEL_TOTAL_ROUNDS = 5
export const HOLD_TOTAL_STAGES = 6
export const ECHO_MAX_LIVES = 3
export const HOLD_MAX_LIVES = 3

export const TILESYNC_IDENTITIES: TileIdentity[] = [
  { index: 0, name: 'Red', symbol: '★', bg: '#ef4444', ring: '#991b1b', text: '#ffffff', freq: 261.63 },
  { index: 1, name: 'Blue', symbol: '▲', bg: '#2563eb', ring: '#1e3a8a', text: '#ffffff', freq: 293.66 },
  { index: 2, name: 'Green', symbol: '●', bg: '#16a34a', ring: '#14532d', text: '#ffffff', freq: 329.63 },
  { index: 3, name: 'Gold', symbol: '◆', bg: '#eab308', ring: '#854d0e', text: '#111827', freq: 349.23 },
  { index: 4, name: 'Purple', symbol: '⬟', bg: '#7c3aed', ring: '#4c1d95', text: '#ffffff', freq: 392.0 },
  { index: 5, name: 'Orange', symbol: '✚', bg: '#ea580c', ring: '#7c2d12', text: '#ffffff', freq: 440.0 },
  { index: 6, name: 'Cyan', symbol: '⬢', bg: '#0891b2', ring: '#164e63', text: '#ffffff', freq: 493.88 },
  { index: 7, name: 'Pink', symbol: '♥', bg: '#db2777', ring: '#831843', text: '#ffffff', freq: 523.25 },
  { index: 8, name: 'Lime', symbol: '⚡', bg: '#65a30d', ring: '#365314', text: '#ffffff', freq: 587.33 },
  { index: 9, name: 'Indigo', symbol: '☾', bg: '#4f46e5', ring: '#312e81', text: '#ffffff', freq: 659.25 },
  { index: 10, name: 'Rose', symbol: '♛', bg: '#e11d48', ring: '#881337', text: '#ffffff', freq: 698.46 },
  { index: 11, name: 'Teal', symbol: '♣', bg: '#0d9488', ring: '#134e4a', text: '#ffffff', freq: 783.99 },
  { index: 12, name: 'Amber', symbol: '☀', bg: '#d97706', ring: '#78350f', text: '#ffffff', freq: 880.0 },
  { index: 13, name: 'Sky', symbol: '♠', bg: '#0284c7', ring: '#0c4a6e', text: '#ffffff', freq: 987.77 },
  { index: 14, name: 'Fuchsia', symbol: '✦', bg: '#c026d3', ring: '#701a75', text: '#ffffff', freq: 1046.5 },
  { index: 15, name: 'Slate', symbol: '⚓', bg: '#334155', ring: '#0f172a', text: '#ffffff', freq: 1174.66 },
]

export const TILESYNC_MODES: Record<
  TileSyncMode,
  { name: string; emoji: string; badge: string; tagline: string; rules: string }
> = {
  rush: {
    name: 'Rush Mode',
    emoji: '⚡',
    badge: '60s Race',
    tagline: 'Race across every phone on the table to tap your own color & icon!',
    rules: 'Tap YOUR color & icon on any phone (+1 pt). Avoid tapping opponents’ colors (they get the point!) and dodge 💀 bombs (-1 pt).',
  },
  echo: {
    name: 'Echo Mode',
    emoji: '🔁',
    badge: 'Co-Op Memory',
    tagline: 'Watch the pulse hop from phone to phone, then tap the exact sequence back.',
    rules: 'Watch the glowing pulse travel across phones on the table, then tap each phone in exact order. Sequence grows every round — 3 team lives!',
  },
  hold: {
    name: 'Hold Mode',
    emoji: '🤝',
    badge: 'Co-Op Rings',
    tagline: 'Press and hold your glowing rings across phones until every ring closes.',
    rules: 'Hold each ring until it fills 100% without lifting early. Later stages add cross-table & 2-hand simultaneous holds across multiple phones!',
  },
  duel: {
    name: 'Duel Mode',
    emoji: '⚔️',
    badge: '5-Round Reflex',
    tagline: 'Wait through the tense pause and tap the instant your screen lights up!',
    rules: 'Don’t flinch during WAIT… or you get a False Start! Fastest valid reaction time (in ms) wins each round across 5 heats.',
  },
}

export type TileSyncAssignment = {
  playerId: number
  guestName: string
  identityIndex: number
}

export type RushTarget = {
  id: number
  phonePlayerId: number
  ownerPlayerId: number
  spawnOffsetMs: number
  durationMs: number
  slot: 0 | 1 // 0 = Left tile, 1 = Right tile
  isHazard?: boolean
}

export type EchoStep = {
  stepIndex: number
  phonePlayerId: number
  litOffsetMs: number
  durationMs: number
}

export type HoldPad = {
  id: string
  phonePlayerId: number
  ownerPlayerId: number
  holdMs: number
  status: 'pending' | 'holding' | 'completed'
}

export type DuelSubmission = {
  playerId: number
  reactionMs: number | null // null = false start
}

export type TileSyncPublic = {
  kind: 'tilesync'
  stateKey: string
  revision?: number
  mode: TileSyncMode
  phase: TileSyncPhase
  round: number
  startAtMs: number
  assignments: TileSyncAssignment[]
  scores: Record<string, number>
  // Rush
  rushDurationMs?: number
  rushTargets?: RushTarget[]
  rushClaimed?: Record<string, { ownerPlayerId: number; isHazard: boolean; delta: number }>
  rushStreaks?: Record<string, number>
  // Echo
  echoSteps?: EchoStep[]
  echoInputStartMs?: number
  echoProgress?: number
  echoLives?: number
  echoBestLength?: number
  // Hold
  holdStage?: number
  holdLives?: number
  holdPads?: HoldPad[]
  // Duel
  duelGoAtMs?: number
  duelSubmissions?: Record<string, DuelSubmission>
  duelLastWinnerId?: number | null
  // Shared status
  lastBanner?: string | null
  coopWon?: boolean
  scoresRecorded?: boolean
}

export function getIdentity(index: number): TileIdentity {
  const safe = ((index % TILESYNC_IDENTITIES.length) + TILESYNC_IDENTITIES.length) % TILESYNC_IDENTITIES.length
  return TILESYNC_IDENTITIES[safe]
}

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildAssignments(players: { id: number; guestName: string }[]): TileSyncAssignment[] {
  if (players.length < TILESYNC_MIN_PLAYERS) {
    throw new Error(`TileSync needs at least ${TILESYNC_MIN_PLAYERS} players.`)
  }
  if (players.length > TILESYNC_MAX_PLAYERS) {
    throw new Error(`TileSync supports at most ${TILESYNC_MAX_PLAYERS} players.`)
  }
  return players.map((p, index) => ({
    playerId: p.id,
    guestName: p.guestName,
    identityIndex: index % TILESYNC_IDENTITIES.length,
  }))
}

export function generateRushSchedule(playerIds: number[], seed: number): RushTarget[] {
  const rng = createSeededRng(seed)
  const targets: RushTarget[] = []
  const count = playerIds.length
  const waveIntervalMs = Math.max(850, 1450 - count * 40)
  const activePerWave = Math.min(count, Math.max(2, Math.ceil(count * 0.85)))
  // Track when each (phone, slot) becomes free so two targets NEVER stack on the same tile
  const slotFreeAt = new Map<string, number>()

  let id = 1
  for (let t = 400; t < RUSH_DURATION_MS - 1800; t += waveIntervalMs) {
    const progress = t / RUSH_DURATION_MS
    const durationMs = Math.round(2500 - progress * 750) // 2.5s -> 1.75s
    const usedPhones = new Set<number>()

    for (let i = 0; i < activePerWave; i++) {
      const phoneIdx = Math.floor(rng() * count)
      const phonePlayerId = playerIds[phoneIdx]
      if (usedPhones.has(phonePlayerId)) continue
      usedPhones.add(phonePlayerId)

      const spawnOffsetMs = t + Math.floor(rng() * 260)
      const freeSlots: (0 | 1)[] = []
      for (const s of [0, 1] as const) {
        const freeAt = slotFreeAt.get(`${phonePlayerId}:${s}`) ?? 0
        if (freeAt <= spawnOffsetMs - RUSH_SLOT_GAP_MS) {
          freeSlots.push(s)
        }
      }
      if (freeSlots.length === 0) continue

      const slot = freeSlots.length === 1 ? freeSlots[0] : freeSlots[Math.floor(rng() * 2)]
      slotFreeAt.set(`${phonePlayerId}:${slot}`, spawnOffsetMs + durationMs)

      const isHazard = progress > 0.15 && rng() < 0.14
      // 75% chance to appear on another player's phone to force reaching across the table!
      let ownerIdx = Math.floor(rng() * count)
      if (count > 1 && ownerIdx === phoneIdx && rng() < 0.75) {
        ownerIdx = (ownerIdx + 1 + Math.floor(rng() * (count - 1))) % count
      }
      targets.push({
        id: id++,
        phonePlayerId,
        ownerPlayerId: playerIds[ownerIdx],
        spawnOffsetMs,
        durationMs,
        slot,
        isHazard: isHazard || undefined,
      })
    }
  }
  return targets
}

export function generateEchoSequence(playerIds: number[], round: number, seed: number): {
  steps: EchoStep[]
  inputStartOffsetMs: number
} {
  const rng = createSeededRng(seed)
  const length = Math.min(18, round + 2) // Round 1 = 3 hops, Round 2 = 4 hops...
  const stepGapMs = Math.max(620, 920 - round * 25)
  const litDurationMs = Math.round(stepGapMs * 0.72)

  const steps: EchoStep[] = []
  let prevIdx = -1
  for (let i = 0; i < length; i++) {
    let idx = Math.floor(rng() * playerIds.length)
    // Prefer hopping to a different phone so the pulse physically travels across the table
    if (playerIds.length > 1 && idx === prevIdx && rng() < 0.8) {
      idx = (idx + 1 + Math.floor(rng() * (playerIds.length - 1))) % playerIds.length
    }
    prevIdx = idx
    steps.push({
      stepIndex: i,
      phonePlayerId: playerIds[idx],
      litOffsetMs: 600 + i * stepGapMs,
      durationMs: litDurationMs,
    })
  }
  const inputStartOffsetMs = 600 + length * stepGapMs + 300
  return { steps, inputStartOffsetMs }
}

export function generateHoldPads(playerIds: number[], stage: number, seed: number): HoldPad[] {
  const rng = createSeededRng(seed)
  const count = playerIds.length
  const holdMs = Math.min(4200, 2200 + stage * 300)
  const pads: HoldPad[] = []

  // Stage 1: everyone holds their own color on their own phone.
  // Stage 2+: colors rotate/shuffle across phones so players reach across the table!
  // Stage 4+: extra pads spawn (up to 2 on some phones) requiring multi-hand coordination!
  const ownerOrder = [...playerIds]
  if (stage >= 2 && count > 1) {
    // Rotate by a non-zero offset so every player reaches to a different phone
    const shift = 1 + Math.floor(rng() * (count - 1))
    for (let i = 0; i < count; i++) {
      ownerOrder[i] = playerIds[(i + shift) % count]
    }
  }

  for (let i = 0; i < count; i++) {
    pads.push({
      id: `s${stage}-p${i}`,
      phonePlayerId: playerIds[i],
      ownerPlayerId: ownerOrder[i],
      holdMs,
      status: 'pending',
    })
  }

  if (stage >= 4) {
    const extraCount = Math.min(count, stage - 3)
    for (let e = 0; e < extraCount; e++) {
      const phoneIdx = (e + Math.floor(rng() * count)) % count
      const ownerIdx = (phoneIdx + 1) % count
      pads.push({
        id: `s${stage}-x${e}`,
        phonePlayerId: playerIds[phoneIdx],
        ownerPlayerId: playerIds[ownerIdx],
        holdMs: holdMs + 400,
        status: 'pending',
      })
    }
  }

  return pads
}

export function generateDuelDelayMs(seed: number): number {
  const rng = createSeededRng(seed)
  return 2400 + Math.floor(rng() * 3800) // 2.4s to 6.2s suspense pause
}

export function evaluateDuelRound(submissions: Record<string, DuelSubmission>): {
  winnerId: number | null
  fastestMs: number | null
  ranked: { playerId: number; reactionMs: number | null }[]
} {
  const list = Object.values(submissions)
  const valid = list
    .filter((s): s is { playerId: number; reactionMs: number } => typeof s.reactionMs === 'number' && s.reactionMs > 0)
    .sort((a, b) => a.reactionMs - b.reactionMs)
  const falseStarts = list.filter(s => s.reactionMs === null)
  const ranked = [...valid, ...falseStarts]
  return {
    winnerId: valid[0]?.playerId ?? null,
    fastestMs: valid[0]?.reactionMs ?? null,
    ranked,
  }
}
