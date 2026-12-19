const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const tileSyncLib = loadTs('lib/tilesync.ts')

test('TileSync engine has 16 unique identities, validates player count, and generates deterministic schedules', () => {
  assert.equal(tileSyncLib.TILESYNC_IDENTITIES.length, 16)
  const symbols = new Set(tileSyncLib.TILESYNC_IDENTITIES.map(i => i.symbol))
  assert.equal(symbols.size, 16)

  assert.throws(() => tileSyncLib.buildAssignments([{ id: 1, guestName: 'Solo' }]), /at least 2/)
  const seventeen = Array.from({ length: 17 }, (_, i) => ({ id: i + 1, guestName: `P${i + 1}` }))
  assert.throws(() => tileSyncLib.buildAssignments(seventeen), /at most 16/)

  const rushA = tileSyncLib.generateRushSchedule([1, 2, 3], 4242)
  const rushB = tileSyncLib.generateRushSchedule([1, 2, 3], 4242)
  assert.ok(rushA.length >= 20)
  assert.equal(JSON.stringify(rushA), JSON.stringify(rushB))

  // Rush Mode uses strictly 2 slots (0 & 1) and never overlaps targets on the same (phone, slot)
  const byPhoneSlot = new Map()
  for (const t of rushA) {
    assert.ok(t.slot === 0 || t.slot === 1, `unexpected slot ${t.slot}`)
    const key = `${t.phonePlayerId}:${t.slot}`
    const list = byPhoneSlot.get(key) ?? []
    list.push(t)
    byPhoneSlot.set(key, list)
  }
  for (const [, list] of byPhoneSlot) {
    list.sort((a, b) => a.spawnOffsetMs - b.spawnOffsetMs)
    for (let i = 1; i < list.length; i++) {
      const prevEnd = list[i - 1].spawnOffsetMs + list[i - 1].durationMs
      assert.ok(
        list[i].spawnOffsetMs >= prevEnd + tileSyncLib.RUSH_SLOT_GAP_MS,
        'overlapping targets on same phone slot'
      )
    }
  }

  const echo = tileSyncLib.generateEchoSequence([1, 2, 3], 1, 99)
  assert.equal(echo.steps.length, 3)
  assert.ok(echo.inputStartOffsetMs > echo.steps[2].litOffsetMs)

  const stage1Pads = tileSyncLib.generateHoldPads([1, 2, 3], 1, 10)
  assert.equal(stage1Pads.length, 3)
  const stage5Pads = tileSyncLib.generateHoldPads([1, 2, 3], 5, 10)
  assert.ok(stage5Pads.length > 3)

  const duelEval = tileSyncLib.evaluateDuelRound({
    '1': { playerId: 1, reactionMs: null },
    '2': { playerId: 2, reactionMs: 312 },
    '3': { playerId: 3, reactionMs: 229 },
  })
  assert.equal(duelEval.winnerId, 3)
  assert.equal(duelEval.fastestMs, 229)
  assert.equal(duelEval.ranked[2].reactionMs, null)
})

function makeTileSyncHarness(mode = 'individual') {
  const store = {
    mode,
    boardState: null,
    scoresCreated: null,
    players: [
      { id: 1, guestName: 'Alice' },
      { id: 2, guestName: 'Bob' },
      { id: 3, guestName: 'Cara' },
    ],
    actor: { playerId: 1, isHost: true, room: { status: 'active', mode, game: { slug: 'tilesync' } } },
  }

  const actions = loadTs('app/actions/tilesync.ts', {
    '@/lib/tilesync': tileSyncLib,
    '@/lib/room-auth': {
      requireRoomHost: async () => store.actor,
      requireRoomActor: async () => store.actor,
    },
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: 'active',
          mode: store.mode,
          boardState: store.boardState,
          game: { slug: 'tilesync' },
          players: store.players,
        }),
        update: async ({ data }) => {
          store.boardState = data.boardState
          return { id: 'room' }
        },
        updateMany: async ({ where, data }) => {
          if (where?.boardState?.equals !== undefined) {
            if (JSON.stringify(store.boardState) !== JSON.stringify(where.boardState.equals)) {
              return { count: 0 }
            }
          }
          store.boardState = data.boardState
          return { count: 1 }
        },
      },
      score: {
        createMany: async ({ data }) => {
          store.scoresCreated = data
          return { count: data.length }
        },
      },
      $transaction: async ops => Promise.all(ops),
    },
  })

  return { store, actions }
}

