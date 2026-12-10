const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const shuffleMod = loadTs('lib/shuffle.ts')
const tokens = loadTs('lib/player-token.ts')

test('Wavelength startTeamGuessing validates and persists the Psychic clue on boardState', async () => {
  let savedBoard = null
  const actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual' } }
  const actions = loadTs('app/actions/wavelength.ts', {
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          boardState: { kind: 'wavelength', roundKey: 'r1', spectrum: ['Hot', 'Cold'], psychicId: 1, phase: 'psychic-set', clue: null, pointer: null },
        }),
        update: async ({ data }) => { savedBoard = data.boardState },
      },
    },
    '@/lib/room-auth': { requireRoomActor: async () => actor, requireRoomHost: async () => actor },
    'next/cache': { revalidatePath() {} },
  })

  await assert.rejects(actions.startTeamGuessing('room', '   '), /Enter a clue/)
  await assert.rejects(actions.startTeamGuessing('room', 'x'.repeat(81)), /80 characters/)
  await assert.rejects(actions.startTeamGuessing('room', 'Lukewarm'), /Only the Psychic/)

  actor.playerId = 1
  const next = await actions.startTeamGuessing('room', '  Lukewarm  ')
  assert.equal(next.phase, 'team-guess')
  assert.equal(next.clue, 'Lukewarm')
  assert.equal(savedBoard.clue, 'Lukewarm')
})

test('Bollywood Beats syncs wheel spins, keeps songs private to the active actor, and records scores on gameover', async () => {
  const songs = [
    { id: 1, title: 'Chaiyya Chaiyya', movie: 'Dil Se', era: '1990s' },
    { id: 2, title: 'Tujhe Dekha To', movie: 'DDLJ', era: '1990s' },
    { id: 3, title: 'Kal Ho Naa Ho', movie: 'KHNH', era: '2000s' },
    { id: 4, title: 'Kajra Re', movie: 'Bunty Aur Babli', era: '2000s' },
    { id: 5, title: 'Sholay Theme', movie: 'Sholay', era: '1950s-80s' },
    { id: 6, title: 'Roop Tera Mastana', movie: 'Aradhana', era: '1950s-80s' },
    { id: 7, title: 'Badtameez Dil', movie: 'YJHD', era: '2010s' },
    { id: 8, title: 'Gallan Goodiyaan', movie: 'Dil Dhadakne Do', era: '2010s' },
  ]
  const store = {
    boardState: null,
    secretState: null,
    scoresCreated: null,
    players: [
      { id: 1, guestName: 'Asha' },
      { id: 2, guestName: 'Vikram' },
      { id: 3, guestName: 'Meera' },
    ],
    actor: { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'bollywood-beats' } } },
  }

  const actions = loadTs('app/actions/bollywood-beats.ts', {
    '@/lib/shuffle': shuffleMod,
    '@/lib/room-auth': {
      requireRoomHost: async () => store.actor,
      requireRoomActor: async () => store.actor,
    },
    '@/lib/db': {
      bollywoodSong: { findMany: async () => songs },
      gameSession: {
        findUnique: async () => ({
          status: 'active',
          boardState: store.boardState,
          secretState: store.secretState,
          game: { slug: 'bollywood-beats' },
          players: store.players,
        }),
        update: async ({ data }) => {
          if ('boardState' in data) store.boardState = data.boardState
          if ('secretState' in data) store.secretState = data.secretState
        },
      },
      score: { createMany: args => { store.scoresCreated = args.data; return args } },
      $transaction: async ops => ops,
    },
  })

  await actions.startBollywoodBeatsGame('room', {
    teamAName: 'Stars',
    teamBName: 'Legends',
    assignments: { '1': 'A', '2': 'A', '3': 'B' },
    maxRounds: 1,
  })
  assert.equal(store.boardState.phase, 'spin')
  assert.equal(store.boardState.currentTeam, 'A')

  // Player 1 (active actor) spins and advances to reveal
  store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'bollywood-beats' } } }
  await actions.spinBollywoodBeatsWheel('room')
  await actions.finishBollywoodBeatsSpin('room')
  assert.equal(store.boardState.phase, 'reveal')

  // Teammate (Player 2) CANNOT peek at the active actor's secret song
  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'bollywood-beats' } } }
  await assert.rejects(actions.getBollywoodBeatsSong('room'), /Only the acting player/)

  // Active actor (Player 1) CAN read the song, start timer, and record Got It
  store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'bollywood-beats' } } }
  const card = await actions.getBollywoodBeatsSong('room')
  assert.ok(card.title)
  await actions.startBollywoodBeatsTimer('room')
  assert.equal(store.boardState.phase, 'acting')
  const afterResult = await actions.recordBollywoodBeatsResult('room', true)
  assert.equal(afterResult.phase, 'result')
  assert.equal(afterResult.teamACards, 1)
  assert.equal(afterResult.lastResult.title, card.title)

  // Continue switches to Team B (Player 3), play Team B's turn -> gameover after 1 round each!
  await actions.continueBollywoodBeats('room')
  assert.equal(store.boardState.currentTeam, 'B')
  store.actor = { playerId: 3, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'bollywood-beats' } } }
  await actions.spinBollywoodBeatsWheel('room')
  await actions.finishBollywoodBeatsSpin('room')
  await actions.startBollywoodBeatsTimer('room')
  await actions.recordBollywoodBeatsResult('room', false)
  const finalState = await actions.continueBollywoodBeats('room')
  assert.equal(finalState.phase, 'gameover')
  assert.equal(store.scoresCreated.length, 3)
  assert.equal(store.scoresCreated[0].points, 1)
  assert.equal(store.scoresCreated[2].points, 0)
})

test('endGameSession requires host and atomically marks active rooms completed', async () => {
  let hostAllowed = false
  let status = 'active'
  let updates = 0
  const actions = loadTs('app/actions/score.ts', {
    '@/lib/db': {
      gameSession: {
        updateMany: async ({ where, data }) => {
          assert.equal(where.status, 'active')
          assert.equal(data.status, 'completed')
          if (status !== 'active') return { count: 0 }
          status = 'completed'
          updates++
          return { count: 1 }
        },
      },
    },
    'next/cache': { revalidatePath() {} },
    'next/navigation': { redirect() {} },
    'next/headers': { cookies: () => ({ get: () => undefined, set() {} }) },
    'next-auth': { getServerSession: async () => null },
    '@/lib/auth': { authOptions: {} },
    '@/lib/player-token': tokens,
    '@/lib/room-auth': {
      requireRoomActor: async () => ({}),
      requireRoomHost: async () => {
        if (!hostAllowed) throw new Error('Only the room host can perform this action.')
        return { room: { status } }
      },
      playerCookieName: id => `zuno_player_${id}`,
    },
  })

  await assert.rejects(actions.endGameSession('room'), /Only the room host/)
  hostAllowed = true
  assert.equal((await actions.endGameSession('room')).ok, true)
  assert.equal(updates, 1)
  assert.equal((await actions.endGameSession('room')).ok, false)
  assert.equal(updates, 1)
})
