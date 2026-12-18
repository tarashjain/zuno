const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const shuffleMod = loadTs('lib/shuffle.ts')
const mafiaLib = loadTs('lib/mafia.ts')
const mafiaStories = loadTs('lib/mafia-stories.ts')
const tokens = loadTs('lib/player-token.ts')

test('Mafia composition recommendations, validation, and vote tallying match spec', () => {
  // 15 players should NOT have 5 Mafia
  assert.equal(mafiaLib.recommendedMafiaComposition(15).mafia, 4)
  assert.equal(mafiaLib.recommendedMafiaComposition(12).mafia, 3)
  assert.equal(mafiaLib.recommendedMafiaComposition(6).mafia, 2)
  assert.equal(mafiaLib.recommendedMafiaComposition(4).mafia, 1)

  // Validation rejects Mafia parity/majority and invalid totals
  assert.equal(mafiaLib.validateMafiaComposition(4, { mafia: 2, doctor: 1, detective: 1 }).ok, false)
  assert.equal(mafiaLib.validateMafiaComposition(6, { mafia: 2, doctor: 1, detective: 1 }).ok, true)

  // Vote tally detects ties and supports revote candidate restriction
  const tied = mafiaLib.tallyMafiaVotes({ '1': 3, '2': 4, '3': null }, [1, 2, 3, 4])
  assert.equal(tied.tied, true)
  assert.equal(tied.eliminatedId, null)
  assert.equal(tied.skipCount, 1)

  const restricted = mafiaLib.tallyMafiaVotes({ '1': 2, '2': 3, '3': 3 }, [1, 2, 3, 4], [3, 4])
  assert.equal(restricted.eliminatedId, 3)
  assert.equal(restricted.counts['2'], undefined)
})

test('startSession blocks Mafia rooms with fewer than 4 players so rooms cannot brick', async () => {
  let updates = 0
  const scoreActions = loadTs('app/actions/score.ts', {
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: 'lobby',
          mode: 'local',
          hostEmail: 'host@example.com',
          game: { slug: 'mafia' },
          players: [{ id: 1, ready: true }, { id: 2, ready: true }, { id: 3, ready: true }],
        }),
        updateMany: async () => { updates++; return { count: 1 } },
      },
    },
    'next/cache': { revalidatePath() {} },
    'next/navigation': { redirect() {} },
    'next/headers': { cookies: () => ({ get: () => undefined, set() {} }) },
    'next-auth': { getServerSession: async () => ({ user: { email: 'host@example.com' } }) },
    '@/lib/auth': { authOptions: {} },
    '@/lib/player-token': tokens,
    '@/lib/room-auth': { requireRoomActor: async () => ({}), requireRoomHost: async () => ({}), playerCookieName: id => `zuno_player_${id}` },
  })

  const res = await scoreActions.startSession('room-mafia')
  assert.equal(res.ok, false)
  assert.match(res.reason, /at least 4/)
  assert.equal(updates, 0)
})

function makeMafiaHarness(mode = 'local', count = 6) {
  const players = Array.from({ length: count }, (_, i) => ({ id: i + 1, guestName: `P${i + 1}` }))
  const store = {
    mode,
    status: 'active',
    boardState: null,
    secretState: null,
    players,
    actor: { playerId: 1, isHost: true, room: { status: 'active', mode, game: { slug: 'mafia' } } },
  }

  const actions = loadTs('app/actions/mafia.ts', {
    '@/lib/shuffle': shuffleMod,
    '@/lib/mafia': mafiaLib,
    '@/lib/mafia-stories': mafiaStories,
    '@/lib/room-auth': {
      requireRoomHost: async () => store.actor,
      requireRoomActor: async () => store.actor,
    },
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: store.status,
          mode: store.mode,
          boardState: store.boardState,
          secretState: store.secretState,
          game: { slug: 'mafia' },
          players: store.players,
        }),
        update: async ({ data }) => {
          if ('boardState' in data) store.boardState = data.boardState
          if ('secretState' in data) store.secretState = data.secretState
        },
        updateMany: async ({ data }) => {
          if ('status' in data) store.status = data.status
          if ('boardState' in data) store.boardState = data.boardState
          if ('secretState' in data) store.secretState = data.secretState
          return { count: 1 }
        },
      },
    },
  })

  return { store, actions }
}

