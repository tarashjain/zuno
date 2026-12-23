'use client'

import { useRef, useState } from 'react'
import ShareLinkButton from '@/components/ui/ShareLinkButton'
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  advanceTurn,
  canGoPrevious,
  countActivePlayers,
  getNextActiveIndex,
  moveEntry,
  reverseOrder,
  shuffleOrder,
  toggleSkip,
  type PlayerInput,
  type TurnOrderState,
} from '@/lib/turn-order'

const COLORS = ['#e8430a', '#62745c', '#b38a51', '#77738e', '#b66c70', '#507f89']

export default function TurnOrder() {
  const nextId = useRef(3)
  const [players, setPlayers] = useState<PlayerInput[]>([
    { id: 1, name: '' },
    { id: 2, name: '' },
  ])
  const [order, setOrder] = useState<TurnOrderState | null>(null)
  const [dirty, setDirty] = useState(false)

  const allNamed = players.length >= MIN_PLAYERS && players.every(player => player.name.trim().length > 0)
  const activeCount = order ? countActivePlayers(order.entries) : 0
  const currentEntry = order && activeCount > 0 ? order.entries[order.activeIndex] : null
  const nextIdx = order ? getNextActiveIndex(order.entries, order.activeIndex) : null
  const nextEntry = order && nextIdx !== null ? order.entries[nextIdx] : null

  function updatePlayer(id: number, name: string) {
    setPlayers(current => current.map(player => (player.id === id ? { ...player, name } : player)))
    if (order) setDirty(true)
  }

  function addPlayer() {
    if (players.length >= MAX_PLAYERS) return
    setPlayers(current => [...current, { id: nextId.current++, name: '' }])
    if (order) setDirty(true)
  }

  function removePlayer(id: number) {
    if (players.length <= MIN_PLAYERS) return
    setPlayers(current => current.filter(player => player.id !== id))
    if (order) setDirty(true)
  }

  function handleShuffle() {
    if (!allNamed) return
    setOrder(previous => shuffleOrder(players, previous?.shuffleCount ?? 0))
    setDirty(false)
  }

  function handleReset() {
    setOrder(null)
    setDirty(false)
  }

  return (
    <main className="max-w-6xl mx-auto px-4 py-10 sm:px-6 md:py-16">
      <header className="mb-10 md:mb-14 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-[var(--accent)] mb-4">Fair &amp; square</p>
          <h1 className="text-5xl sm:text-7xl font-extrabold tracking-tighter">
            Turn Order<span className="text-[var(--accent)]">.</span>
          </h1>
          <p className="mt-5 text-[var(--muted)] text-lg max-w-lg">
            Add everyone at the table, deal out random numbers, and keep turns moving smoothly.
          </p>
        </div>
        <div className="shrink-0">
          <ShareLinkButton title="Turn Order" text="Shuffle a fair turn order on Zuno!" />
        </div>
      </header>

      <div className="grid lg:grid-cols-[1fr_1.15fr] gap-6 items-start">
        <section
          aria-labelledby="players-heading"
          className="min-w-0 bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-5 sm:p-8 shadow-sm"
        >
          <div className="flex items-center justify-between gap-3 mb-6">
            <h2 id="players-heading" className="text-xl font-bold">Who&apos;s playing?</h2>
            <span className="text-xs text-[var(--muted)] tabular-nums">
              {players.length} / {MAX_PLAYERS}
            </span>
          </div>

          <div className="space-y-3">
            {players.map((player, index) => (
              <div key={player.id} className="flex items-center gap-2 sm:gap-3">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: COLORS[index % COLORS.length] }}
                />
                <input
                  aria-label={`Player ${index + 1}`}
                  value={player.name}
                  maxLength={60}
                  placeholder={`Player ${index + 1}${index === 0 ? ', e.g. Maya' : index === 1 ? ', e.g. Leo' : ''}`}
                  onChange={event => updatePlayer(player.id, event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' && index === players.length - 1 && player.name.trim()) {
                      event.preventDefault()
                      addPlayer()
                    }
                  }}
                  className="min-w-0 flex-1 bg-[var(--paper)] border border-[var(--border)] rounded-xl px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <button
                  type="button"
                  disabled={players.length <= MIN_PLAYERS}
                  aria-label={`Remove player ${index + 1}`}
                  onClick={() => removePlayer(player.id)}
                  className="w-9 h-11 shrink-0 rounded-lg text-xl text-[var(--muted)] hover:bg-[var(--surface2)] hover:text-[var(--red)] disabled:opacity-25 disabled:cursor-not-allowed"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={players.length >= MAX_PLAYERS}
            onClick={addPlayer}
            className="mt-4 w-full py-3 border border-dashed border-[var(--border)] rounded-xl text-sm font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            + Add a player
          </button>

          <button
            type="button"
            onClick={handleShuffle}
            disabled={!allNamed}
            className="mt-5 w-full rounded-2xl bg-[var(--accent)] text-white font-bold py-4 hover:brightness-110 transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {order ? 'Reshuffle Turn Order ↻' : 'Shuffle Turn Order →'}
          </button>

          <p className="mt-3 text-xs text-[var(--muted)] text-center">
            {!allNamed
              ? 'Enter a name for every player to shuffle.'
              : dirty
                ? 'Player list changed — shuffle to apply updates.'
                : 'Uses cryptographic randomness for an unbiased draw.'}
          </p>
        </section>

        <section
          aria-label="Turn sequence"
          className="lg:sticky lg:top-24 bg-[var(--surface2)] border border-[var(--border)] rounded-3xl p-5 sm:p-8"
        >
          {!order ? (
            <div className="py-12 text-center">
              <p className="text-4xl mb-4" aria-hidden="true">🔀</p>
              <h2 className="text-2xl font-bold tracking-tight">Ready when you are.</h2>
              <p className="mt-2 text-sm text-[var(--muted)] max-w-sm mx-auto">
                Add 2–{MAX_PLAYERS} players on the left and shuffle to assign random numbers and start tracking turns.
              </p>
            </div>
          ) : (
            <div>
              {dirty && (
                <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 flex items-center justify-between gap-2">
                  <span>Player list edited.</span>
                  <button
                    type="button"
                    disabled={!allNamed}
                    onClick={handleShuffle}
                    className="underline font-bold disabled:opacity-40"
                  >
                    Reshuffle now
                  </button>
                </div>
              )}

              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 text-center mb-5" aria-live="polite">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">
                  <span>Round {order.round}</span>
                  <span>
                    {activeCount} of {order.entries.length} active
                  </span>
                </div>
                {currentEntry ? (
                  <>
                    <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent)]">Now Playing</p>
                    <div className="mt-2 flex items-center justify-center gap-2.5">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--accent)] text-white text-sm font-extrabold tabular-nums">
                        {order.activeIndex + 1}
                      </span>
                      <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight break-words">
                        {currentEntry.name}
                      </h2>
                    </div>
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      {nextEntry
                        ? `Up next: #${(nextIdx ?? 0) + 1} ${nextEntry.name}`
                        : 'Only one active player remaining'}
                    </p>
                  </>
                ) : (
                  <div className="py-2">
                    <h2 className="text-xl font-bold">All players skipped</h2>
                    <p className="mt-1 text-xs text-[var(--muted)]">Unskip a player below to resume turns.</p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 mb-3">
                <button
                  type="button"
                  disabled={!canGoPrevious(order)}
                  onClick={() => setOrder(current => (current ? advanceTurn(current, -1) : null))}
                  className="py-3 px-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  ← Previous
                </button>
                <button
                  type="button"
                  disabled={activeCount === 0}
                  onClick={() => setOrder(current => (current ? advanceTurn(current, 1) : null))}
                  className="py-3 px-4 rounded-xl bg-[var(--accent)] text-white text-sm font-bold hover:brightness-110 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  Next Turn →
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 mb-5">
                <button
                  type="button"
                  disabled={!allNamed}
                  onClick={handleShuffle}
                  className="flex-1 py-2 px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 transition-colors"
                >
                  ↻ Reshuffle
                </button>
                <button
                  type="button"
                  onClick={() => setOrder(current => (current ? reverseOrder(current) : null))}
                  className="flex-1 py-2 px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  ⇅ Reverse
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="py-2 px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold text-[var(--muted)] hover:border-[var(--red)] hover:text-[var(--red)] transition-colors"
                >
                  Clear
                </button>
              </div>

              <ol className="space-y-2" aria-label="Numbered turn order">
                {order.entries.map((entry, index) => {
                  const isCurrent = activeCount > 0 && index === order.activeIndex
                  return (
                    <li
                      key={entry.id}
                      className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 border transition-colors ${
                        isCurrent
                          ? 'bg-[var(--cream)] border-[var(--accent)] shadow-sm'
                          : 'bg-[var(--surface)] border-[var(--border)]'
                      } ${entry.skipped ? 'opacity-55' : ''}`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold tabular-nums shrink-0 ${
                          isCurrent
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--surface2)] text-[var(--muted)]'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className={`font-bold text-sm block truncate ${entry.skipped ? 'line-through' : ''}`}>
                          {entry.name}
                        </span>
                      </div>
                      {isCurrent && (
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--accent)] text-white shrink-0">
                          Up
                        </span>
                      )}
                      {entry.skipped && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--surface2)] text-[var(--muted)] shrink-0">
                          Skipped
                        </span>
                      )}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          aria-label={`Move ${entry.name} up`}
                          onClick={() => setOrder(current => (current ? moveEntry(current, index, -1) : null))}
                          className="w-7 h-7 rounded-lg text-xs font-bold bg-[var(--surface2)] hover:text-[var(--accent)] disabled:opacity-25 disabled:cursor-not-allowed"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={index === order.entries.length - 1}
                          aria-label={`Move ${entry.name} down`}
                          onClick={() => setOrder(current => (current ? moveEntry(current, index, 1) : null))}
                          className="w-7 h-7 rounded-lg text-xs font-bold bg-[var(--surface2)] hover:text-[var(--accent)] disabled:opacity-25 disabled:cursor-not-allowed"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          aria-label={entry.skipped ? `Unskip ${entry.name}` : `Skip ${entry.name}`}
                          onClick={() => setOrder(current => (current ? toggleSkip(current, index) : null))}
                          className="px-2 h-7 rounded-lg text-xs font-bold bg-[var(--surface2)] hover:text-[var(--accent)]"
                        >
                          {entry.skipped ? 'Unskip' : 'Skip'}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
