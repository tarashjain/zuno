'use server'
import prisma from '@/lib/db'
import { revalidatePath } from 'next/cache'
import { Prisma } from '@prisma/client'
import { requireRoomActor } from '@/lib/room-auth'

const MAX_BOARD_STATE_BYTES = 64_000

export async function setBoardState(sessionId: string, state: unknown) {
  const { room } = await requireRoomActor(sessionId)
  if (room.status !== 'active') throw new Error('The game is not active.')
  if (!['farkle', '5-second-rule'].includes(room.game.slug)) {
    throw new Error('Use this game’s dedicated actions to update its board.')
  }
  if (state !== null) {
    if (typeof state !== 'object' || Array.isArray(state)) {
      throw new Error('Board state must be a JSON object or null.')
    }
    let serialized: string
    try {
      serialized = JSON.stringify(state)
    } catch {
      throw new Error('Board state could not be serialized.')
    }
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BOARD_STATE_BYTES) {
      throw new Error('Board state payload is too large.')
    }
  }
  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { boardState: state === null ? Prisma.JsonNull : (state as Prisma.InputJsonValue) },
  })
  revalidatePath(`/room/${sessionId}/play`)
}
