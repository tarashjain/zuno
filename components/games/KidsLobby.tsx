'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { BTN } from '@/components/games/GameUI'

export function KidsGameBar({
  slug,
  name,
  emoji,
  meta,
  right,
}: {
  slug: string
  name: string
  emoji: string
  meta?: string
  right?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b-2 border-[var(--ink)]">
      <div className="flex items-center gap-2.5 min-w-0">
        <Link href={`/games/${slug}`} className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] hover:text-[var(--accent)] transition-colors shrink-0">
          ← Rules
        </Link>
        <span className="text-[var(--border)]">|</span>
        <span className="font-black text-base sm:text-lg truncate">
          {emoji} {name}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {meta && (
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-[var(--cream)] border border-[var(--border)] text-[var(--ink)]">
            {meta}
          </span>
        )}
        {right}
      </div>
    </header>
  )
}

export function KidsLobby({
  slug,
  name,
  emoji,
  subtitle,
  minPlayers = 1,
  maxPlayers = 8,
  players,
  onPlayersChange,
  onStart,
  settings,
}: {
  slug: string
  name: string
  emoji: string
  subtitle: string
  minPlayers?: number
  maxPlayers?: number
  players: string[]
  onPlayersChange: (next: string[]) => void
  onStart: () => void
  settings?: ReactNode
}) {
  const [inputName, setInputName] = useState('')
  const [addError, setAddError] = useState('')

  const handleAdd = () => {
    const trimmed = inputName.trim()
    if (!trimmed || players.length >= maxPlayers) return
    if (players.some(p => p.toLowerCase() === trimmed.toLowerCase())) {
      setAddError(`"${trimmed}" is already added — use a different name.`)
      return
    }
    setAddError('')
    onPlayersChange([...players, trimmed])
    setInputName('')
  }

  return (
    <main className="max-w-2xl mx-auto p-5 md:p-10">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-6 pb-4 border-b-2 border-[var(--ink)]">
        <div className="flex items-baseline gap-2.5">
          <Link href="/" className="text-3xl font-extrabold tracking-tight leading-none">
            ZU<span className="text-[var(--accent)]">N</span>O
          </Link>
          <span className="text-[var(--muted)] font-semibold text-sm">| {name}</span>
        </div>
        <Link href={`/games/${slug}`} className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] hover:text-[var(--accent)] transition-colors">
          ← Rules
        </Link>
      </div>

      <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-4 mb-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--accent)]">🪁 Kids n Play</p>
          <p className="text-sm font-semibold mt-1 text-[var(--ink)]">{subtitle}</p>
        </div>
        <span className="text-4xl shrink-0">{emoji}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5">
          <h2 className="text-lg font-extrabold mb-4">Add Player</h2>
          <div className="flex flex-col gap-3">
            <input
              type="text"
              placeholder="Player name…"
              value={inputName}
              maxLength={24}
              onChange={e => { setInputName(e.target.value); setAddError('') }}
              onKeyDown={e => e.key === 'Enter' && handleAdd()}
              className="p-3 border-2 border-[var(--border)] rounded-xl bg-[var(--paper)] font-semibold outline-none focus:border-[var(--accent)] transition-colors"
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={!inputName.trim() || players.length >= maxPlayers}
              className={BTN.success}
            >
              Add Player
            </button>
            {addError && <p role="alert" className="text-xs font-bold text-[var(--red)] text-center">{addError}</p>}
          </div>
        </div>

        <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-5">
          <h2 className="text-lg font-extrabold mb-4">
            Players <span className="text-[var(--muted)] font-semibold text-base">({players.length})</span>
          </h2>
          {players.length === 0 ? (
            <p className="text-sm text-[var(--muted)] font-semibold mb-4">
              {minPlayers > 1 ? `Add at least ${minPlayers} players to begin…` : 'No players yet…'}
            </p>
          ) : (
            <ul className="space-y-2 mb-4">
              {players.map((playerName, i) => (
                <li key={playerName} className="flex items-center justify-between gap-2 font-bold bg-white border-2 border-[var(--border)] rounded-xl px-3 py-2">
                  <span className="flex items-center gap-2 truncate"><span>👤</span> {playerName}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${playerName}`}
                    onClick={() => onPlayersChange(players.filter((_, j) => j !== i))}
                    className="shrink-0 w-7 h-7 flex items-center justify-center rounded-full text-[var(--muted)] hover:bg-red-100 hover:text-red-600 transition-colors text-lg leading-none"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}

          {settings}

          <button
            type="button"
            onClick={onStart}
            disabled={players.length < minPlayers}
            className={`w-full ${BTN.primary}`}
          >
            Start Game →
          </button>
        </div>
      </div>

      <p className="text-center text-xs text-[var(--muted)] font-semibold mt-6">
        Add everyone playing on this device, then hit Start Game.
      </p>
    </main>
  )
}
