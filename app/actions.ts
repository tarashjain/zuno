'use server'
import prisma from '@/lib/db'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getKidsGame } from '@/lib/kids-games'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateRoomCode } from '@/lib/room-code'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

const JOIN_CODE_RATE_LIMIT = { limit: 30, windowMs: 5 * 60 * 1000 }

export async function createUniqueRoomCode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateRoomCode()
    const existing = await prisma.gameSession.findUnique({ where: { code }, select: { id: true } })
    if (!existing) return code
  }
  throw new Error('Could not generate a unique room code')
}

export async function createGameSession(formData: FormData) {
  const authSession = await getServerSession(authOptions)
  if (!authSession?.user?.email) redirect('/auth/signin')

  const gameId = parseInt(formData.get('gameId') as string)
  if (!Number.isInteger(gameId)) redirect('/')

  const game = await prisma.game.findUnique({ where: { id: gameId }, select: { id: true, slug: true } })
  if (!game) throw new Error('Game not found')
  if (game.slug === 'cashier') redirect('/games/cashier/new')
  if (getKidsGame(game.slug)) redirect(`/games/${game.slug}/play`)

  const hostEmail = authSession.user.email.trim().toLowerCase()
  const code = await createUniqueRoomCode()
  const session = await prisma.gameSession.create({
    data: { gameId, code, status: 'lobby', hostEmail },
    select: { id: true },
  })
  redirect(`/room/${session.id}`)
}

export async function joinRoomByCode(formData: FormData) {
  const ip = getClientIp(headers())
  if (!checkRateLimit(`room:join-code:${ip}`, JOIN_CODE_RATE_LIMIT).ok) {
    redirect('/join?error=ratelimit')
  }

  const raw = (formData.get('code') as string) || ''
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')

  if (!code) redirect('/join?error=empty')
  if (code.length > 12) redirect(`/join?error=notfound&code=${encodeURIComponent(code.slice(0, 12))}`)

  const session = await prisma.gameSession.findUnique({ where: { code }, select: { id: true } })

  if (!session) redirect(`/join?error=notfound&code=${encodeURIComponent(code)}`)

  redirect(`/room/${session.id}`)
}
