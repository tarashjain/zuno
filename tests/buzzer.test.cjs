const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const buzzerLib = loadTs('lib/buzzer.ts')
const shuffleLib = loadTs('lib/shuffle.ts')

test('Buzzer engine enforces 2-10 teams, balances up to 40 players, orders buzzes, and clamps reaction time', () => {
  // No individual (0-team) or 1-team mode; max 10 teams
  assert.throws(() => buzzerLib.normalizeTeamCount(0), /2 and 10/)
  assert.throws(() => buzzerLib.normalizeTeamCount(1), /2 and 10/)
  assert.throws(() => buzzerLib.normalizeTeamCount(11), /2 and 10/)
  assert.equal(buzzerLib.normalizeTeamCount(2), 2)
  assert.equal(buzzerLib.normalizeTeamCount(10), 10)

  // Build 4 custom-named teams and preserve existing scores
  const t2 = buzzerLib.buildBuzzerTeams(2)
  assert.equal(t2.length, 2)
  t2[0].score = 30
  const t4 = buzzerLib.buildBuzzerTeams(4, t2, { 'team-1': 'Quiz Wizards', 'team-4': 'Night Owls' })
  assert.equal(t4.length, 4)
  assert.equal(t4[0].name, 'Quiz Wizards')
  assert.equal(t4[0].score, 30)
  assert.equal(t4[3].name, 'Night Owls')

  // Evenly distribute 40 players across 6 teams (difference between largest & smallest <= 1)
  const fortyIds = Array.from({ length: 40 }, (_, i) => i + 1)
  const sixTeams = buzzerLib.buildBuzzerTeams(6)
  const assigned = buzzerLib.autoAssignBuzzerTeams(fortyIds, sixTeams, {}, false)
  assert.equal(Object.keys(assigned).length, 40)
  const counts = sixTeams.map(t => Object.values(assigned).filter(id => id === t.id).length)
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1)

  // onlyUnassigned preserves existing assignments and balances newcomers into smallest teams
  const partial = { '1': 'team-1', '2': 'team-1', '3': 'team-1' }
  const filled = buzzerLib.autoAssignBuzzerTeams([1, 2, 3, 4, 5, 6], t2, partial, true)
  assert.equal(filled['1'], 'team-1')
  assert.equal(filled['2'], 'team-1')
  assert.equal(filled['3'], 'team-1')
  assert.equal(filled['4'], 'team-2')
  assert.equal(filled['5'], 'team-2')
  assert.equal(filled['6'], 'team-2')

  // Queue ordering: 1 buzz per team, ordered by reactionMs, respects first-only mode
  let queue = []
  queue = buzzerLib.insertBuzzOrdered(
    queue,
    { playerId: 1, guestName: 'Alice', teamId: 'team-1', reactionMs: 420, serverReceivedMs: 1000 },
    'queue'
  )
  assert.equal(queue.length, 1)

  // Same team blocked from buzzing twice on same question
  const dupTeam = buzzerLib.insertBuzzOrdered(
    queue,
    { playerId: 2, guestName: 'Al', teamId: 'team-1', reactionMs: 250, serverReceivedMs: 1010 },
    'queue'
  )
  assert.equal(dupTeam.length, 1)
  assert.equal(dupTeam[0].playerId, 1)

  // Faster second team jumps to #1 in ordered queue
  queue = buzzerLib.insertBuzzOrdered(
    queue,
    { playerId: 3, guestName: 'Bob', teamId: 'team-2', reactionMs: 310, serverReceivedMs: 1020 },
    'queue'
  )
  assert.equal(queue.length, 2)
  assert.equal(queue[0].teamId, 'team-2')
  assert.equal(queue[1].teamId, 'team-1')

  // First-only mode rejects second buzz
  const firstOnly = buzzerLib.insertBuzzOrdered(
    [queue[0]],
    { playerId: 4, guestName: 'Dan', teamId: 'team-3', reactionMs: 200, serverReceivedMs: 1030 },
    'first-only'
  )
  assert.equal(firstOnly.length, 1)

  // Anti-spoof reaction clamp: clampReactionMs(clientReactionMs, openedAtMs, serverNowMs)
  assert.equal(buzzerLib.clampReactionMs(-50, 1000, 1500), 500)
  assert.equal(buzzerLib.clampReactionMs(480, 1000, 1500), 480)
  assert.equal(buzzerLib.clampReactionMs(999999, 1000, 1500), 900) // serverElapsed (500) + 400 tolerance
})

