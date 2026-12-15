const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const shuffleMod = loadTs('lib/shuffle.ts')
const tabooCards = loadTs('lib/taboo-cards.ts')
const mafiaLib = loadTs('lib/mafia.ts')
const mafiaStories = loadTs('lib/mafia-stories.ts')
const spyfallLib = loadTs('lib/spyfall-locations.ts')
const kidsGames = loadTs('lib/kids-games.ts')
const twentyQ = loadTs('lib/twenty-questions.ts')

test('new game datasets have unique IDs/words and complete metadata', () => {
  assert.ok(tabooCards.TABOO_CARDS.length >= 80)
  const words = new Set(tabooCards.TABOO_CARDS.map(c => c.word))
  assert.equal(words.size, tabooCards.TABOO_CARDS.length)
  for (const card of tabooCards.TABOO_CARDS) {
    assert.equal(card.forbidden.length, 5)
  }

  assert.ok(spyfallLib.SPYFALL_LOCATIONS.length >= 25)
  for (const loc of spyfallLib.SPYFALL_LOCATIONS) {
    assert.ok(loc.roles.length >= 6)
  }

  assert.ok(kidsGames.getKidsGame('simon-says'))
  assert.ok(kidsGames.getKidsGame('twenty-questions'))
  assert.ok(twentyQ.TWENTY_QUESTIONS_CARDS.length >= 60)
  for (const card of twentyQ.TWENTY_QUESTIONS_CARDS) {
    assert.equal(card.hints.length, 2)
  }

  assert.equal(mafiaStories.MAFIA_STORIES.length, 20)
  const storyIds = new Set(mafiaStories.MAFIA_STORIES.map(s => s.id))
  assert.equal(storyIds.size, mafiaStories.MAFIA_STORIES.length)
  for (const story of mafiaStories.MAFIA_STORIES) {
    assert.ok(story.opening.length > 40)
    assert.ok(story.nightPrompt.length > 20)
    assert.ok(story.killNarrations.length >= 6)
    assert.ok(story.saveNarrations.length >= 3)
    for (const line of story.killNarrations) {
      assert.ok(line.includes('{victim}'), `Missing {victim} placeholder in story ${story.id}`)
    }
  }
})

test('Taboo hides cards from guessing teammates while allowing clue giver and opposing team watchers', async () => {
  const store = {
    boardState: null,
    secretState: null,
    players: [
      { id: 1, guestName: 'Alice' },
      { id: 2, guestName: 'Bob' },
      { id: 3, guestName: 'Cara' },
      { id: 4, guestName: 'Dan' },
    ],
    actor: { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'taboo' } } },
    scoresCreated: null,
  }

  const actions = loadTs('app/actions/taboo.ts', {
    '@/lib/shuffle': shuffleMod,
    '@/lib/taboo-cards': tabooCards,
    '@/lib/room-auth': {
      requireRoomHost: async () => store.actor,
      requireRoomActor: async () => store.actor,
    },
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: 'active',
          boardState: store.boardState,
          secretState: store.secretState,
          game: { slug: 'taboo' },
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

  await actions.setTabooTeams('room', { '1': 'red', '2': 'red', '3': 'blue', '4': 'blue' }, 60)
  await actions.startTabooMatch('room', 60)
  const started = await actions.startTabooTurn('room')
  assert.equal(started.state.phase, 'playing')
  assert.equal(started.state.clueGiverId, 1)

  // Clue giver (1, red) can view card
  store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'taboo' } } }
  assert.equal((await actions.getTabooCard('room')).card.id, started.card.id)

  // Guessing teammate (2, red) CANNOT view card or score
  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'taboo' } } }
  await assert.rejects(actions.getTabooCard('room'), /Guessing teammates/)
  await assert.rejects(actions.tabooCardAction('room', 'correct'), /Guessing teammates/)

  // Opposing team watcher (3, blue) CAN view card and buzz Taboo (+1 to blue)
  store.actor = { playerId: 3, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'taboo' } } }
  assert.equal((await actions.getTabooCard('room')).card.id, started.card.id)
  const afterTaboo = await actions.tabooCardAction('room', 'taboo')
  assert.equal(afterTaboo.state.scores.blue, 1)
  assert.equal(afterTaboo.state.scores.red, 0)
})

