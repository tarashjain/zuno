import { NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { roomHasExpired } from '@/lib/room-expiry'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await prisma.gameSession.findUnique({
    where: { id: params.id },
    select: {
      status: true,
      createdAt: true,
      game: { select: { slug: true } },
      players: {
        orderBy: { joinedAt: 'asc' },
        select: { id: true, guestName: true, ready: true },
      },
    },
  })

  if (!session) {
    return NextResponse.json(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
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
      players: session.players,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
