'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { endGameSession } from '@/app/actions/score'

export default function EndGameButton({ sessionId }: { sessionId: string }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = () => {
    setError(null)
    startTransition(async () => {
      try {
        const result = await endGameSession(sessionId)
        if (result.ok) {
          router.replace(`/room/${sessionId}`)
          router.refresh()
        } else {
          setError(result.reason ?? 'Could not end the game.')
          setConfirming(false)
        }
      } catch {
        setError('Could not end the game.')
        setConfirming(false)
      }
    })
  }

  if (confirming) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-bold text-[var(--muted)] hidden sm:inline">End game?</span>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={pending}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-[var(--red)] text-white hover:brightness-110 disabled:opacity-50 transition-all"
        >
          {pending ? 'Ending…' : 'Confirm'}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-white text-[var(--muted)] hover:text-[var(--ink)] transition-colors"
        >
          Cancel
        </button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs font-bold text-[var(--red)]">{error}</span>}
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-xs font-bold px-3 py-1.5 rounded-lg border border-[var(--border)] bg-white text-[var(--muted)] hover:border-[var(--red)] hover:text-[var(--red)] transition-colors"
      >
        End Game
      </button>
    </div>
  )
}
