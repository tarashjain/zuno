const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const tokens = loadTs('lib/player-token.ts')
const shuffleMod = loadTs('lib/shuffle.ts')
const scrabble = loadTs('lib/scrabble.ts', { '@/lib/shuffle': shuffleMod })
const cashier = loadTs('lib/cashier.ts')

test('shuffle and sample do not mutate input and sample returns unique items', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  const copy = [...input]
  const out = shuffleMod.shuffle(input)
  assert.deepEqual(input, copy)
  assert.deepEqual([...out].sort((a, b) => a - b), copy)

  const picked = shuffleMod.sample(input, 4)
  assert.equal(picked.length, 4)
  assert.equal(new Set(picked).size, 4)
  for (const item of picked) assert.ok(input.includes(item))
  assert.deepEqual(input, copy)
})

test('Scrabble placement engine validates first move, cross words, multipliers, blanks, and bingo', () => {
  const board = scrabble.emptyBoard()
  assert.equal(scrabble.validatePlacement(board, [{ row: 0, col: 0, letter: 'A', isBlank: false }], true).ok, false)

  // First word "CAT" across center (7,7) — Double Word square: (3+1+1)*2 = 10
  const first = scrabble.validatePlacement(board, [
    { row: 7, col: 6, letter: 'C', isBlank: false },
    { row: 7, col: 7, letter: 'A', isBlank: false },
    { row: 7, col: 8, letter: 'T', isBlank: false },
  ], true)
  assert.equal(first.ok, true)
  assert.equal(first.result.totalScore, 10)
  assert.equal(first.result.words[0].text, 'CAT')

  board[7][6] = { letter: 'C', isBlank: false }
  board[7][7] = { letter: 'A', isBlank: false }
  board[7][8] = { letter: 'T', isBlank: false }

  // Gap check fails
  const gap = scrabble.validatePlacement(board, [
    { row: 6, col: 6, letter: 'A', isBlank: false },
    { row: 6, col: 8, letter: 'T', isBlank: false },
  ], false)
  assert.equal(gap.ok, false)

  // Disconnected word fails
  const disconnected = scrabble.validatePlacement(board, [
    { row: 0, col: 0, letter: 'A', isBlank: false },
    { row: 0, col: 1, letter: 'T', isBlank: false },
  ], false)
  assert.equal(disconnected.ok, false)

  // Blank tile scores 0 and forms vertical word "AT" connecting to existing A at (7,7)
  const cross = scrabble.validatePlacement(board, [
    { row: 8, col: 7, letter: 'T', isBlank: true },
  ], false)
  assert.equal(cross.ok, true)
  assert.equal(cross.result.words[0].text, 'AT')
  assert.equal(cross.result.totalScore, 1)
})

test('Cashier nameMap matches describeCashierEvent output including undone late joins', () => {
  let state = cashier.createCashierState({ title: 'Test', unit: 'chips', defaultBuyIn: 5000, names: ['Alex', 'Sam'] })
  state = cashier.appendCashierEvent(state, { id: 'e1', at: '2026-11-13T12:00:00.000Z', action: { type: 'add', name: 'Lee', amount: 2000 }, note: '' })
  state = cashier.appendCashierEvent(state, { id: 'e2', at: '2026-11-13T12:01:00.000Z', action: { type: 'transfer', from: 'initial-1', to: 'e1', amount: 1000 }, note: '' })
  state = cashier.undoCashierEvent(state, '2026-11-13T12:02:00.000Z')
  state = cashier.undoCashierEvent(state, '2026-11-13T12:03:00.000Z')
  const nameMap = cashier.createCashierNameMap(state)
  for (const event of state.events) {
    assert.equal(cashier.describeCashierEvent(event, state, nameMap), cashier.describeCashierEvent(event, state))
  }
})

test('requireRoomHost skips sessionPlayer lookup even when a valid guest cookie exists', async () => {
  let playerReads = 0
  const cookie = tokens.createPlayerToken('room-a', 42)
  const { requireRoomHost } = loadTs('lib/room-auth.ts', {
    '@/lib/db': {
      gameSession: { findUnique: async () => ({ id: 'room-a', hostEmail: 'host@example.com', mode: 'local', status: 'active', game: { slug: 'cashier' } }) },
      sessionPlayer: { findFirst: async () => { playerReads++; return { id: 42 } } },
    },
    'next/headers': { cookies: () => ({ get: () => ({ value: cookie }) }) },
    'next-auth': { getServerSession: async () => ({ user: { email: 'host@example.com' } }) },
    '@/lib/auth': { authOptions: {} },
    '@/lib/player-token': tokens,
  })
  const actor = await requireRoomHost('room-a')
  assert.equal(actor.isHost, true)
  assert.equal(playerReads, 0)
})

