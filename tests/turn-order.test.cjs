const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const loadTs = require('./load-ts.cjs')

const turnOrder = loadTs('lib/turn-order.ts')

const SAMPLE_PLAYERS = [
  { id: 1, name: ' Maya ' },
  { id: 2, name: 'Leo' },
  { id: 3, name: 'Asha' },
  { id: 4, name: 'Sam' },
]

test('cryptoRandomInt handles trivial bounds and returns values in [0, maxExclusive)', () => {
  assert.equal(turnOrder.cryptoRandomInt(0), 0)
  assert.equal(turnOrder.cryptoRandomInt(1), 0)
  for (let i = 0; i < 40; i++) {
    const val = turnOrder.cryptoRandomInt(7)
    assert.ok(Number.isInteger(val) && val >= 0 && val < 7)
  }
})

test('shuffleOrder trims names, preserves all players, and initializes round 1 at index 0', () => {
  const deterministic = turnOrder.shuffleOrder(SAMPLE_PLAYERS, () => 0)
  assert.equal(deterministic.round, 1)
  assert.equal(deterministic.activeIndex, 0)
  assert.deepEqual(
    Array.from(deterministic.entries, e => e.name).sort(),
    ['Asha', 'Leo', 'Maya', 'Sam']
  )
  assert.ok(deterministic.entries.every(e => e.skipped === false))

  const randomDraw = turnOrder.shuffleOrder(SAMPLE_PLAYERS)
  assert.deepEqual(
    Array.from(randomDraw.entries, e => e.name).sort(),
    ['Asha', 'Leo', 'Maya', 'Sam']
  )
})

test('syncEntryNames updates renamed players in place without resetting order, skips, or round', () => {
  let state = turnOrder.shuffleOrder(SAMPLE_PLAYERS, max => max - 1)
  state = turnOrder.advanceTurn(state, 1) // Leo (index 1)
  state = turnOrder.toggleSkip(state, 2) // skip Asha

  const updated = turnOrder.syncEntryNames(state, [
    { id: 1, name: 'Maya P.' },
    { id: 2, name: '  Leo  ' },
    { id: 3, name: 'Asha' },
    { id: 4, name: 'Sam' },
  ])
  assert.deepEqual(Array.from(updated.entries, e => e.name), ['Maya P.', 'Leo', 'Asha', 'Sam'])
  assert.equal(updated.activeIndex, 1)
  assert.equal(updated.round, 1)
  assert.equal(updated.entries[2].skipped, true)
})

test('advanceTurn steps forward/backward across rounds, respects leading skips, and handles 1 active player', () => {
  let state = turnOrder.shuffleOrder(SAMPLE_PLAYERS, max => max - 1)
  assert.deepEqual(Array.from(state.entries, e => e.name), ['Maya', 'Leo', 'Asha', 'Sam'])
  assert.equal(turnOrder.canGoPrevious(state), false)

  // Cannot go before Round 1, Turn 1
  const unchanged = turnOrder.advanceTurn(state, -1)
  assert.equal(unchanged.activeIndex, 0)
  assert.equal(unchanged.round, 1)

  // Step through Round 1 into Round 2
  state = turnOrder.advanceTurn(state, 1) // index 1 (Leo)
  assert.equal(state.activeIndex, 1)
  assert.equal(state.round, 1)
  assert.equal(turnOrder.canGoPrevious(state), true)

  // If all players before activeIndex are skipped in Round 1, canGoPrevious is false
  const leadingSkipped = turnOrder.toggleSkip(state, 0)
  assert.equal(turnOrder.canGoPrevious(leadingSkipped), false)

  state = turnOrder.advanceTurn(state, 1) // index 2 (Asha)
  state = turnOrder.advanceTurn(state, 1) // index 3 (Sam)
  state = turnOrder.advanceTurn(state, 1) // wraps to index 0 (Maya), round 2
  assert.equal(state.activeIndex, 0)
  assert.equal(state.round, 2)

  // Backward wrap skips trailing skipped player (Sam, index 3) and lands on Asha (index 2)
  const trailingSkipped = turnOrder.toggleSkip(state, 3)
  const backWrapped = turnOrder.advanceTurn(trailingSkipped, -1)
  assert.equal(backWrapped.activeIndex, 2)
  assert.equal(backWrapped.round, 1)

  // Single remaining active player wraps rounds forward and backward
  let solo = turnOrder.shuffleOrder(SAMPLE_PLAYERS, max => max - 1)
  solo = turnOrder.toggleSkip(solo, 1)
  solo = turnOrder.toggleSkip(solo, 2)
  solo = turnOrder.toggleSkip(solo, 3)
  assert.equal(turnOrder.countActivePlayers(solo.entries), 1)
  solo = turnOrder.advanceTurn(solo, 1)
  assert.equal(solo.activeIndex, 0)
  assert.equal(solo.round, 2)
  solo = turnOrder.advanceTurn(solo, -1)
  assert.equal(solo.activeIndex, 0)
  assert.equal(solo.round, 1)
})

