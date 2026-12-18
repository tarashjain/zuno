import { NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { getRoomActor } from '@/lib/room-auth'
import { roomHasExpired } from '@/lib/room-expiry'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const actor = await getRoomActor(params.id)
  if (!actor.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const session = await prisma.gameSession.findUnique({
    where: { id: params.id },
    select: {
      status: true,
      createdAt: true,
      boardState: true,
      game: { select: { slug: true } },
      players: {
        orderBy: { joinedAt: 'asc' },
        select: {
          id: true,
          guestName: true,
          scores: { select: { points: true, round: true, notes: true } },
        },
      },
    },
  })

  if (!session) {
    return NextResponse.json(null, { status: 404, headers: NO_STORE })
  }

  let status = session.status
  if (roomHasExpired(session.game.slug, status, session.createdAt)) {
    await prisma.gameSession.updateMany({
      where: { id: params.id, status: { not: 'completed' } },
      data: { status: 'completed' },
    })
    status = 'completed'
  }

  return NextResponse.json(
    {
      status,
      serverNowMs: Date.now(),
      boardState: session.boardState,
      players: session.players,
    },
    { headers: NO_STORE }
  )
}
