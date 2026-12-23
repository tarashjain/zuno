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

test('shuffleOrder trims names, preserves all players, and initializes round 1 at index 0', () => {
  const deterministic = turnOrder.shuffleOrder(SAMPLE_PLAYERS, 0, () => 0)
  assert.equal(deterministic.round, 1)
  assert.equal(deterministic.activeIndex, 0)
  assert.equal(deterministic.shuffleCount, 1)
  assert.deepEqual(
    deterministic.entries.map(e => e.name).sort(),
    ['Asha', 'Leo', 'Maya', 'Sam']
  )
  assert.ok(deterministic.entries.every(e => e.skipped === false))

  // Default crypto shuffle preserves all players
  const randomDraw = turnOrder.shuffleOrder(SAMPLE_PLAYERS, 1)
  assert.equal(randomDraw.shuffleCount, 2)
  assert.deepEqual(
    randomDraw.entries.map(e => e.name).sort(),
    ['Asha', 'Leo', 'Maya', 'Sam']
  )
})

test('advanceTurn steps forward and backward across rounds and never drops below round 1', () => {
  // Identity shuffle: j = i for every step
  let state = turnOrder.shuffleOrder(SAMPLE_PLAYERS, 0, max => max - 1)
  assert.deepEqual(state.entries.map(e => e.name), ['Maya', 'Leo', 'Asha', 'Sam'])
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

  state = turnOrder.advanceTurn(state, 1) // index 2 (Asha)
  state = turnOrder.advanceTurn(state, 1) // index 3 (Sam)
  assert.equal(state.activeIndex, 3)
  assert.equal(state.round, 1)

  state = turnOrder.advanceTurn(state, 1) // wraps to index 0 (Maya), round 2
  assert.equal(state.activeIndex, 0)
  assert.equal(state.round, 2)
  assert.equal(turnOrder.canGoPrevious(state), true)

  // Step backward from Round 2, index 0 returns to Round 1, index 3
  state = turnOrder.advanceTurn(state, -1)
  assert.equal(state.activeIndex, 3)
  assert.equal(state.round, 1)
})

test('moveEntry and reverseOrder reorder players while keeping the active player selected', () => {
  let state = turnOrder.shuffleOrder(SAMPLE_PLAYERS, 0, max => max - 1)
  state = turnOrder.advanceTurn(state, 1) // active: Leo (index 1)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')

  // Move active player down -> index 2
  state = turnOrder.moveEntry(state, 1, 1)
  assert.deepEqual(Array.from(state.entries, e => e.name), ['Maya', 'Asha', 'Leo', 'Sam'])
  assert.equal(state.activeIndex, 2)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')

  // Move adjacent player (Sam, index 3) up -> swaps with Leo -> Leo moves back to index 3
  state = turnOrder.moveEntry(state, 3, -1)
  assert.deepEqual(Array.from(state.entries, e => e.name), ['Maya', 'Asha', 'Sam', 'Leo'])
  assert.equal(state.activeIndex, 3)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')

  // Reverse order -> Leo is now index 0 and still active
  state = turnOrder.reverseOrder(state)
  assert.deepEqual(Array.from(state.entries, e => e.name), ['Leo', 'Sam', 'Asha', 'Maya'])
  assert.equal(state.activeIndex, 0)
  assert.equal(state.entries[state.activeIndex].name, 'Leo')
})

test('toggleSkip bypasses skipped players and recovers when unskipping from all-skipped', () => {
  let state = turnOrder.shuffleOrder(SAMPLE_PLAYERS, 0, max => max - 1)
  // Skip index 1 (Leo) while index 0 (Maya) is active
  state = turnOrder.toggleSkip(state, 1)
  assert.equal(state.activeIndex, 0)
  assert.equal(turnOrder.getNextActiveIndex(state.entries, state.activeIndex), 2)

  // Advance should jump over Leo to index 2 (Asha)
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