test('moveEntry and reverseOrder handle bounds, Round 1 Turn 1 reverse, and mid-game active tracking', () => {
  let state = turnOrder.shuffleOrder(SAMPLE_PLAYERS, max => max - 1)

  // Reversing on Round 1, Turn 1 keeps activeIndex at 0 (new #1 player starts Round 1)
  const revStart = turnOrder.reverseOrder(state)
  assert.deepEqual(Array.from(revStart.entries, e => e.name), ['Sam', 'Asha', 'Leo', 'Maya'])
  assert.equal(revStart.activeIndex, 0)
  assert.equal(revStart.round, 1)
  assert.equal(turnOrder.canGoPrevious(revStart), false)

  // Boundary no-ops on moveEntry
  assert.equal(turnOrder.moveEntry(state, 0, -1), state)
  assert.equal(turnOrder.moveEntry(state, 3, 1), state)
  assert.equal(turnOrder.moveEntry(state, -1, 1), state)

  state = turnOrder.advanceTurn(state, 1) // active: Leo (index 1)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')

  // Moving an entry unrelated to activeIndex leaves activeIndex unchanged
  const unrelatedMove = turnOrder.moveEntry(state, 2, 1)
  assert.deepEqual(Array.from(unrelatedMove.entries, e => e.name), ['Maya', 'Leo', 'Sam', 'Asha'])
  assert.equal(unrelatedMove.activeIndex, 1)

  // Move active player down -> index 2
  state = turnOrder.moveEntry(state, 1, 1)
  assert.deepEqual(Array.from(state.entries, e => e.name), ['Maya', 'Asha', 'Leo', 'Sam'])
  assert.equal(state.activeIndex, 2)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')

  // Move adjacent player (Sam, index 3) up -> swaps with Leo -> Leo moves to index 3
  state = turnOrder.moveEntry(state, 3, -1)
  assert.deepEqual(Array.from(state.entries, e => e.name), ['Maya', 'Asha', 'Sam', 'Leo'])
  assert.equal(state.activeIndex, 3)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')

  // Mid-game reverse -> Leo is now index 0 and still active
  state = turnOrder.reverseOrder(state)
  assert.deepEqual(Array.from(state.entries, e => e.name), ['Leo', 'Sam', 'Asha', 'Maya'])
  assert.equal(state.activeIndex, 0)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')
})

test('toggleSkip bypasses skipped players, ignores out-of-bounds, and recovers from all-skipped', () => {
  let state = turnOrder.shuffleOrder(SAMPLE_PLAYERS, max => max - 1)
  assert.equal(turnOrder.toggleSkip(state, -1), state)
  assert.equal(turnOrder.toggleSkip(state, 99), state)

  // Skip index 1 (Leo) while index 0 (Maya) is active
  state = turnOrder.toggleSkip(state, 1)
  assert.equal(state.activeIndex, 0)
  assert.equal(turnOrder.getNextActiveIndex(state.entries, state.activeIndex), 2)

  // Unskipping Leo while Maya is active does not steal activeIndex
  const unskippedMid = turnOrder.toggleSkip(state, 1)
  assert.equal(unskippedMid.activeIndex, 0)
  assert.equal(unskippedMid.entries[1].skipped, false)

  // Advance jumps over Leo to index 2 (Asha)
  state = turnOrder.advanceTurn(state, 1)
  assert.equal(state.activeIndex, 2)

  // Skipping active player (Asha, index 2) advances to Sam (index 3)
  state = turnOrder.toggleSkip(state, 2)
  assert.equal(state.activeIndex, 3)
  assert.equal(state.round, 1)

  // Skip remaining active players (Sam, Maya) -> all skipped
  state = turnOrder.toggleSkip(state, 3) // advances to Maya (index 0), round 2
  assert.equal(state.activeIndex, 0)
  assert.equal(state.round, 2)

  state = turnOrder.toggleSkip(state, 0) // all skipped
  assert.equal(turnOrder.countActivePlayers(state.entries), 0)
  assert.equal(turnOrder.canGoPrevious(state), false)
  assert.equal(turnOrder.getNextActiveIndex(state.entries, state.activeIndex), null)

  // Unskip Leo (index 1) -> Leo becomes active immediately
  state = turnOrder.toggleSkip(state, 1)
  assert.equal(turnOrder.countActivePlayers(state.entries), 1)
  assert.equal(state.activeIndex, 1)
})

test('Navbar places Turn Order directly beside Buzzer in desktop and mobile nav', () => {
  const navbarSrc = fs.readFileSync(
    path.join(__dirname, '..', 'components/ui/Navbar.tsx'),
    'utf8'
  )
  const buzzerMatches = [...navbarSrc.matchAll(/href="\/games\/buzzer"/g)]
  const turnOrderMatches = [...navbarSrc.matchAll(/href="\/turn-order"/g)]

  assert.equal(buzzerMatches.length, 2, 'Expected Buzzer in both desktop and mobile nav')
  assert.equal(turnOrderMatches.length, 2, 'Expected Turn Order in both desktop and mobile nav')

  for (let i = 0; i < 2; i++) {
    const gap = turnOrderMatches[i].index - buzzerMatches[i].index
    assert.ok(gap > 0 && gap < 600, `Turn Order should appear directly after Buzzer (match ${i + 1})`)
  }
})
