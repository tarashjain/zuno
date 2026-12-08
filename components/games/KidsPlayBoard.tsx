'use client'

import { useState, useEffect, useRef } from 'react'
import type { KidsGame } from '@/lib/kids-games'
import { saveKidsSession } from '@/app/actions/kids-session'
import { shuffle } from '@/lib/shuffle'
import { KidsGameBar, KidsLobby } from '@/components/games/KidsLobby'
import { BTN } from '@/components/games/GameUI'

export default function KidsPlayBoard({ game }: { game: KidsGame }) {
  const [pendingPlayers, setPendingPlayers] = useState<string[]>([])

  const [players, setPlayers] = useState<string[]>([])
  const [remaining, setRemaining] = useState<number[]>([])
  const [turn, setTurn] = useState(0)
  const [deck, setDeck] = useState<string[]>([])
  const [question, setQuestion] = useState(0)
  const [confirmReset, setConfirmReset] = useState(false)

  const savedRef = useRef(false)

  const active = players.length > 0
  const finished = active && remaining.length === 1

  useEffect(() => {
    if (!finished || savedRef.current || players.length === 0) return
    savedRef.current = true
    const winnerName = players[remaining[0]]
    saveKidsSession(
      game.slug,
      players.map(name => ({ name, score: 0, won: name === winnerName }))
    ).catch(() => {})
  }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps

  function start(nextPlayers: string[]) {
    savedRef.current = false
    setPlayers(nextPlayers)
    setRemaining(nextPlayers.map((_, i) => i))
    setTurn(0)
    setDeck(shuffle(game.prompts))
    setQuestion(0)
    setConfirmReset(false)
  }

  function nextQuestion() {
    if (question + 1 === deck.length) {
      const nextDeck = shuffle(game.prompts)
      if (nextDeck[0] === deck[question]) {
        ;[nextDeck[0], nextDeck[1]] = [nextDeck[1], nextDeck[0]]
      }
      setDeck(nextDeck)
      setQuestion(0)
    } else {
      setQuestion(question + 1)
    }
  }

  function answer(out: boolean) {
    if (finished) return
    if (out) {
      const nextRemaining = remaining.filter((_, i) => i !== turn)
      setRemaining(nextRemaining)
      setTurn(turn % nextRemaining.length)
    } else {
      setTurn((turn + 1) % remaining.length)
    }
    nextQuestion()
  }

  if (!active) return (
    <KidsLobby
      slug={game.slug}
      name={game.name}
      emoji={game.emoji}
      subtitle="Add every player below on this device — no code needed."
      minPlayers={2}
      players={pendingPlayers}
      onPlayersChange={setPendingPlayers}
      onStart={() => start(pendingPlayers)}
    />
  )

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <KidsGameBar
        slug={game.slug}
        name={game.name}
        emoji={game.emoji}
        meta={`${remaining.length} still in`}
      />
      <p className="text-[var(--muted)] font-semibold mb-6">{game.reminder}</p>

      <section aria-live="polite" aria-atomic="true" className="bg-[var(--surface)] border-2 border-[var(--border)] rounded-2xl p-6 sm:p-8 text-center">
        {finished ? (
          <>
            <div className="text-5xl mb-4">🏆</div>
            <h2 className="text-3xl font-black break-words">{players[remaining[0]]} wins!</h2>
            <p className="text-[var(--muted)] mt-3">The last player still in. Ready for another round?</p>
          </>
        ) : (
          <>
            <p className="text-sm font-bold text-[var(--accent)] mb-4 break-words">{players[remaining[turn]]} is answering</p>
            <h2 className="text-2xl sm:text-3xl font-black leading-snug">{deck[question]}</h2>
            <p className="text-sm text-[var(--muted)] mt-5">Answer aloud. The group decides if you&apos;re still in!</p>
          </>
        )}
      </section>

      <div className="flex flex-col sm:flex-row gap-3 mt-4">
        {finished ? (
          <>
            <button onClick={() => start(players)} className={`flex-1 ${BTN.primary}`}>Play again</button>
            <button onClick={() => { setPlayers([]); setConfirmReset(false) }} className={BTN.secondary}>Change players</button>
          </>
        ) : (
          <>
            <button onClick={() => answer(false)} className={`flex-1 ${BTN.primary}`}>Still in! Next player →</button>
            <button onClick={() => answer(true)} className={`flex-1 ${BTN.danger}`}>{game.mistakeLabel}</button>
          </>
        )}
      </div>

      {!finished && <button onClick={nextQuestion} className="block mx-auto mt-4 py-2 text-sm font-bold text-[var(--muted)] hover:text-[var(--accent)]">Skip question</button>}

      {/* Live scoreboard */}
      <div className="mt-8 bg-[var(--surface)] border-2 border-[var(--border)] rounded-2xl overflow-hidden" aria-label="Players">
        <div className="px-4 py-3 bg-[var(--cream)] border-b border-[var(--border)]">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Players</h3>
        </div>
        <ul>
          {players.map((player, index) => {
            const isIn = remaining.includes(index)
            const isAnswering = isIn && remaining[turn] === index && !finished
            const isWinner = finished && remaining[0] === index
            return (
              <li key={index} className={`flex items-center justify-between px-4 py-3 border-b border-[var(--border)] last:border-0 ${isAnswering ? 'bg-[var(--surface2)]' : ''}`}>
                <span className={`font-bold break-words mr-3 ${!isIn && !isWinner ? 'text-[var(--muted)] line-through' : ''}`}>{player}</span>
                <span className={`text-xs font-bold px-3 py-1 rounded-full flex-shrink-0 ${
                  isWinner ? 'bg-yellow-100 text-yellow-700' :
                  isAnswering ? 'bg-[var(--accent)] text-white' :
                  isIn ? 'bg-green-100 text-green-700' :
                  'bg-[var(--surface2)] text-[var(--muted)]'
                }`}>
                  {isWinner ? '🏆 Winner' : isAnswering ? 'Answering' : isIn ? 'Still in' : 'Out'}
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      {!finished && (
        <div className="mt-6">
          {confirmReset ? (
            <div className="rounded-2xl border-2 border-[var(--border)] bg-white p-4">
              <p className="font-bold mb-3">End this game and change players?</p>
              <div className="flex flex-wrap gap-3">
                <button onClick={() => { setPlayers([]); setPendingPlayers([]); setConfirmReset(false) }} className={BTN.secondary}>End game</button>
                <button onClick={() => setConfirmReset(false)} className={BTN.ghost}>Keep playing</button>
              </div>
            </div>
          ) : <button onClick={() => setConfirmReset(true)} className="text-sm font-bold text-[var(--muted)] hover:text-[var(--accent)] py-2">New game</button>}
        </div>
      )}

      <p className="text-xs text-[var(--muted)] mt-6">Play together on this device. Progress lasts until you leave or refresh this page.</p>
    </main>
  )
}