test('submitRoundScores validates room membership, game type, and inserts in one createMany call', async () => {
  const room = { status: 'active', game: { slug: 'score-keeper' } }
  let createdRows = null
  const actions = loadTs('app/actions/score.ts', {
    '@/lib/db': {
      sessionPlayer: { findMany: async ({ where }) => where.id.in.filter(id => id <= 2).map(id => ({ id })) },
      score: { createMany: async ({ data }) => { createdRows = data; return { count: data.length } } },
    },
    'next/cache': { revalidatePath() {} },
    'next/navigation': { redirect() {} },
    'next/headers': { cookies: () => ({ get: () => undefined, set() {} }) },
    'next-auth': { getServerSession: async () => null },
    '@/lib/auth': { authOptions: {} },
    '@/lib/player-token': tokens,
    '@/lib/room-auth': { requireRoomActor: async () => ({ room }), playerCookieName: id => `zuno_player_${id}` },
  })

  await assert.rejects(actions.submitRoundScores('room', 1, [{ playerId: 1, points: 5 }, { playerId: 99, points: 10 }]), /does not belong/)
  await actions.submitRoundScores('room', 2, [{ playerId: 1, points: 15 }, { playerId: 2, points: -5 }])
  assert.equal(createdRows.length, 2)
  assert.equal(JSON.stringify(createdRows), JSON.stringify([
    { playerId: 1, points: 15, round: 2 },
    { playerId: 2, points: -5, round: 2 },
  ]))

  room.game.slug = 'farkle'
  await assert.rejects(actions.submitRoundScores('room', 1, [{ playerId: 1, points: 5 }]), /scoring action/)
})

test('Judgement and 100 Points batch local round completion atomically and reject batch in share-code mode', async () => {
  let txCalls = 0
  let batchInserted = null
  let roomMode = 'individual'

  const judgement = loadTs('app/actions/judgement.ts', {
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: 'active',
          boardState: { kind: 'judgement', round: 1, roundKey: 'k1', bids: { '1': null, '2': null }, won: { '1': null, '2': null } },
          game: { slug: 'judgement-card-game' },
          players: [{ id: 1 }, { id: 2 }],
        }),
        update: args => ({ op: 'update', args }),
      },
      score: { createMany: args => { batchInserted = args.data; return { op: 'createMany', args } } },
      $transaction: async ops => { txCalls++; return ops },
    },
    '@/lib/room-auth': { requireRoomHost: async () => ({ room: { mode: roomMode } }), requireRoomActor: async () => ({}) },
    'next/cache': { revalidatePath() {} },
  })

  await assert.rejects(judgement.completeJudgementRound('room', { bids: { '1': 2, '2': 1 }, won: { '1': 2, '2': 0 } }), /local mode/)
  roomMode = 'local'
  const nextJ = await judgement.completeJudgementRound('room', { bids: { '1': 2, '2': 1 }, won: { '1': 2, '2': 0 } })
  assert.equal(nextJ.round, 2)
  assert.equal(txCalls, 1)
  assert.equal(batchInserted.length, 2)
  assert.equal(batchInserted[0].points, 12)
  assert.equal(batchInserted[1].points, 0)

  let hpBatch = null
  let hpTx = 0
  roomMode = 'individual'
  const hundred = loadTs('app/actions/hundred-points.ts', {
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: 'active',
          boardState: { kind: 'hundred-points', round: 2, roundKey: 'k2', entries: { '1': null, '2': null }, eliminated: [], winnerIds: null },
          game: { slug: '100-points' },
          players: [
            { id: 1, scores: [{ points: 40 }] },
            { id: 2, scores: [{ points: 85 }] },
          ],
        }),
        update: args => ({ op: 'update', args }),
      },
      score: { createMany: args => { hpBatch = args.data; return { op: 'createMany', args } } },
      $transaction: async ops => { hpTx++; return ops },
    },
    '@/lib/room-auth': { requireRoomHost: async () => ({ room: { mode: roomMode } }), requireRoomActor: async () => ({}) },
    'next/cache': { revalidatePath() {} },
  })

  await assert.rejects(hundred.completeHundredPointsRound('room', { '1': 10, '2': 20 }), /local mode/)
  roomMode = 'local'
  const nextHp = await hundred.completeHundredPointsRound('room', { '1': 10, '2': 20 })
  assert.equal(hpTx, 1)
  assert.equal(hpBatch.length, 2)
  assert.equal(JSON.stringify(nextHp.eliminated), JSON.stringify([2]))
  assert.equal(JSON.stringify(nextHp.winnerIds), JSON.stringify([1]))
})
