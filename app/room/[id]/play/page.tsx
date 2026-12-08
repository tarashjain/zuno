import Link from 'next/link'
import prisma from '@/lib/db'
import { notFound, redirect } from 'next/navigation'
import FarkleBoard from '@/components/games/FarkleBoard'
import JudgementBoard from '@/components/games/JudgementBoard'
import HundredPointsBoard from '@/components/games/HundredPointsBoard'
import ImposterBoard from '@/components/games/ImposterBoard'
import BollywoodCodenames from '@/components/games/BollywoodCodenames'
import FiveSecondRuleBoard from '@/components/games/FiveSecondRuleBoard'
import ScorekeeperBoard from '@/components/games/ScorekeeperBoard'
import WavelengthBoard from '@/components/games/WavelengthBoard'
import ScrabbleBoard from '@/components/games/ScrabbleBoard'
import BollywoodBeatsBoard from '@/components/games/BollywoodBeatsBoard'
import TabooBoard from '@/components/games/TabooBoard'
import MafiaBoard from '@/components/games/MafiaBoard'
import SpyfallBoard from '@/components/games/SpyfallBoard'
import { getRoomActor } from '@/lib/room-auth'
import PlayerRecovery from '@/components/room/PlayerRecovery'
import CashierBoard from '@/components/games/CashierBoard'
import type { CashierState } from '@/lib/cashier'

const GameComponents: Record<string, React.ElementType> = {
  farkle: FarkleBoard,
  '100-points': HundredPointsBoard,
  'judgement-card-game': JudgementBoard,
  imposter: ImposterBoard,
  'bollywood-code-names': BollywoodCodenames,
  '5-second-rule': FiveSecondRuleBoard,
  'score-keeper': ScorekeeperBoard,
  wavelength: WavelengthBoard,
  scrabble: ScrabbleBoard,
  'bollywood-beats': BollywoodBeatsBoard,
  taboo: TabooBoard,
  mafia: MafiaBoard,
  spyfall: SpyfallBoard,
}

export default async function PlayGame({ params }: { params: { id: string } }) {
  const actor = await getRoomActor(params.id)
  if (!actor.room) return notFound()
  if (!actor.authorized) redirect(`/room/${params.id}`)
  if (actor.room.status !== 'active') redirect(`/room/${params.id}`)

  if (actor.room.game.slug === 'cashier') {
    if (!actor.isHost || actor.room.mode !== 'local') return notFound()
    const cashierSession = await prisma.gameSession.findUnique({
      where: { id: params.id },
      select: { id: true, boardState: true },
    })
    const state = cashierSession?.boardState as CashierState | null
    if (!cashierSession || state?.kind !== 'cashier') return notFound()
    return <CashierBoard key={cashierSession.id} sessionId={cashierSession.id} initialState={state} />
  }

  const [session, words] = await Promise.all([
    prisma.gameSession.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        mode: true,
        status: true,
        boardState: true,
        game: { select: { name: true, slug: true } },
        players: {
          orderBy: { joinedAt: 'asc' },
          select: {
            id: true,
            guestName: true,
            scores: { select: { points: true, round: true, notes: true } },
          },
        },
      },
    }),
    actor.room.game.slug === '5-second-rule'
      ? prisma.fiveSecondRuleCard.findMany({ select: { id: true, word: true } })
      : Promise.resolve([]),
  ])

  if (!session) return notFound()
  if (session.status !== 'active') redirect(`/room/${params.id}`)

  const ActiveGame = GameComponents[session.game.slug]

  return (
    <main className="max-w-4xl mx-auto p-4 md:p-8">
      {/* Header */}
      <header className="flex flex-wrap justify-between items-center gap-3 mb-7 pb-4 border-b-2 border-[var(--ink)]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Link href="/" className="text-2xl font-extrabold tracking-tight leading-none">
            ZU<span className="text-[var(--accent)]">N</span>O
          </Link>
          <span className="text-[var(--muted)] font-semibold text-sm">| {session.game.name}</span>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--cream)] border border-[var(--border)] text-[var(--muted)]">
            {session.mode === 'local' ? 'Local' : 'Share Code'}
          </span>
        </div>
        <Link
          href={`/games/${session.game.slug}`}
          className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] hover:text-[var(--accent)] transition-colors"
        >
          ← Game Rules
        </Link>
      </header>

      {actor.isHost && session.mode === 'individual' && (
        <PlayerRecovery sessionId={session.id} players={session.players.map(player => ({ id: player.id, guestName: player.guestName }))} />
      )}

      {ActiveGame ? (
        <ActiveGame
          session={{ id: session.id, mode: session.mode }}
          players={session.players}
          words={words}
          isHost={actor.isHost}
          myPlayerId={actor.playerId}
          initialBoardState={session.boardState}
        />
      ) : (
        <div className="text-center py-20 text-[var(--muted)] font-semibold">
          Game UI not found for: {session.game.slug}
        </div>
      )}
    </main>
  )
}
