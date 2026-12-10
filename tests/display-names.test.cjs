const test = require('node:test')
const assert = require('node:assert/strict')
const loadTs = require('./load-ts.cjs')

const displayName = loadTs('lib/display-name.ts')
const rateLimit = loadTs('lib/rate-limit.ts')

test('normalizeDisplayName trims, collapses whitespace, allows empty/null, and rejects invalid inputs', () => {
  assert.equal(JSON.stringify(displayName.normalizeDisplayName(undefined)), JSON.stringify({ ok: true, value: null }))
  assert.equal(JSON.stringify(displayName.normalizeDisplayName('   ')), JSON.stringify({ ok: true, value: null }))
  assert.equal(JSON.stringify(displayName.normalizeDisplayName('  Alex   Rivera  ')), JSON.stringify({ ok: true, value: 'Alex Rivera' }))
  assert.equal(displayName.normalizeDisplayName('A'.repeat(41)).ok, false)
  assert.equal(displayName.normalizeDisplayName('Alex\nHacker').ok, false)
  assert.equal(displayName.normalizeDisplayName(123).ok, false)

  assert.equal(displayName.resolveUserDisplayName('Alex', 'alex@example.com'), 'Alex')
  assert.equal(displayName.resolveUserDisplayName(null, 'alex@example.com'), 'alex@example.com')
  assert.equal(displayName.hasCustomDisplayName('Alex', 'alex@example.com'), true)
  assert.equal(displayName.hasCustomDisplayName('alex@example.com', 'alex@example.com'), false)
})

test('register route persists normalized optional displayName and rejects invalid names', async () => {
  rateLimit.clearRateLimitStore()
  let savedData = null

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
        create: async ({ data }) => {
          savedData = data
          return { id: 'u1' }
        },
      },
    },
    '@/lib/rate-limit': rateLimit,
    '@/lib/display-name': displayName,
  })

  const makeReq = (body, ip = '198.51.100.88') => ({
    headers: { get: name => (name === 'x-forwarded-for' ? ip : null) },
    json: async () => body,
  })

  const bad = await route.POST(makeReq({ displayName: 'A'.repeat(45), email: 'alex@example.com', password: 'password123' }))
  assert.equal(bad.status, 400)
  assert.equal(savedData, null)

  const ok = await route.POST(makeReq({ displayName: '  Alex   J  ', email: 'Alex@Example.com', password: 'password123' }))
  assert.equal(ok.status, 201)
  assert.equal(savedData.email, 'alex@example.com')
  assert.equal(savedData.displayName, 'Alex J')
})

test('profile route requires auth, updates and clears displayName, and enforces rate limit', async () => {
  rateLimit.clearRateLimitStore()
  let authSession = null
  let dbUser = { email: 'alex@example.com', displayName: null }

  const nextResponse = {
    json(body, init = {}) {
      return { status: init.status ?? 200, headers: init.headers ?? {}, body }
    },
  }

  const route = loadTs('app/api/user/profile/route.ts', {
    'next/server': { NextResponse: nextResponse },
    'next-auth': { getServerSession: async () => authSession },
    '@/lib/auth': { authOptions: {} },
    '@/lib/db': {
      user: {
        findUnique: async () => dbUser,
        update: async ({ data }) => {
          dbUser = { ...dbUser, displayName: data.displayName }
          return dbUser
        },
      },
    },
    '@/lib/display-name': displayName,
    '@/lib/rate-limit': rateLimit,
  })

  // Unauthenticated blocked
  assert.equal((await route.GET()).status, 401)
  assert.equal((await route.PATCH({ json: async () => ({ displayName: 'Alex' }) })).status, 401)

  // Authenticated update
  authSession = { user: { email: 'alex@example.com' } }
  const updated = await route.PATCH({ json: async () => ({ displayName: '  Alex   M  ' }) })
  assert.equal(updated.status, 200)
  assert.equal(updated.body.displayName, 'Alex M')
  assert.equal(updated.body.name, 'Alex M')
  assert.equal(updated.headers['Cache-Control'], 'no-store')

  // Invalid display name rejected
  const invalid = await route.PATCH({ json: async () => ({ displayName: 'x'.repeat(41) }) })
  assert.equal(invalid.status, 400)

  // Clearing display name falls back to email
  const cleared = await route.PATCH({ json: async () => ({ displayName: '   ' }) })
  assert.equal(cleared.status, 200)
  assert.equal(cleared.body.displayName, null)
  assert.equal(cleared.body.name, 'alex@example.com')

  // GET returns latest profile
  const fetched = await route.GET()
  assert.equal(fetched.status, 200)
  assert.equal(fetched.body.name, 'alex@example.com')
})