test('Mafia role distribution, secrecy, Doctor save, and win conditions work accurately', async () => {
  assert.throws(() => mafiaLib.buildMafiaRoles(3), /at least 4/)
  assert.equal(mafiaLib.buildMafiaRoles(6).filter(r => r === 'mafia').length, 2)
  assert.equal(mafiaLib.checkMafiaWinner([1, 2], { '1': 'mafia', '2': 'villager' }), 'mafia')
  assert.equal(mafiaLib.checkMafiaWinner([2, 3], { '1': 'mafia', '2': 'villager', '3': 'doctor' }), 'town')

  const store = {
    boardState: null,
    secretState: null,
    players: [
      { id: 1, guestName: 'P1' },
      { id: 2, guestName: 'P2' },
      { id: 3, guestName: 'P3' },
      { id: 4, guestName: 'P4' },
    ],
    actor: { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } },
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
          status: 'active',
          boardState: store.boardState,
          secretState: store.secretState,
          game: { slug: 'mafia' },
          players: store.players,
        }),
        update: async ({ data }) => {
          if ('boardState' in data) store.boardState = data.boardState
          if ('secretState' in data) store.secretState = data.secretState
        },
      },
    },
  })

  const started = await actions.startMafiaGame('room')
  const dealtStory = mafiaStories.getMafiaStory(started.storyId)
  assert.equal(started.storyId, dealtStory.id)
  assert.equal(started.storyTitle, dealtStory.title)
  assert.equal(started.storyEmoji, dealtStory.emoji)
  assert.equal(started.narration, dealtStory.opening)
  assert.equal(started.storyLog.length, 1)
  // Guest 2 cannot peek at Player 1's role
  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  await assert.rejects(actions.getMafiaRole('room', 1), /only view your own/)

  // Force deterministic roles to test Doctor save & Detective investigation
  store.secretState.roles = { '1': 'mafia', '2': 'doctor', '3': 'detective', '4': 'villager' }
  store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const night1 = await actions.beginMafiaNight('room')
  assert.equal(night1.narration, dealtStory.nightPrompt)

  // Mafia targets 4, Doctor saves 4, Detective investigates 1
  store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  await actions.submitMafiaNightAction('room', 1, 4)
  store.actor = { playerId: 2, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  await actions.submitMafiaNightAction('room', 2, 4)
  store.actor = { playerId: 3, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const inv = await actions.submitMafiaNightAction('room', 3, 1)
  assert.equal(inv.investigation.isMafia, true)

  // Resolve night — Doctor saved 4, so all 4 survive and a save narration is produced!
  store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const day = await actions.resolveMafiaNight('room')
  assert.equal(day.phase, 'day')
  assert.equal(day.aliveIds.length, 4)
  assert.equal(day.saveCount, 1)
  assert.ok(day.narration.includes('Doctor'))

  // Skip day vote to proceed to Night 2 and test kill narration with victim name
  const night2 = await actions.resolveMafiaDay('room')
  assert.equal(night2.phase, 'night')
  assert.equal(night2.round, 2)

  store.actor = { playerId: 1, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  await actions.submitMafiaNightAction('room', 1, 4)
  store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const day2 = await actions.resolveMafiaNight('room')
  assert.equal(day2.phase, 'day')
  assert.equal(day2.killCount, 1)
  assert.ok(day2.narration.includes('P4'))

  // Town votes out Player 1 (Mafia) -> Town wins with exile + finale narration!
  for (const voter of [2, 3]) {
    store.actor = { playerId: voter, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
    await actions.castMafiaVote('room', voter, 1)
  }
  store.actor = { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'mafia' } } }
  const end = await actions.resolveMafiaDay('room')
  assert.equal(end.phase, 'over')
  assert.equal(end.winner, 'town')
  assert.ok(end.narration.includes('P1'))
  assert.ok(end.narration.includes(dealtStory.townWinEnding))
  assert.ok(end.storyLog.length >= 4)

  // Play Again picks a different random story than the previous game
  const replayed = await actions.startMafiaGame('room')
  assert.notEqual(replayed.storyId, started.storyId)
})

test('Spyfall protects spy/location secrets and restricts location guessing to the Spy', async () => {
  const store = {
    boardState: null,
    secretState: null,
    players: [
      { id: 1, guestName: 'A' },
      { id: 2, guestName: 'B' },
      { id: 3, guestName: 'C' },
    ],
    actor: { playerId: 1, isHost: true, room: { status: 'active', mode: 'individual', game: { slug: 'spyfall' } } },
  }

  const actions = loadTs('app/actions/spyfall.ts', {
    '@/lib/shuffle': shuffleMod,
    '@/lib/spyfall-locations': spyfallLib,
    '@/lib/room-auth': {
      requireRoomHost: async () => store.actor,
      requireRoomActor: async () => store.actor,
    },
    '@/lib/db': {
      sessionPlayer: { findMany: async () => store.players },
      gameSession: {
        findUnique: async () => ({
          boardState: store.boardState,
          secretState: store.secretState,
          players: store.players,
        }),
        update: async ({ data }) => {
          if ('boardState' in data) store.boardState = data.boardState
          if ('secretState' in data) store.secretState = data.secretState
        },
      },
    },
  })

  await actions.startSpyfallRound('room', 8)
  const spyId = store.secretState.spyId
  const nonSpyId = store.players.find(p => p.id !== spyId).id

  // Non-spy sees location + role, cannot peek at spy, cannot submit spy guess
  store.actor = { playerId: nonSpyId, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'spyfall' } } }
  const citizenCard = await actions.getSpyfallSecret('room', nonSpyId)
  assert.equal(citizenCard.isSpy, false)
  assert.ok(citizenCard.locationName)
  await assert.rejects(actions.getSpyfallSecret('room', spyId), /only view your own/)
  await assert.rejects(actions.guessSpyfallLocation('room', store.secretState.locationId), /Only the Spy/)

  // Spy sees isSpy: true and wins by guessing the right location
  store.actor = { playerId: spyId, isHost: false, room: { status: 'active', mode: 'individual', game: { slug: 'spyfall' } } }
  assert.equal((await actions.getSpyfallSecret('room', spyId)).isSpy, true)
  const revealed = await actions.guessSpyfallLocation('room', store.secretState.locationId)
  assert.equal(revealed.phase, 'revealed')
  assert.equal(revealed.reveal.spyWon, true)
})