test('joinSession allows up to 40 players for Buzzer rooms, blocks Host from joining as a player, and keeps 30-player cap for other games', async () => {
  let roomCount = 39
  let roomSlug = 'buzzer'
  let authEmail = null
  const scoreActions = loadTs('app/actions/score.ts', {
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: 'lobby',
          mode: 'individual',
          hostEmail: 'host@example.com',
          game: { slug: roomSlug },
          _count: { players: roomCount },
        }),
      },
      sessionPlayer: {
        findFirst: async () => null,
      },
      $transaction: async fn =>
        fn({
          sessionPlayer: {
            create: async () => ({ id: 40 }),
          },
        }),
    },
    'next/cache': { revalidatePath: () => {} },
    'next/navigation': { redirect: () => {} },
    'next/headers': {
      cookies: () => ({
        get: () => undefined,
        set: () => {},
      }),
    },
    'next-auth': { getServerSession: async () => (authEmail ? { user: { email: authEmail } } : null) },
    '@/lib/auth': { authOptions: {} },
    '@/lib/room-auth': {
      playerCookieName: id => `zuno_p_${id}`,
      requireRoomActor: async () => ({}),
      requireRoomHost: async () => ({}),
    },
    '@/lib/player-token': {
      createPlayerTokenSigner: () => () => 'tok',
      readPlayerToken: () => null,
      PLAYER_TOKEN_MAX_AGE: 3600,
    },
  })

  // Host cannot join a Buzzer room as a player
  authEmail = 'HOST@example.com'
  const denyHost = await scoreActions.joinSession('buzz-room', 'Host Person')
  assert.equal(denyHost.ok, false)
  assert.match(denyHost.reason, /Host Console/)

  // Non-host guest (40th player) joins Buzzer cleanly
  authEmail = null
  const ok40 = await scoreActions.joinSession('buzz-room', 'Player 40')
  assert.equal(ok40.ok, true)

  // 41st player rejected in Buzzer
  roomCount = 40
  const deny41 = await scoreActions.joinSession('buzz-room', 'Player 41')
  assert.equal(deny41.ok, false)
  assert.match(deny41.reason, /maximum of 40/)

  // 31st player still rejected in non-buzzer game
  roomSlug = 'mafia'
  roomCount = 30
  const deny31 = await scoreActions.joinSession('mafia-room', 'Player 31')
  assert.equal(deny31.ok, false)
  assert.match(deny31.reason, /maximum of 30/)

  // Host also blocked from joining as a player in Multi-Phone Mafia
  roomSlug = 'mafia'
  roomCount = 4
  authEmail = 'host@example.com'
  const denyMafiaHost = await scoreActions.joinSession('mafia-room', 'Host Person')
  assert.equal(denyMafiaHost.ok, false)
  assert.match(denyMafiaHost.reason, /Mafia room controls/)
})

