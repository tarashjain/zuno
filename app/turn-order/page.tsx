import type { Metadata } from 'next'
import TurnOrder from '@/components/TurnOrder'

export const metadata: Metadata = {
  title: 'Turn Order — Zuno',
  description: 'Enter player names, shuffle a fair random turn order, and track whose turn is up next.',
}

export default function TurnOrderPage() {
  return <TurnOrder />
}
