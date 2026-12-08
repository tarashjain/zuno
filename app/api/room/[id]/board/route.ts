import { NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { getRoomActor } from '@/lib/room-auth'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const actor = await getRoomActor(params.id)
  if (!actor.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const session = await prisma.gameSession.findUnique({
    where: { id: params.id },
    select: {
      boardState: true,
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
    return NextResponse.json(null, { status: 404 })
  }

  return NextResponse.json(
    {
      boardState: session.boardState,
      players: session.players,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
