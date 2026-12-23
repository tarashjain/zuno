export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 20

export type PlayerInput = {
  id: number
  name: string
}

export type TurnOrderEntry = {
  id: number
  name: string
  skipped: boolean
}

export type TurnOrderState = {
  entries: TurnOrderEntry[]
  activeIndex: number
  round: number
}

export type RandomIntFn = (maxExclusive: number) => number

export function cryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0
  const maxUint32 = 0x100000000
  const limit = maxUint32 - (maxUint32 % maxExclusive)
  const buffer = new Uint32Array(1)
  while (true) {
    globalThis.crypto.getRandomValues(buffer)
    if (buffer[0] < limit) {
      return buffer[0] % maxExclusive
    }
  }
}

export function shuffleOrder(
  players: PlayerInput[],
  getRandomInt: RandomIntFn = cryptoRandomInt
): TurnOrderState {
  const entries: TurnOrderEntry[] = players.map(player => ({
    id: player.id,
    name: player.name.trim(),
    skipped: false,
  }))

  for (let i = entries.length - 1; i > 0; i--) {
    const j = getRandomInt(i + 1)
    ;[entries[i], entries[j]] = [entries[j], entries[i]]
  }

  return {
    entries,
    activeIndex: 0,
    round: 1,
  }
}

export function syncEntryNames(state: TurnOrderState, players: PlayerInput[]): TurnOrderState {
  const namesById = new Map(players.map(player => [player.id, player.name.trim()]))
  let changed = false
  const entries = state.entries.map(entry => {
    const nextName = namesById.get(entry.id)
    if (nextName && nextName !== entry.name) {
      changed = true
      return { ...entry, name: nextName }
    }
    return entry
  })
  return changed ? { ...state, entries } : state
}

export function countActivePlayers(entries: TurnOrderEntry[]): number {
  return entries.reduce((count, entry) => count + (entry.skipped ? 0 : 1), 0)
}

export function canGoPrevious(state: TurnOrderState): boolean {
  if (countActivePlayers(state.entries) === 0) return false
  if (state.round > 1) return true
  for (let i = state.activeIndex - 1; i >= 0; i--) {
    if (!state.entries[i].skipped) return true
  }
  return false
}

export function getNextActiveIndex(entries: TurnOrderEntry[], activeIndex: number): number | null {
  const n = entries.length
  if (n === 0 || countActivePlayers(entries) < 2) return null
  for (let offset = 1; offset < n; offset++) {
    const idx = (activeIndex + offset) % n
    if (!entries[idx].skipped) return idx
  }
  return null
}

export function advanceTurn(state: TurnOrderState, delta: 1 | -1): TurnOrderState {
  const n = state.entries.length
  if (n === 0 || countActivePlayers(state.entries) === 0) return state
  if (delta === -1 && !canGoPrevious(state)) return state

  for (let offset = 1; offset <= n; offset++) {
    const idx = (state.activeIndex + delta * offset + n) % n
    if (!state.entries[idx].skipped) {
      let round = state.round
      if (delta === 1 && idx <= state.activeIndex) {
        round += 1
      } else if (delta === -1 && idx >= state.activeIndex) {
        round = Math.max(1, round - 1)
      }
      return {
        ...state,
        activeIndex: idx,
        round,
      }
    }
  }

  return state
}

export function moveEntry(state: TurnOrderState, index: number, direction: -1 | 1): TurnOrderState {
  const target = index + direction
  if (index < 0 || index >= state.entries.length || target < 0 || target >= state.entries.length) {
    return state
  }

  const entries = [...state.entries]
  ;[entries[index], entries[target]] = [entries[target], entries[index]]

  let activeIndex = state.activeIndex
  if (activeIndex === index) {
    activeIndex = target
  } else if (activeIndex === target) {
    activeIndex = index
  }

  return {
    ...state,
    entries,
    activeIndex,
  }
}

export function reverseOrder(state: TurnOrderState): TurnOrderState {
  if (state.entries.length <= 1) return state
  const entries = [...state.entries].reverse()

  // Before any turn has advanced in Round 1, reversing starts from the new #1 non-skipped player.
  if (state.round === 1 && state.activeIndex === 0) {
    const firstActive = entries.findIndex(entry => !entry.skipped)
    return {
      ...state,
      entries,
      activeIndex: firstActive >= 0 ? firstActive : 0,
    }
  }

  return {
    ...state,
    entries,
    activeIndex: entries.length - 1 - state.activeIndex,
  }
}

export function toggleSkip(state: TurnOrderState, index: number): TurnOrderState {
  if (index < 0 || index >= state.entries.length) return state

  const hadNoActive = countActivePlayers(state.entries) === 0
  const entries = state.entries.map((entry, idx) =>
    idx === index ? { ...entry, skipped: !entry.skipped } : entry
  )

  if (hadNoActive && !entries[index].skipped) {
    return {
      ...state,
      entries,
      activeIndex: index,
    }
  }

  if (index === state.activeIndex && entries[index].skipped) {
    const n = entries.length
    for (let offset = 1; offset < n; offset++) {
      const idx = (state.activeIndex + offset) % n
      if (!entries[idx].skipped) {
        return {
          ...state,
          entries,
          activeIndex: idx,
          round: idx <= state.activeIndex ? state.round + 1 : state.round,
        }
      }
    }
  }

  return {
    ...state,
    entries,
  }
}
