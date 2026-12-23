'use client'

import { useEffect, useRef, useState } from 'react'
import ShareLinkButton from '@/components/ui/ShareLinkButton'
import TurnOrderList from '@/components/TurnOrderList'
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  advanceTurn,
  moveEntry,
  reverseOrder,
  shuffleOrder,
  syncEntryNames,
  toggleSkip,
  type PlayerInput,
  type TurnOrderEntry,
  type TurnOrderState,
} from '@/lib/turn-order'

const COLORS = ['#e8430a', '#62745c', '#b38a51', '#77738e', '#b66c70', '#507f89']
const SHUFFLE_STEP_DELAYS_MS = [140, 320, 560]
const SHUFFLE_DURATION_MS = 880

export default function TurnOrder() {
  const nextId = useRef(3)
  const inputRefs = useRef<Map<number, HTMLInputElement>>(new Map())
  const pendingFocusId = useRef<number | null>(null)
  const shufflingRef = useRef(false)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  const [players, setPlayers] = useState<PlayerInput[]>([
    { id: 1, name: '' },
    { id: 2, name: '' },
  ])
  const [order, setOrder] = useState<TurnOrderState | null>(null)
  const [isShuffling, setIsShuffling] = useState(false)
  const [previewEntries, setPreviewEntries] = useState<TurnOrderEntry[]>([])
  const [revealKey, setRevealKey] = useState(0)

  useEffect(() => {
    if (pendingFocusId.current === null) return
    const target = inputRefs.current.get(pendingFocusId.current)
    pendingFocusId.current = null
    target?.focus()
  }, [players.length])

  useEffect(() => () => {
    for (const timer of timersRef.current) clearTimeout(timer)
    timersRef.current = []
  }, [])

  const allNamed = players.length >= MIN_PLAYERS && players.every(player => player.name.trim().length > 0)

  const rosterChanged = order !== null && (
    order.entries.length !== players.length ||
    !players.every(player => order.entries.some(entry => entry.id === player.id))
  )

  function updatePlayer(id: number, name: string) {
    const nextPlayers = players.map(player => (player.id === id ? { ...player, name } : player))
    setPlayers(nextPlayers)
    if (order && name.trim().length > 0) {
      setOrder(current => (current ? syncEntryNames(current, nextPlayers) : null))
    }
  }

  function addPlayer(focusNew = false) {
    if (players.length >= MAX_PLAYERS) return
    const id = nextId.current++
    if (focusNew) pendingFocusId.current = id
    setPlayers(current => [...current, { id, name: '' }])
  }

  function removePlayer(id: number) {
    if (players.length <= MIN_PLAYERS) return
    setPlayers(current => current.filter(player => player.id !== id))
  }

  function handleShuffle() {
    if (!allNamed || shufflingRef.current) return
    const finalOrder = shuffleOrder(players)

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setOrder(finalOrder)
      setRevealKey(key => key + 1)
      return
    }

    shufflingRef.current = true
    setIsShuffling(true)
    setPreviewEntries(shuffleOrder(players).entries)

    const scheduled: ReturnType<typeof setTimeout>[] = SHUFFLE_STEP_DELAYS_MS.map(delay =>
      setTimeout(() => {
        setPreviewEntries(shuffleOrder(players).entries)
      }, delay)
    )

    scheduled.push(
      setTimeout(() => {
        timersRef.current = []
        shufflingRef.current = false
        setOrder(finalOrder)
        setPreviewEntries([])
        setIsShuffling(false)
        setRevealKey(key => key + 1)
      }, SHUFFLE_DURATION_MS)
    )

    timersRef.current = scheduled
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
        <fieldset
          disabled={isShuffling}
          aria-labelledby="players-heading"
          className="min-w-0 bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-5 sm:p-8 shadow-sm disabled:cursor-wait"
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
                  ref={el => {
                    if (el) inputRefs.current.set(player.id, el)
                    else inputRefs.current.delete(player.id)
                  }}
                  aria-label={`Player ${index + 1}`}
                  value={player.name}
                  maxLength={60}
                  placeholder={`Player ${index + 1}${index === 0 ? ', e.g. Maya' : index === 1 ? ', e.g. Leo' : ''}`}
                  onChange={event => updatePlayer(player.id, event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' && index === players.length - 1 && player.name.trim()) {
                      event.preventDefault()
                      addPlayer(true)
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
            onClick={() => addPlayer(true)}
            className="mt-4 w-full py-3 border border-dashed border-[var(--border)] rounded-xl text-sm font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            + Add a player
          </button>

          <button
            type="button"
            onClick={handleShuffle}
            disabled={!allNamed || isShuffling}
            className="mt-5 w-full rounded-2xl bg-[var(--accent)] text-white font-bold py-4 hover:brightness-110 transition-all motion-reduce:transition-none active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isShuffling ? 'Shuffling players…' : order ? 'Reshuffle Turn Order ↻' : 'Shuffle Turn Order →'}
          </button>

          <p className="mt-3 text-xs text-[var(--muted)] text-center">
            {!allNamed
              ? 'Enter a name for every player to shuffle.'
              : rosterChanged
                ? 'Player list changed — shuffle to include updates.'
                : 'Uses cryptographic randomness for an unbiased draw.'}
          </p>
        </fieldset>

        <TurnOrderList
          order={order}
          isShuffling={isShuffling}
          previewEntries={previewEntries}
          revealKey={revealKey}
          rosterChanged={rosterChanged}
          allNamed={allNamed}
          onShuffle={handleShuffle}
          onReset={() => setOrder(null)}
          onAdvance={delta => setOrder(current => (current ? advanceTurn(current, delta) : null))}
          onReverse={() => setOrder(current => (current ? reverseOrder(current) : null))}
          onMove={(index, dir) => setOrder(current => (current ? moveEntry(current, index, dir) : null))}
          onToggleSkip={index => setOrder(current => (current ? toggleSkip(current, index) : null))}
        />
      </div>
    </main>
  )
}
