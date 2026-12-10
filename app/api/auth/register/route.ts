import { hash } from 'bcryptjs'
import { NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'
import { isMissingColumnError, normalizeDisplayName } from '@/lib/display-name'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_EMAIL_LENGTH = 254
const MIN_PASSWORD_LENGTH = 8
const MAX_PASSWORD_LENGTH = 128
const REGISTER_RATE_LIMIT = { limit: 10, windowMs: 15 * 60 * 1000 }

function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'P2002'
}

export async function POST(request: Request) {
  const ip = getClientIp(request.headers)
  const rate = checkRateLimit(`auth:register:${ip}`, REGISTER_RATE_LIMIT)
  if (!rate.ok) {
    return NextResponse.json(
      { error: 'Too many registration attempts. Please try again later.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rate.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    )
  }

  const body = await request.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const nameResult = normalizeDisplayName(body?.displayName)

  if (!nameResult.ok) {
    return NextResponse.json(
      { error: nameResult.error },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return NextResponse.json(
      { error: 'Enter a valid email address.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) {
    return NextResponse.json(
      { error: 'An account with this email already exists.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    const passwordHash = await hash(password, 12)
    try {
      await prisma.user.create({
        data: { email, displayName: nameResult.value, passwordHash },
        select: { id: true },
      })
    } catch (createErr) {
      if (!isMissingColumnError(createErr)) throw createErr
      await prisma.user.create({
        data: { email, passwordHash },
        select: { id: true },
      })
    }
    return NextResponse.json({ ok: true }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    // Log the error server-side and return a safe client message
    // eslint-disable-next-line no-console
    console.error('Registration error:', err)
    return NextResponse.json(
      { error: 'Could not create account. Try again later.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
