const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const rateLimit = loadTs('lib/rate-limit.ts')
const roomExpiry = loadTs('lib/room-expiry.ts')
const tokens = loadTs('lib/player-token.ts')
const displayName = loadTs('lib/display-name.ts')

test('rate limiter enforces window, resets on expiry or clear, evicts past maxBuckets, and parses client IPs', () => {
  rateLimit.clearRateLimitStore()
  const t0 = 1_800_000_000_000

  assert.equal(rateLimit.checkRateLimit('k1', { limit: 2, windowMs: 10_000, now: t0 }).ok, true)
  assert.equal(rateLimit.checkRateLimit('k1', { limit: 2, windowMs: 10_000, now: t0 + 100 }).ok, true)
  const blocked = rateLimit.checkRateLimit('k1', { limit: 2, windowMs: 10_000, now: t0 + 200 })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.remaining, 0)
  assert.equal(blocked.retryAfterSeconds, 10)

  // Window expiration allows requests again
  assert.equal(rateLimit.checkRateLimit('k1', { limit: 2, windowMs: 10_000, now: t0 + 10_001 }).ok, true)

  // Explicit reset clears active counter
  assert.equal(rateLimit.checkRateLimit('k1', { limit: 2, windowMs: 10_000, now: t0 + 10_002 }).ok, true)
  assert.equal(rateLimit.checkRateLimit('k1', { limit: 2, windowMs: 10_000, now: t0 + 10_003 }).ok, false)
  rateLimit.resetRateLimit('k1')
  assert.equal(rateLimit.checkRateLimit('k1', { limit: 2, windowMs: 10_000, now: t0 + 10_004 }).ok, true)

  // Bounded memory eviction works cleanly
  rateLimit.clearRateLimitStore()
  for (let i = 0; i < 6; i++) {
    assert.equal(rateLimit.checkRateLimit(`evict-${i}`, { limit: 1, windowMs: 60_000, now: t0 }, 3).ok, true)
  }
  // Oldest key evict-0 was evicted, so it is allowed again
  assert.equal(rateLimit.checkRateLimit('evict-0', { limit: 1, windowMs: 60_000, now: t0 }, 3).ok, true)

  // Header extraction works for Web Headers-like and plain objects
  assert.equal(rateLimit.getClientIp({ get: n => (n === 'x-forwarded-for' ? '203.0.113.5, 10.0.0.1' : null) }), '203.0.113.5')
  assert.equal(rateLimit.getClientIp({ 'x-real-ip': '198.51.100.2' }), '198.51.100.2')
  assert.equal(rateLimit.getClientIp(undefined), 'unknown')
})

test('registration route validates bounds, handles P2002 race as 409, and enforces rate limiting', async () => {
  rateLimit.clearRateLimitStore()
  let createCalls = 0
  let throwUnique = false

  const nextResponse = {
    json(body, init = {}) {
      return { status: init.status ?? 200, headers: init.headers ?? {}, body }
    },
  }

  const route = loadTs('app/api/auth/register/route.ts', {
    bcryptjs: { hash: async () => 'hashed' },
    'next/server': { NextResponse: nextResponse },
    '@/lib/db': {
      user: {
        findUnique: async () => null,
        create: async () => {
          createCalls++
          if (throwUnique) {
            const err = new Error('Unique constraint failed')
            err.code = 'P2002'
            throw err
          }
          return { id: 'u1' }
        },
      },
    },
    '@/lib/rate-limit': rateLimit,
    '@/lib/display-name': displayName,
  })

  const makeReq = (body, ip = '203.0.113.9') => ({
    headers: { get: name => (name === 'x-forwarded-for' ? ip : null) },
    json: async () => body,
  })

  // Password too long (>128) rejected before bcrypt/DB
  const longPwd = await route.POST(makeReq({ email: 'a@example.com', password: 'x'.repeat(129) }, '198.51.100.1'))
  assert.equal(longPwd.status, 400)
  assert.equal(longPwd.headers['Cache-Control'], 'no-store')
  assert.equal(createCalls, 0)

  // Concurrent P2002 unique violation returns 409 (not 500)
  throwUnique = true
  const conflict = await route.POST(makeReq({ email: 'race@example.com', password: 'password123' }, '198.51.100.2'))
  assert.equal(conflict.status, 409)
  assert.equal(conflict.headers['Cache-Control'], 'no-store')
  throwUnique = false

  // Rate limit blocks 11th request from same IP with 429 + Retry-After
  for (let i = 0; i < 10; i++) {
    const res = await route.POST(makeReq({ email: `u${i}@example.com`, password: 'password123' }, '203.0.113.44'))
    assert.equal(res.status, 201)
  }
  const limited = await route.POST(makeReq({ email: 'extra@example.com', password: 'password123' }, '203.0.113.44'))
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers['Retry-After']) >= 1)
  assert.equal(limited.headers['Cache-Control'], 'no-store')
})

