import { notFound, redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import KidsPlayBoard from '@/components/games/KidsPlayBoard'
import HuePerfectBoard from '@/components/games/HuePerfectBoard'
import StroopBoard from '@/components/games/StroopBoard'
import SimonSaysBoard from '@/components/games/SimonSaysBoard'
import TwentyQuestionsBoard from '@/components/games/TwentyQuestionsBoard'
import { getKidsGame } from '@/lib/kids-games'

export default async function LocalGamePage({ params }: { params: { slug: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect(`/api/auth/signin?callbackUrl=/games/${params.slug}/play`)

  const game = getKidsGame(params.slug)
  if (!game) notFound()
  if (params.slug === 'hue-perfect') return <HuePerfectBoard />
  if (params.slug === 'say-the-color') return <StroopBoard />
  if (params.slug === 'simon-says') return <SimonSaysBoard />
  if (params.slug === 'twenty-questions') return <TwentyQuestionsBoard />
  return <KidsPlayBoard key={game.slug} game={game} />
}
