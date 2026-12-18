const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const { buildRoomShareMessage } = loadTs('lib/share-text.ts')

test('buildRoomShareMessage includes both the 6-digit room code and clickable room URL', () => {
  const msg = buildRoomShareMessage('Buzzer', '837294', 'https://zuno.example/room/abc123')
  assert.match(msg, /Buzzer/)
  assert.match(msg, /837294/)
  assert.match(msg, /https:\/\/zuno\.example\/room\/abc123/)

  const codeOnly = buildRoomShareMessage('Mafia', '123456')
  assert.equal(codeOnly, 'Join my Mafia room on Zuno! Room code: 123456')
})