test('joinRoomByCode enforces per-IP rate limiting before querying the database', async () => {
  rateLimit.clearRateLimitStore()
  let dbLookups = 0
  let lastRedirect = null

  const actions = loadTs('app/actions.ts', {
    '@/lib/db': { gameSession: { findUnique: async () => { dbLookups++; return null } } },
    'next/headers': { headers: () => ({ get: name => (name === 'x-forwarded-for' ? '198.51.100.77' : null) }) },
    'next/navigation': { redirect(url) { lastRedirect = url; throw new Error(`REDIRECT:${url}`) } },
    '@/lib/kids-games': { getKidsGame: () => undefined },
    'next-auth': { getServerSession: async () => null },
    '@/lib/auth': { authOptions: {} },
    '@/lib/room-code': { generateRoomCode: () => 'ABCDEF' },
    '@/lib/rate-limit': rateLimit,
    '@/lib/display-name': displayName,
  })

  const fd = new Map([['code', 'ABCDEF']])
  for (let i = 0; i < 30; i++) {
    await assert.rejects(actions.joinRoomByCode(fd), /REDIRECT:\/join\?error=notfound/)
  }
  assert.equal(dbLookups, 30)

  await assert.rejects(actions.joinRoomByCode(fd), /REDIRECT:\/join\?error=ratelimit/)
  assert.equal(lastRedirect, '/join?error=ratelimit')
  assert.equal(dbLookups, 30)
})

test('setBoardState rejects non-object and oversized (>64KB) payloads', async () => {
  let writes = 0
  const { setBoardState } = loadTs('app/actions/board.ts', {
    '@/lib/db': { gameSession: { update: async () => { writes++ } } },
    'next/cache': { revalidatePath() {} },
    '@/lib/room-auth': { requireRoomActor: async () => ({ room: { status: 'active', game: { slug: 'farkle' } } }) },
  })

  await assert.rejects(setBoardState('room', ['not-an-object']), /JSON object or null/)
  await assert.rejects(setBoardState('room', 'raw-string'), /JSON object or null/)
  await assert.rejects(setBoardState('room', { huge: 'a'.repeat(70_000) }), /too large/)
  assert.equal(writes, 0)

  await setBoardState('room', { round: 2 })
  await setBoardState('room', null)
  assert.equal(writes, 2)
})

