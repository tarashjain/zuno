export const BANK = 'bank'
const MAX_AMOUNT = 100_000_000_000

export type CashierAction =
  | { type: 'add'; name: string; amount: number }
  | { type: 'buy-in'; playerId: string; amount: number }
  | { type: 'transfer'; from: string; to: string; amount: number }
  | { type: 'remove'; playerId: string; to: string }
  | { type: 'cash-out'; playerId: string; amount: number }

export type CashierEvent = { id: string; at: string; action: CashierAction; note: string; undoneAt?: string }
export type CashierState = {
  kind: 'cashier'; revision: number; title: string; unit: string; defaultBuyIn: number
  initialPlayers: { id: string; name: string }[]; events: CashierEvent[]
}
export type CashierPlayer = { id: string; name: string; buyIn: number; cashOut: number; status: 'playing' | 'settled' | 'removed' }
export type CashierLedger = { players: CashierPlayer[]; bankBuyIn: number; collected: number; paid: number; available: number }

export function parseAmount(value: string): number {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,2})?$/.test(value.trim())) throw new Error('Enter an amount with up to two decimal places.')
  const [whole, fraction = ''] = value.trim().split('.')
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  checkAmount(amount, true)
  return amount
}

export function formatAmount(amount: number) {
  return (amount / 100).toLocaleString('en-US', { minimumFractionDigits: amount % 100 ? 2 : 0, maximumFractionDigits: 2 })
}

function checkAmount(value: number, allowZero = false) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > MAX_AMOUNT) {
    throw new Error(`Enter ${allowZero ? 'a non-negative' : 'a positive'} amount up to 1,000,000,000.`)
  }
}

function cleanName(value: string) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 40) throw new Error('Player names must contain 1–40 characters.')
  return value.trim()
}

export function createCashierState(input: { title: string; unit: string; defaultBuyIn: number; names: string[] }): CashierState {
  checkAmount(input.defaultBuyIn)
  if (typeof input.title !== 'string' || !input.title.trim() || input.title.trim().length > 60) throw new Error('Give the table a name of up to 60 characters.')
  if (typeof input.unit !== 'string' || !input.unit.trim() || input.unit.trim().length > 8) throw new Error('Choose a unit label of up to 8 characters.')
  if (!Array.isArray(input.names) || input.names.length < 1 || input.names.length > 20) throw new Error('Start with 1–20 players.')
  const names = input.names.map(cleanName)
  if (new Set(names.map(name => name.toLowerCase())).size !== names.length) throw new Error('Use a different name for each player.')
  return {
    kind: 'cashier', revision: 0, title: input.title.trim(), unit: input.unit.trim(), defaultBuyIn: input.defaultBuyIn,
    initialPlayers: names.map((name, index) => ({ id: `initial-${index + 1}`, name })), events: [],
  }
}

type ReplayIndex = {
  byId: Map<string, CashierPlayer>
  names: Set<string>
}

function activePlayer(byId: Map<string, CashierPlayer>, id: string) {
  const player = byId.get(id)
  if (!player || player.status !== 'playing') throw new Error('Choose a player who is still at the table.')
  return player
}

function transfer(ledger: CashierLedger, byId: Map<string, CashierPlayer>, from: string, to: string, amount: number) {
  if (from === to) throw new Error('Choose a different recipient.')
  const source = from === BANK ? null : activePlayer(byId, from)
  const target = to === BANK ? null : activePlayer(byId, to)
  if (amount > (source ? source.buyIn : ledger.bankBuyIn)) throw new Error('The transfer exceeds the recorded buy-in balance.')
  if (source) source.buyIn -= amount
  else ledger.bankBuyIn -= amount
  if (target) target.buyIn += amount
  else ledger.bankBuyIn += amount
}