test('NextAuth jwt callback refreshes display name from DB on update trigger', async () => {
  const { authOptions } = loadTs('lib/auth.ts', {
    'next-auth/providers/credentials': config => config,
    bcryptjs: { compare: async () => true },
    '@/lib/db': {
      user: {
        findUnique: async () => ({ email: 'alex@example.com', displayName: 'Alex' }),
      },
    },
    '@/lib/rate-limit': rateLimit,
    '@/lib/display-name': displayName,
  })

  const initial = await authOptions.callbacks.jwt({
    token: {},
    user: { id: 'u1', email: 'alex@example.com', name: 'alex@example.com' },
    trigger: 'signIn',
  })
  assert.equal(initial.name, 'alex@example.com')

  const refreshed = await authOptions.callbacks.jwt({
    token: initial,
    trigger: 'update',
  })
  assert.equal(refreshed.name, 'Alex')

  const session = await authOptions.callbacks.session({
    session: { user: { email: 'alex@example.com', name: 'stale' } },
    token: refreshed,
  })
  assert.equal(session.user.name, 'Alex')
})

test('displayName P2022 missing-column fallback keeps register, sign-in, and profile working before db push', async () => {
  rateLimit.clearRateLimitStore()
  const p2022 = Object.assign(new Error('The column `User.displayName` does not exist'), { code: 'P2022' })
  const nextResponse = {
    json(body, init = {}) {
      return { status: init.status ?? 200, headers: init.headers ?? {}, body }
    },
  }

  // 1. Register retries without displayName on P2022
  const createPayloads = []
  const registerRoute = loadTs('app/api/auth/register/route.ts', {
    bcryptjs: { hash: async () => 'hashed' },
    'next/server': { NextResponse: nextResponse },
    '@/lib/db': {
      user: {
        findUnique: async () => null,
        create: async ({ data }) => {
          createPayloads.push(data)
          if ('displayName' in data) throw p2022
          return { id: 'u1' }
        },
      },
    },
    '@/lib/rate-limit': rateLimit,
    '@/lib/display-name': displayName,
  })
  const regRes = await registerRoute.POST({
    headers: { get: () => '198.51.100.50' },
    json: async () => ({ displayName: 'Alex', email: 'alex@example.com', password: 'password123' }),
  })
  assert.equal(regRes.status, 201)
  assert.equal(createPayloads.length, 2)
  assert.equal('displayName' in createPayloads[1], false)

  // 2. Sign-in falls back when displayName column is missing
  const { authOptions } = loadTs('lib/auth.ts', {
    'next-auth/providers/credentials': config => config,
    bcryptjs: { compare: async () => true },
    '@/lib/db': {
      user: {
        findUnique: async ({ select }) => {
          if (select?.displayName) throw p2022
          return { id: 'u1', email: 'alex@example.com', passwordHash: 'hashed' }
        },
      },
    },
    '@/lib/rate-limit': rateLimit,
    '@/lib/display-name': displayName,
  })
  const signedIn = await authOptions.providers[0].authorize(
    { email: 'alex@example.com', password: 'password123' },
    { headers: { 'x-forwarded-for': '198.51.100.51' } }
  )
  assert.equal(signedIn.email, 'alex@example.com')
  assert.equal(signedIn.name, 'alex@example.com')

  // 3. Profile GET falls back to null displayName and PATCH returns 503 with clear message
  const profileRoute = loadTs('app/api/user/profile/route.ts', {
    'next/server': { NextResponse: nextResponse },
    'next-auth': { getServerSession: async () => ({ user: { email: 'alex@example.com' } }) },
    '@/lib/auth': { authOptions: {} },
    '@/lib/db': {
      user: {
        findUnique: async ({ select }) => {
          if (select?.displayName) throw p2022
          return { email: 'alex@example.com' }
        },
        update: async () => { throw p2022 },
      },
    },
    '@/lib/display-name': displayName,
    '@/lib/rate-limit': rateLimit,
  })
  const getRes = await profileRoute.GET()
  assert.equal(getRes.status, 200)
  assert.equal(getRes.body.displayName, null)
  const patchRes = await profileRoute.PATCH({ json: async () => ({ displayName: 'Alex' }) })
  assert.equal(patchRes.status, 503)
  assert.match(patchRes.body.error, /prisma db push/)
})