function makeBuzzerHarness(mode = 'individual') {
  const store = {
    status: 'active',
    mode,
    boardState: null,
    secretState: null,
    scoresCreated: null,
    players: [
      { id: 1, guestName: 'Alice' },
      { id: 2, guestName: 'Bob' },
      { id: 3, guestName: 'Cara' },
      { id: 4, guestName: 'Dan' },
    ],
    actor: { playerId: null, isHost: true, room: { status: 'active', mode, game: { slug: 'buzzer' } } },
  }

  const actions = loadTs('app/actions/buzzer.ts', {
    '@prisma/client': { Prisma: { JsonNull: null } },
    '@/lib/buzzer': buzzerLib,
    '@/lib/shuffle': shuffleLib,
    '@/lib/room-auth': {
      requireRoomHost: async () => {
        if (!store.actor.isHost) throw new Error('Only the host can do that.')
        return store.actor
      },
      requireRoomActor: async () => store.actor,
    },
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: store.status,
          mode: store.mode,
          boardState: store.boardState,
          secretState: store.secretState,
          game: { slug: 'buzzer' },
          players: store.players,
        }),
        update: async ({ data }) => {
          if ('boardState' in data) store.boardState = data.boardState
          if ('secretState' in data) store.secretState = data.secretState
          return { id: 'room' }
        },
        updateMany: async ({ data }) => {
          if ('status' in data) store.status = data.status
          if ('boardState' in data) store.boardState = data.boardState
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

test('Buzzer actions support Share Code only, Host + Player team pick, queue/lockout judging, Undo, Back to Lobby, and Score save', async () => {
  // 1. Local mode rejected
  const localH = makeBuzzerHarness('local')
  await assert.rejects(localH.actions.initBuzzerSetup('room'), /Share Code/)

  // 2. Host initializes 2 teams, updates to 3 custom teams
  const h = makeBuzzerHarness('individual')
  let state = await h.actions.initBuzzerSetup('room')
  assert.equal(state.phase, 'setup')
  assert.equal(state.teams.length, 2)

  state = await h.actions.configureBuzzerSetup('room', {
    teamCount: 3,
    teamNames: { 'team-1': 'Red Rockets', 'team-2': 'Blue Bolts', 'team-3': 'Gold Stars' },
    settings: { pointsPerCorrect: 10, wrongPenalty: 5, allowPlayerTeamPick: true, teamLockoutOnWrong: true },
  })
  assert.equal(state.teams.length, 3)
  assert.equal(state.teams[0].name, 'Red Rockets')

  // 3. Player self-picks their own team during setup
  h.store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.assignBuzzerPlayer('room', 1, 'team-1')
  assert.equal(state.playerTeams['1'], 'team-1')
  // Player cannot assign someone else
  await assert.rejects(h.actions.assignBuzzerPlayer('room', 2, 'team-1'), /Only the host/)

  // 4. Host assigns remaining players and starts buzzer play
  h.store.actor = { playerId: null, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.assignBuzzerPlayer('room', 2, 'team-2')
  state = await h.actions.assignBuzzerPlayer('room', 3, 'team-3')
  state = await h.actions.startBuzzerPlay('room')
  assert.equal(state.phase, 'locked')
  assert.ok(state.playerTeams['4']) // auto-filled remaining unassigned player

  // Player cannot switch teams once game is running
  h.store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  await assert.rejects(h.actions.assignBuzzerPlayer('room', 1, 'team-2'), /Only the host/)

  // 5. Open buzzer -> two teams buzz in -> judge #1 wrong-next (locks out #1, deducts 5, advances #2) -> judge #2 correct (+10)
  h.store.actor = { playerId: null, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.openBuzzer('room')
  assert.equal(state.phase, 'open')
  assert.equal(state.questionNumber, 1)

  // Host cannot buzz in even if a player cookie were present
  h.store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  await assert.rejects(h.actions.pressBuzzer('room', 150), /Host Console/)

  h.store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.pressBuzzer('room', 200)
  assert.equal(state.phase, 'buzzed')
  assert.equal(state.queue.length, 1)

  h.store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.pressBuzzer('room', 350)
  assert.equal(state.queue.length, 2)
  assert.equal(state.queue[0].teamId, 'team-1')

  // Host marks team-1 wrong-next
  h.store.actor = { playerId: null, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.judgeBuzzer('room', 'wrong-next')
  assert.equal(state.teams.find(t => t.id === 'team-1').score, -5)
  assert.ok(state.lockedOutTeamIds.includes('team-1'))
  assert.equal(state.queue[0].teamId, 'team-2')
  assert.equal(state.canUndo, true)

  // Locked-out team-1 cannot buzz again this question
  h.store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  await assert.rejects(h.actions.pressBuzzer('room', 400), /locked out/)

  // Host marks team-2 correct -> +10 pts, buzzer locks
  h.store.actor = { playerId: null, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.judgeBuzzer('room', 'correct')
  assert.equal(state.teams.find(t => t.id === 'team-2').score, 10)
  assert.equal(state.playerScores['2'], 10)
  assert.equal(state.phase, 'locked')

  // 6. Undo reverts team-2's correct ruling cleanly
  state = await h.actions.undoBuzzerAction('room')
  assert.equal(state.teams.find(t => t.id === 'team-2').score, 0)
  assert.equal(state.phase, 'buzzed')

  // Re-apply correct so team-2 has 10 pts
  state = await h.actions.judgeBuzzer('room', 'correct')
  assert.equal(state.teams.find(t => t.id === 'team-2').score, 10)

  // 7. Return to Lobby preserves teams & scores, sets status to 'lobby' and phase to 'setup'
  const ret = await h.actions.returnBuzzerToLobby('room')
  assert.equal(ret.ok, true)
  assert.equal(h.store.status, 'lobby')
  assert.equal(h.store.boardState.phase, 'setup')
  assert.equal(h.store.boardState.teams.find(t => t.id === 'team-2').score, 10)
  assert.equal(h.store.boardState.playerTeams['1'], 'team-1')

  // Simulate adding a 5th player in the lobby and re-activating
  h.store.players.push({ id: 5, guestName: 'Eve' })
  h.store.status = 'active'
  // New player Eve self-picks Team 3
  h.store.actor = { playerId: 5, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.assignBuzzerPlayer('room', 5, 'team-3')
  assert.equal(state.playerTeams['5'], 'team-3')

  // 8. Finish session records Score rows atomically
  h.store.actor = { playerId: null, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'buzzer' } } }
  state = await h.actions.finishBuzzerSession('room')
  assert.equal(state.phase, 'over')
  assert.equal(state.scoresRecorded, true)
  assert.equal(h.store.scoresCreated.length, 5)
  assert.equal(h.store.scoresCreated.find(r => r.playerId === 2).points, 10)
})