test('Mode B supports pass-around viewed tracking, GM Detective signal, Doctor repeat-save guard, and Undo', async () => {
  const { store, actions } = makeMafiaHarness('local', 5)
  let state = await actions.startMafiaGame('room', {
    composition: { mafia: 1, doctor: 1, detective: 1 },
    settings: { allowDoctorRepeatSave: false, allowDoctorSelfSave: false },
  })
  store.secretState.roles = { '1': 'mafia', '2': 'doctor', '3': 'detective', '4': 'villager', '5': 'villager' }

  // Viewed tracking
  state = await actions.markMafiaRoleViewed('room', 1)
  assert.ok(state.viewedRoleIds.includes(1))

  // Begin Night 1
  state = await actions.beginMafiaNight('room')

  // GM Detective check returns verdict + logs to GM roster
  const check = await actions.recordLocalDetectiveCheck('room', 1)
  assert.equal(check.isMafia, true)
  const gmRoster = await actions.getMafiaGmRoster('room')
  assert.equal(gmRoster.detectiveLog.length, 1)
  assert.equal(gmRoster.detectiveLog[0].isMafia, true)

  // Doctor self-save rejected by house rule
  await assert.rejects(
    actions.resolveMafiaNight('room', { mafiaTargetId: 4, doctorSaveId: 2 }),
    /saving themselves/
  )

  // Resolve Night 1: Mafia targets 4, Doctor saves 4
  state = await actions.resolveMafiaNight('room', { mafiaTargetId: 4, doctorSaveId: 4 })
  assert.equal(state.phase, 'day')
  assert.equal(state.aliveIds.length, 5)
  assert.equal(state.canUndo, true)

  // Day 1: accidentally eliminate 5 -> Undo restores Day 1 cleanly!
  const afterMistake = await actions.resolveMafiaDay('room', 5)
  assert.equal(afterMistake.aliveIds.length, 4)
  assert.equal(afterMistake.phase, 'night')

  const undone = await actions.undoLastMafiaAction('room')
  assert.equal(undone.phase, 'day')
  assert.equal(undone.aliveIds.length, 5)

  // Skip Day 1 -> Night 2 -> Doctor repeat-save on 4 is blocked!
  await actions.resolveMafiaDay('room', null)
  await assert.rejects(
    actions.resolveMafiaNight('room', { mafiaTargetId: 5, doctorSaveId: 4 }),
    /two nights in a row/
  )
})

test('Mode A supports secret ballot voting, revote tie rule, host transfer/takeover, and mid-game kick', async () => {
  const { store, actions } = makeMafiaHarness('individual', 5)
  let state = await actions.startMafiaGame('room', {
    composition: { mafia: 1, doctor: 1, detective: 1 },
    settings: { tieRule: 'revote' },
  })
  store.secretState.roles = { '1': 'mafia', '2': 'doctor', '3': 'detective', '4': 'villager', '5': 'villager' }

  // Begin Night 1 -> sequential steps advance automatically on action
  state = await actions.beginMafiaNight('room')
  assert.equal(state.nightStep, 'mafia')

  store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const afterMafia = await actions.submitMafiaNightAction('room', 1, 5)
  assert.equal(afterMafia.state.nightStep, 'doctor')

  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const afterDoc = await actions.submitMafiaNightAction('room', 2, 4)
  assert.equal(afterDoc.state.nightStep, 'detective')

  store.actor = { playerId: 3, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const afterDet = await actions.submitMafiaNightAction('room', 3, 1)
  assert.equal(afterDet.state.nightStep, 'ready')

  // Host disconnected -> Player 2 claims host controls and resolves night!
  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  state = await actions.claimMafiaHost('room')
  assert.equal(state.actingHostPlayerId, 2)

  state = await actions.resolveMafiaNight('room')
  assert.equal(state.phase, 'day')
  assert.equal(state.aliveIds.length, 4) // P5 died

  // Secret ballot: votes hidden from boardState.votes; tie triggers revote!
  for (const [voter, suspect] of [[1, 2], [2, 1], [3, 1], [4, 2]]) {
    store.actor = { playerId: voter, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
    state = await actions.castMafiaVote('room', voter, suspect)
    assert.equal(Object.keys(state.votes).length, 0)
  }
  assert.equal(state.votedPlayerIds.length, 4)

  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  state = await actions.resolveMafiaDay('room')
  assert.equal(state.phase, 'day')
  assert.equal(JSON.stringify(state.revoteCandidates), JSON.stringify([2, 1]))

  // Voting outside revote candidates is rejected
  store.actor = { playerId: 4, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  await assert.rejects(actions.castMafiaVote('room', 4, 3), /tied candidates/)

  // Mid-game kick of disconnected Mafia (Player 1) triggers Town win!
  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const afterKick = await actions.kickMafiaPlayer('room', 1)
  assert.equal(afterKick.phase, 'over')
  assert.equal(afterKick.winner, 'town')
})