function apply(ledger: CashierLedger, index: ReplayIndex, event: CashierEvent) {
  const action = event.action
  if (!action || typeof action !== 'object') throw new Error('Invalid table action.')
  switch (action.type) {
    case 'add': {
      const name = cleanName(action.name)
      const lower = name.toLowerCase()
      checkAmount(action.amount, true)
      if (index.names.has(lower)) throw new Error('That name is already recorded. Use a different name.')
      const player: CashierPlayer = { id: event.id, name, buyIn: action.amount, cashOut: 0, status: 'playing' }
      ledger.players.push(player)
      index.byId.set(player.id, player)
      index.names.add(lower)
      ledger.collected += action.amount
      ledger.available += action.amount
      break
    }
    case 'buy-in':
      checkAmount(action.amount)
      activePlayer(index.byId, action.playerId).buyIn += action.amount
      ledger.collected += action.amount
      ledger.available += action.amount
      break
    case 'transfer':
      checkAmount(action.amount)
      transfer(ledger, index.byId, action.from, action.to, action.amount)
      break
    case 'remove': {
      const player = activePlayer(index.byId, action.playerId)
      transfer(ledger, index.byId, player.id, action.to, player.buyIn)
      player.status = 'removed'
      break
    }
    case 'cash-out': {
      checkAmount(action.amount, true)
      const player = activePlayer(index.byId, action.playerId)
      if (action.amount > ledger.available) throw new Error('The cash-out exceeds the bank available. Check the amount or missing buy-ins.')
      player.cashOut = action.amount
      player.status = 'settled'
      ledger.paid += action.amount
      ledger.available -= action.amount
      break
    }
    default: throw new Error('Unknown table action.')
  }
  if (!Number.isSafeInteger(ledger.collected) || ledger.collected > MAX_AMOUNT * 100) throw new Error('This table has reached its amount limit.')
}

function buildLedgerWithIndex(state: CashierState): { ledger: CashierLedger; index: ReplayIndex } {
  const collected = state.initialPlayers.length * state.defaultBuyIn
  const players: CashierPlayer[] = state.initialPlayers.map(player => ({ ...player, buyIn: state.defaultBuyIn, cashOut: 0, status: 'playing' }))
  const index: ReplayIndex = {
    byId: new Map(players.map(player => [player.id, player])),
    names: new Set(players.map(player => player.name.toLowerCase())),
  }
  const ledger: CashierLedger = {
    players,
    bankBuyIn: 0, collected, paid: 0, available: collected,
  }
  for (const event of state.events) if (!event.undoneAt) apply(ledger, index, event)
  return { ledger, index }
}

export function cashierLedger(state: CashierState): CashierLedger {
  return buildLedgerWithIndex(state).ledger
}

export function appendCashierEvent(state: CashierState, event: CashierEvent): CashierState {
  if (typeof event.id !== 'string' || !event.id || event.id === BANK || state.initialPlayers.some(player => player.id === event.id) || state.events.some(item => item.id === event.id)) throw new Error('Invalid or repeated transaction.')
  if (typeof event.note !== 'string' || event.note.length > 200) throw new Error('Keep notes under 200 characters.')
  const { ledger, index } = buildLedgerWithIndex(state)
  apply(ledger, index, event)
  return { ...state, revision: state.revision + 1, events: [...state.events, event] }
}

export function undoCashierEvent(state: CashierState, at: string): CashierState {
  let targetIndex = -1
  for (let i = state.events.length - 1; i >= 0; i--) {
    if (!state.events[i].undoneAt) { targetIndex = i; break }
  }
  if (targetIndex === -1) throw new Error('There is nothing to undo yet.')
  const events = state.events.slice()
  events[targetIndex] = { ...events[targetIndex], undoneAt: at }
  return { ...state, revision: state.revision + 1, events }
}

export function createCashierNameMap(state: CashierState): Map<string, string> {
  const names = new Map<string, string>()
  for (const player of state.initialPlayers) names.set(player.id, player.name)
  for (const item of state.events) {
    if (item.action.type === 'add') names.set(item.id, item.action.name)
  }
  return names
}

export function describeCashierEvent(event: CashierEvent, state: CashierState, nameMap?: Map<string, string>) {
  const unit = state.unit
  const name = (id: string) => {
    if (id === BANK) return 'bank'
    if (nameMap) return nameMap.get(id) ?? 'player'
    const initial = state.initialPlayers.find(player => player.id === id)
    if (initial) return initial.name
    const joined = state.events.find(item => item.id === id)?.action
    return joined?.type === 'add' ? joined.name : 'player'
  }
  const action = event.action
  switch (action.type) {
    case 'add': return `${action.name} joined · ${formatAmount(action.amount)} ${unit}`
    case 'buy-in': return `${name(action.playerId)} bought in · ${formatAmount(action.amount)} ${unit}`
    case 'transfer': return `${name(action.from)} → ${name(action.to)} · ${formatAmount(action.amount)} ${unit}`
    case 'remove': return `${name(action.playerId)} removed · buy-ins transferred to ${name(action.to)}`
    case 'cash-out': return `${name(action.playerId)} cashed out · ${formatAmount(action.amount)} ${unit}`
  }
}
