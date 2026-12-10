import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import prisma from '@/lib/db'
import { authOptions } from '@/lib/auth'
import { normalizeDisplayName, resolveUserDisplayName } from '@/lib/display-name'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const PROFILE_UPDATE_LIMIT = { limit: 20, windowMs: 15 * 60 * 1000 }

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const email = session.user.email.trim().toLowerCase()
  const user = await prisma.user.findUnique({
    where: { email },
    select: { email: true, displayName: true },
  })
  if (!user) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404, headers: NO_STORE })
  }

  return NextResponse.json(
    {
      email: user.email,
      displayName: user.displayName,
      name: resolveUserDisplayName(user.displayName, user.email),
    },
    { headers: NO_STORE }
  )
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const email = session.user.email.trim().toLowerCase()
  const rate = checkRateLimit(`user:profile:${email}`, PROFILE_UPDATE_LIMIT)
  if (!rate.ok) {
    return NextResponse.json(
      { error: 'Too many profile updates. Please try again later.' },
      {
        status: 429,
        headers: { ...NO_STORE, 'Retry-After': String(rate.retryAfterSeconds) },
      }
    )
  }

  const body = await request.json().catch(() => null)
  const parsed = normalizeDisplayName(body?.displayName)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE })
  }

  const updated = await prisma.user.update({
    where: { email },
    data: { displayName: parsed.value },
    select: { email: true, displayName: true },
  })

  return NextResponse.json(
    {
      ok: true,
      email: updated.email,
      displayName: updated.displayName,
      name: resolveUserDisplayName(updated.displayName, updated.email),
    },
    { headers: NO_STORE }
  )
}
