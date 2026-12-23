'use client'

import styles from '@/components/TurnOrder.module.css'
import {
  MAX_PLAYERS,
  canGoPrevious,
  countActivePlayers,
  getNextActiveIndex,
  type TurnOrderEntry,
  type TurnOrderState,
} from '@/lib/turn-order'

type TurnOrderListProps = {
  order: TurnOrderState | null
  isShuffling: boolean
  previewEntries: TurnOrderEntry[]
  revealKey: number
  rosterChanged: boolean
  allNamed: boolean
  onShuffle: () => void
  onReset: () => void
  onAdvance: (delta: 1 | -1) => void
  onReverse: () => void
  onMove: (index: number, direction: -1 | 1) => void
  onToggleSkip: (index: number) => void
}

export default function TurnOrderList({
  order,
  isShuffling,
  previewEntries,
  revealKey,
  rosterChanged,
  allNamed,
  onShuffle,
  onReset,
  onAdvance,
  onReverse,
  onMove,
  onToggleSkip,
}: TurnOrderListProps) {
  const activeCount = order ? countActivePlayers(order.entries) : 0
  const currentEntry = order && activeCount > 0 ? order.entries[order.activeIndex] : null
  const nextIdx = order ? getNextActiveIndex(order.entries, order.activeIndex) : null
  const nextEntry = order && nextIdx !== null ? order.entries[nextIdx] : null

  return (
    <section
      aria-label="Turn sequence"
      className="lg:sticky lg:top-24 bg-[var(--surface2)] border border-[var(--border)] rounded-3xl p-5 sm:p-8"
    >
      {isShuffling ? (
        <div aria-live="polite" aria-atomic="true">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 text-center mb-5">
            <div className={styles.shuffleIcon} aria-hidden="true">🔀</div>
            <p className="mt-3 text-xs font-bold uppercase tracking-[0.22em] text-[var(--accent)]">
              Shuffling Order
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight">Dealing the lineup…</h2>
            <div className={styles.progress} aria-hidden="true">
              <span />
            </div>
          </div>

          <ol className="space-y-2" aria-label="Shuffling preview">
            {previewEntries.map((entry, index) => (
              <li
                key={entry.id}
                style={{ animationDelay: `${Math.min(index * 45, 270)}ms` }}
                className={`${styles.shufflingRow} flex items-center gap-2.5 rounded-2xl px-3.5 py-3 bg-[var(--surface)] border border-[var(--border)]`}
              >
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold tabular-nums shrink-0 bg-[var(--surface2)] text-[var(--muted)]"
                >
                  {index + 1}
                </span>
                <span className="font-bold text-sm truncate text-[var(--ink)]">{entry.name}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : !order ? (
        <div className="py-12 text-center">
          <p className="text-4xl mb-4" aria-hidden="true">🔀</p>
          <h2 className="text-2xl font-bold tracking-tight">Ready when you are.</h2>
          <p className="mt-2 text-sm text-[var(--muted)] max-w-sm mx-auto">
            Add 2–{MAX_PLAYERS} players and shuffle to assign random numbers and start tracking turns.
          </p>
        </div>
      ) : (
        <div>
          {rosterChanged && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span>{allNamed ? 'Player list changed.' : 'Fill in every player name to reshuffle.'}</span>
              <button
                type="button"
                disabled={!allNamed}
                onClick={onShuffle}
                className="underline font-bold disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Reshuffle now
              </button>
            </div>
          )}

          <div
            key={`spotlight-${revealKey}`}
            className={`${styles.spotlightReveal} bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 text-center mb-5`}
            aria-live="polite"
            aria-atomic="true"
          >
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">
              <span>Round {order.round}</span>
              <span>
                {activeCount} of {order.entries.length} active
              </span>
            </div>
            {currentEntry ? (
              <>
                <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent)]">Now Playing</p>
                <div className="mt-2 flex items-center justify-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--accent)] text-white text-sm font-extrabold tabular-nums shrink-0"
                  >
                    {order.activeIndex + 1}
                  </span>
                  <h2 className="min-w-0 text-3xl sm:text-4xl font-extrabold tracking-tight break-words">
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
              onClick={() => onAdvance(-1)}
              className="py-3 px-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              ← Previous
            </button>
            <button
              type="button"
              disabled={activeCount === 0}
              onClick={() => onAdvance(1)}
              className="py-3 px-4 rounded-xl bg-[var(--accent)] text-white text-sm font-bold hover:brightness-110 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              Next Turn →
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-5">
            <button
              type="button"
              disabled={!allNamed}
              onClick={onShuffle}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              ↻ Reshuffle
            </button>
            <button
              type="button"
              onClick={onReverse}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
            >
              ⇅ Reverse
            </button>
            <button
              type="button"
              onClick={onReset}
              className="py-2.5 px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold text-[var(--muted)] hover:border-[var(--red)] hover:text-[var(--red)] transition-colors"
            >
              Clear
            </button>
          </div>

          <ol className="space-y-2" aria-label="Numbered turn order">
            {order.entries.map((entry, index) => {
              const isCurrent = activeCount > 0 && index === order.activeIndex
              return (
                <li
                  key={`${revealKey}-${entry.id}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  style={{ animationDelay: `${Math.min(index * 40, 400)}ms` }}
                  className={`${styles.rowReveal} flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 border transition-colors ${
                    isCurrent
                      ? 'bg-[var(--cream)] border-[var(--accent)] shadow-sm'
                      : 'bg-[var(--surface)] border-[var(--border)]'
                  } ${entry.skipped ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      aria-hidden="true"
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold tabular-nums shrink-0 ${
                        isCurrent
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--surface2)] text-[var(--muted)]'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <span className={`font-bold text-sm truncate ${entry.skipped ? 'line-through' : ''}`}>
                      {entry.name}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--accent)] text-white shrink-0">
                        Now
                      </span>
                    )}
                    {entry.skipped && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--surface2)] text-[var(--muted)] shrink-0">
                        Skipped
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    <button
                      type="button"
                      disabled={index === 0}
                      aria-label={`Move #${index + 1} ${entry.name} up`}
                      onClick={() => onMove(index, -1)}
                      className="w-9 h-9 rounded-lg text-sm font-bold bg-[var(--surface2)] hover:text-[var(--accent)] disabled:opacity-25 disabled:cursor-not-allowed"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={index === order.entries.length - 1}
                      aria-label={`Move #${index + 1} ${entry.name} down`}
                      onClick={() => onMove(index, 1)}
                      className="w-9 h-9 rounded-lg text-sm font-bold bg-[var(--surface2)] hover:text-[var(--accent)] disabled:opacity-25 disabled:cursor-not-allowed"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={
                        entry.skipped
                          ? `Unskip #${index + 1} ${entry.name}`
                          : `Skip #${index + 1} ${entry.name}`
                      }
                      onClick={() => onToggleSkip(index)}
                      className="px-2.5 h-9 rounded-lg text-xs font-bold bg-[var(--surface2)] hover:text-[var(--accent)]"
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
  )
}