test('TileSync enforces Share Code only and runs Rush, Echo, Hold, and Duel flows end-to-end', async () => {
  // 1. Local mode is rejected
  const localHarness = makeTileSyncHarness('local')
  await assert.rejects(localHarness.actions.startTileSyncMatch('room', 'rush'), /Share Code/)

  // 2. Rush Mode: flat +1 per color tap, -1 on bomb, prevents double-claim, CAS retry preserves concurrent taps
  const rushH = makeTileSyncHarness('individual')
  const rushState = await rushH.actions.startTileSyncMatch('room', 'rush')
  assert.equal(rushState.mode, 'rush')
  assert.equal(rushState.phase, 'playing')
  const normalTargets = rushState.rushTargets.filter(t => !t.isHazard)
  const firstNormal = normalTargets[0]
  const secondNormal = normalTargets.find(t => t.id !== firstNormal.id)
  const firstHazard = rushState.rushTargets.find(t => t.isHazard)
  assert.ok(firstNormal && secondNormal && firstHazard)

  rushH.store.actor = { playerId: firstNormal.phonePlayerId, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
  const afterClaim = await rushH.actions.claimRushTarget('room', firstNormal.id)
  assert.equal(afterClaim.scores[String(firstNormal.ownerPlayerId)], 1)
  // Duplicate claim is a safe no-op
  const afterDup = await rushH.actions.claimRushTarget('room', firstNormal.id)
  assert.equal(afterDup.scores[String(firstNormal.ownerPlayerId)], 1)

  // Concurrent claims across two targets preserve both scores via atomic CAS retry
  rushH.store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
  const thirdNormal = normalTargets.find(t => t.id !== firstNormal.id && t.id !== secondNormal.id)
  assert.ok(thirdNormal)
  await Promise.all([
    rushH.actions.claimRushTarget('room', secondNormal.id),
    rushH.actions.claimRushTarget('room', thirdNormal.id),
  ])
  assert.ok(rushH.store.boardState.rushClaimed[String(secondNormal.id)])
  assert.ok(rushH.store.boardState.rushClaimed[String(thirdNormal.id)])
  const totalNormalPts = Object.values(rushH.store.boardState.scores).reduce((s, n) => s + n, 0)
  assert.equal(totalNormalPts, 3)

  // Bomb deducts 1 from phone owner (clamped at 0)
  const preBombScore = rushH.store.boardState.scores[String(firstHazard.phonePlayerId)] ?? 0
  const afterBomb = await rushH.actions.claimRushTarget('room', firstHazard.id)
  assert.equal(afterBomb.scores[String(firstHazard.phonePlayerId)], Math.max(0, preBombScore - 1))

  rushH.store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
  const finishedRush = await rushH.actions.finishRushMatch('room')
  assert.equal(finishedRush.phase, 'over')
  assert.equal(finishedRush.scoresRecorded, true)
  assert.equal(rushH.store.scoresCreated.length, 3)

  // 3. Echo Mode: wrong tap loses a life, right sequence clears round
  const echoH = makeTileSyncHarness('individual')
  let echoState = await echoH.actions.startTileSyncMatch('room', 'echo')
  const firstExpectedPhone = echoState.echoSteps[0].phonePlayerId
  const wrongPhone = echoH.store.players.find(p => p.id !== firstExpectedPhone).id

  echoH.store.actor = { playerId: wrongPhone, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
  echoState = await echoH.actions.submitEchoTap('room', wrongPhone)
  assert.equal(echoState.echoLives, 2)
  assert.equal(echoState.echoProgress, 0)

  for (const step of echoState.echoSteps) {
    echoH.store.actor = { playerId: step.phonePlayerId, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
    echoState = await echoH.actions.submitEchoTap('room', step.phonePlayerId)
  }
  assert.equal(echoState.phase, 'round-result')
  assert.equal(echoState.echoBestLength, 3)

  // 4. Hold Mode: early release costs a heart, completing all pads clears stage
  const holdH = makeTileSyncHarness('individual')
  let holdState = await holdH.actions.startTileSyncMatch('room', 'hold')
  const pad0 = holdState.holdPads[0]
  holdH.store.actor = { playerId: pad0.phonePlayerId, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
  holdState = await holdH.actions.updateHoldPad('room', pad0.id, 'holding')
  holdState = await holdH.actions.updateHoldPad('room', pad0.id, 'released-early')
  assert.equal(holdState.holdLives, 2)

  for (const pad of holdState.holdPads) {
    holdH.store.actor = { playerId: pad.phonePlayerId, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
    holdState = await holdH.actions.updateHoldPad('room', pad.id, 'completed')
  }
  assert.equal(holdState.phase, 'round-result')
  assert.equal(holdState.scores['1'], 50)

  // 5. Duel Mode: false start loses to fastest valid ms; 5 rounds ends match and persists scores
  const duelH = makeTileSyncHarness('individual')
  let duelState = await duelH.actions.startTileSyncMatch('room', 'duel')
  for (let round = 1; round <= 5; round++) {
    duelH.store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
    await duelH.actions.submitDuelTap('room', null) // false start
    duelH.store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
    await duelH.actions.submitDuelTap('room', 215)
    duelH.store.actor = { playerId: 3, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
    duelState = await duelH.actions.submitDuelTap('room', 280)
    assert.equal(duelState.duelLastWinnerId, 2)
    if (round < 5) {
      assert.equal(duelState.phase, 'round-result')
      duelH.store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'tilesync' } } }
      duelState = await duelH.actions.advanceTileSyncRound('room')
    }
  }
  assert.equal(duelState.phase, 'over')
  assert.equal(duelState.scores['2'], 5)
  assert.equal(duelState.scoresRecorded, true)
  assert.equal(duelH.store.scoresCreated.length, 3)
})