test('score actions enforce note length, duplicate round players, 30-player room cap, and case-insensitive host checks', async () => {
  const room = { status: 'active', mode: 'local', hostEmail: 'Host@Example.com', game: { slug: 'score-keeper' }, _count: { players: 30 } }
  const scoreActions = loadTs('app/actions/score.ts', {
    '@/lib/db': {
      gameSession: { findUnique: async () => room },
      sessionPlayer: {
        findFirst: async () => ({ id: 1 }),
        findMany: async () => [{ id: 1 }, { id: 2 }],
      },
      score: { create: async () => {}, createMany: async () => {} },
    },
    'next/cache': { revalidatePath() {} },
    'next/navigation': { redirect() {} },
    'next/headers': { cookies: () => ({ get: () => undefined, set() {} }) },
    'next-auth': { getServerSession: async () => ({ user: { email: 'host@example.com' } }) },
    '@/lib/auth': { authOptions: {} },
    '@/lib/player-token': tokens,
    '@/lib/room-auth': { requireRoomActor: async () => ({ room }), requireRoomHost: async () => ({ room }), playerCookieName: id => `zuno_player_${id}` },
  })

  await assert.rejects(scoreActions.submitScore('room', 1, 10, 1, 'x'.repeat(201)), /200 characters/)
  await assert.rejects(
    scoreActions.submitRoundScores('room', 1, [{ playerId: 1, points: 5 }, { playerId: 1, points: 10 }]),
    /Duplicate player/
  )

  // Room cap blocks 31st player
  room.status = 'lobby'
  const capped = await scoreActions.joinSession('room', 'Player 31')
  assert.equal(capped.ok, false)
  assert.match(capped.reason, /maximum of 30/)

  // Case-insensitive host email match in room-auth
  const { resolveRoomActor } = loadTs('lib/room-auth.ts', {
    '@/lib/db': {},
    'next/headers': { cookies: () => ({ get: () => undefined }) },
    'next-auth': { getServerSession: async () => ({ user: { email: 'HOST@example.com' } }) },
    '@/lib/auth': { authOptions: {} },
    '@/lib/player-token': tokens,
  })
  const actor = await resolveRoomActor({ id: 'room', hostEmail: 'host@example.com' }, { includePlayer: false })
  assert.equal(actor.isHost, true)
  assert.equal(actor.authorized, true)
})

test('board polling route expires stale active games atomically while exempting Cashier and Score Keeper', async () => {
  const nextResponse = {
    json(body, init = {}) {
      return { status: init.status ?? 200, headers: init.headers ?? {}, body }
    },
  }

  let slug = 'farkle'
  let expireWrites = 0
  const staleCreatedAt = new Date(Date.now() - 3 * 60 * 60 * 1000)

  const boardRoute = loadTs('app/api/room/[id]/board/route.ts', {
    'next/server': { NextResponse: nextResponse },
    '@/lib/db': {
      gameSession: {
        findUnique: async () => ({
          status: 'active',
          createdAt: staleCreatedAt,
          boardState: { turn: 1 },
          game: { slug },
          players: [{ id: 1, guestName: 'Sam', scores: [] }],
        }),
        updateMany: async ({ where, data }) => {
          assert.equal(where.id, 'room-1')
          assert.equal(data.status, 'completed')
          expireWrites++
          return { count: 1 }
        },
      },
    },
    '@/lib/room-auth': { getRoomActor: async () => ({ authorized: true }) },
    '@/lib/room-expiry': roomExpiry,
  })

  // Stale Farkle room expires atomically
  const res1 = await boardRoute.GET({}, { params: { id: 'room-1' } })
  assert.equal(res1.status, 200)
  assert.equal(res1.body.status, 'completed')
  assert.equal(expireWrites, 1)

  // Cashier and Score Keeper never expire
  for (const exemptSlug of ['cashier', 'score-keeper']) {
    slug = exemptSlug
    const res = await boardRoute.GET({}, { params: { id: 'room-1' } })
    assert.equal(res.body.status, 'active')
  }
  assert.equal(expireWrites, 1)
})

test('next.config.js disables X-Powered-By and sets baseline security headers', async () => {
  const config = require('../next.config.js')
  assert.equal(config.poweredByHeader, false)
  const rules = await config.headers()
  assert.ok(Array.isArray(rules) && rules.length >= 1)
  const keys = new Set(rules[0].headers.map(h => h.key))
  for (const expected of [
    'X-Content-Type-Options',
    'X-Frame-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'Strict-Transport-Security',
  ]) {
    assert.ok(keys.has(expected), `Missing header: ${expected}`)
  }
})

test('generateRoomCode always produces strictly 6 numeric digits', () => {
  const roomCode = loadTs('lib/room-code.ts')
  for (let i = 0; i < 100; i++) {
    const code = roomCode.generateRoomCode()
    assert.match(code, /^\d{6}$/)
  }
})
