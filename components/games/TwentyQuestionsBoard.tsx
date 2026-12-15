'use client'

import { useEffect, useRef, useState } from 'react'
import { saveKidsSession } from '@/app/actions/kids-session'
import { shuffle } from '@/lib/shuffle'
import { KidsGameBar, KidsLobby } from '@/components/games/KidsLobby'
import { BTN, GameOverCard } from '@/components/games/GameUI'
import {
  TWENTY_QUESTIONS_CARDS,
  TWENTY_QUESTIONS_CATEGORIES,
  type TwentyQuestionsCard,
  type TwentyQuestionsCategory,
} from '@/lib/twenty-questions'

type Phase = 'setup' | 'pass' | 'peek' | 'asking' | 'pick-winner' | 'turn-result' | 'gameover'
type AnswerKind = 'yes' | 'no' | 'maybe'

const MAX_QUESTIONS = 20

export default function TwentyQuestionsBoard() {
  const [pendingPlayers, setPendingPlayers] = useState<string[]>([])
  const [category, setCategory] = useState<TwentyQuestionsCategory>('All')
  const [turnsPerPlayer, setTurnsPerPlayer] = useState(1)

  const [phase, setPhase] = useState<Phase>('setup')
  const [players, setPlayers] = useState<string[]>([])
  const [scores, setScores] = useState<number[]>([])
  const [deck, setDeck] = useState<TwentyQuestionsCard[]>([])
  const [deckIdx, setDeckIdx] = useState(0)
  const [thinkerIdx, setThinkerIdx] = useState(0)
  const [round, setRound] = useState(1)
  const [rerolled, setRerolled] = useState(false)
  const [holdingPeek, setHoldingPeek] = useState(false)
  const [answers, setAnswers] = useState<AnswerKind[]>([])
  const [hintsShown, setHintsShown] = useState(0)
  const [turnSummary, setTurnSummary] = useState('')

  const savedRef = useRef(false)

  useEffect(() => {
    if (phase !== 'gameover' || savedRef.current || players.length === 0) return
    savedRef.current = true
    const maxScore = Math.max(...scores, 0)
    saveKidsSession(
      'twenty-questions',
      players.map((name, i) => ({ name, score: scores[i], won: scores[i] === maxScore }))
    ).catch(() => {})
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const card = deck[deckIdx % Math.max(deck.length, 1)]
  const thinkerName = players[thinkerIdx] ?? ''
  const questionsLeft = Math.max(0, MAX_QUESTIONS - answers.length)

  function buildDeck(cat: TwentyQuestionsCategory) {
    const pool = cat === 'All'
      ? TWENTY_QUESTIONS_CARDS
      : TWENTY_QUESTIONS_CARDS.filter(c => c.category === cat)
    return shuffle(pool)
  }

  function startGame(playerNames: string[]) {
    savedRef.current = false
    setPlayers(playerNames)
    setScores(new Array(playerNames.length).fill(0))
    setDeck(buildDeck(category))
    setDeckIdx(0)
    setThinkerIdx(0)
    setRound(1)
    setRerolled(false)
    setAnswers([])
    setHintsShown(0)
    setTurnSummary('')
    setPhase('pass')
  }

  function recordAnswer(kind: AnswerKind) {
    if (answers.length >= MAX_QUESTIONS) return
    setAnswers(prev => [...prev, kind])
  }

  function awardWinner(winnerIndex: number | null) {
    if (winnerIndex !== null) {
      setScores(prev => prev.map((s, i) => (i === winnerIndex ? s + 1 : s)))
      setTurnSummary(
        winnerIndex === thinkerIdx
          ? `${thinkerName} stumped everyone! (+1 pt)`
          : `${players[winnerIndex]} guessed "${card.word}" in ${answers.length} question${answers.length !== 1 ? 's' : ''}! (+1 pt)`
      )
    } else {
      setTurnSummary(`The group guessed "${card.word}" in ${answers.length} question${answers.length !== 1 ? 's' : ''}!`)
    }
    setPhase('turn-result')
  }

  function nextTurn() {
    const isLastPlayer = thinkerIdx === players.length - 1
    const isLastRound = round === turnsPerPlayer
    if (isLastPlayer && isLastRound) {
      setPhase('gameover')
      return
    }
    setThinkerIdx(isLastPlayer ? 0 : thinkerIdx + 1)
    setRound(isLastPlayer ? round + 1 : round)
    setDeckIdx(i => i + 1)
    setRerolled(false)
    setAnswers([])
    setHintsShown(0)
    setHoldingPeek(false)
    setPhase('pass')
  }

  if (phase === 'setup') return (
    <KidsLobby
      slug="twenty-questions"
      name="20 Questions"
      emoji="❓"
      subtitle="One Thinker sees the secret card — everyone else gets 20 yes/no questions!"
      minPlayers={2}
      players={pendingPlayers}
      onPlayersChange={setPendingPlayers}
      onStart={() => pendingPlayers.length >= 2 && startGame(pendingPlayers)}
      settings={
        <>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">Category</p>
          <div className="flex flex-wrap gap-1.5 mb-4">
            {TWENTY_QUESTIONS_CATEGORIES.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-lg font-bold border text-xs ${category === cat ? 'bg-[var(--accent)] text-white border-[var(--accent)]' : 'bg-white border-[var(--border)]'}`}
              >
                {cat}
              </button>
            ))}
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">Rounds per player</p>
          <div className="flex gap-2 mb-5">
            {[1, 2].map(n => (
              <button
                key={n}
                type="button"
                onClick={() => setTurnsPerPlayer(n)}
                className={`px-4 py-1.5 rounded-lg font-bold border text-xs ${turnsPerPlayer === n ? 'bg-[var(--accent)] text-white border-[var(--accent)]' : 'bg-white border-[var(--border)]'}`}
              >
                {n}
              </button>
            ))}
          </div>
        </>
      }
    />
  )

  if (phase === 'pass') return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <KidsGameBar slug="twenty-questions" name="20 Questions" emoji="❓" meta={`Round ${round} / ${turnsPerPlayer}`} />
      <div className="text-center space-y-5">
        <div className="text-6xl">🤫</div>
        <h2 className="text-3xl font-black">Pass to {thinkerName}</h2>
        <p className="text-[var(--muted)]">Everyone else look away while {thinkerName} sees the secret word!</p>
        <button onClick={() => setPhase('peek')} className={`text-lg ${BTN.dark}`}>
          👁️ Reveal Secret Card
        </button>
      </div>
    </main>
  )

  if (phase === 'peek') return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <KidsGameBar slug="twenty-questions" name="20 Questions" emoji="❓" meta={card.category} />
      <div className="text-center space-y-5">
        <div className="bg-white border-4 border-[var(--accent)] rounded-3xl p-8">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">Your Secret Word</p>
          <h2 className="text-4xl font-black">{card.word}</h2>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button onClick={() => setPhase('asking')} className={`flex-1 ${BTN.primary}`}>
            Hide & Start 20 Questions →
          </button>
          {!rerolled && (
            <button
              onClick={() => { setDeckIdx(i => i + 1); setRerolled(true) }}
              className={BTN.ghost}
            >
              🔄 Different Word
            </button>
          )}
        </div>
      </div>
    </main>
  )

  if (phase === 'asking') {
    const yesCount = answers.filter(a => a === 'yes').length
    const noCount = answers.filter(a => a === 'no').length
    const maybeCount = answers.filter(a => a === 'maybe').length
    return (
      <main className="max-w-2xl mx-auto px-4 py-8 space-y-5">
        <KidsGameBar
          slug="twenty-questions"
          name="20 Questions"
          emoji="❓"
          meta={`${card.category} · ${thinkerName}`}
          right={
            <button
              type="button"
              onClick={() => setHoldingPeek(prev => !prev)}
              className={`px-4 py-2 rounded-xl text-sm font-extrabold select-none transition-all ${
                holdingPeek
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--ink)] text-[var(--paper)]'
              }`}
            >
              {holdingPeek ? '🙈 Hide' : '👁️ Peek'}
            </button>
          }
        />

        {holdingPeek && (
          <div className="rounded-2xl bg-[var(--cream)] border-2 border-[var(--accent)] px-5 py-4 text-center space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
              Secret Word (Thinker Only)
            </p>
            <p className="text-2xl sm:text-3xl font-black text-[var(--ink)]">
              {card.word}
            </p>
          </div>
        )}

        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-1">Questions Remaining</p>
          <div className={`text-6xl font-black tabular-nums ${questionsLeft <= 3 ? 'text-red-600' : 'text-[var(--accent)]'}`}>
            {questionsLeft}
          </div>
          <p className="text-xs font-semibold text-[var(--muted)] mt-2">
            Asked: {answers.length} / {MAX_QUESTIONS} · ✅ {yesCount} Yes · ❌ {noCount} No · 🤷 {maybeCount} Maybe
          </p>
        </div>

        {questionsLeft > 0 && (
          <div className="grid grid-cols-3 gap-2">
            <button onClick={() => recordAnswer('yes')} className={BTN.success}>✅ Yes</button>
            <button onClick={() => recordAnswer('no')} className={BTN.danger}>❌ No</button>
            <button onClick={() => recordAnswer('maybe')} className={BTN.secondary}>🤷 Maybe</button>
          </div>
        )}

        {hintsShown > 0 && (
          <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-4 space-y-1.5 text-sm font-semibold">
            {card.hints.slice(0, hintsShown).map((hint, idx) => (
              <p key={idx}>💡 Hint {idx + 1}: {hint}</p>
            ))}
          </div>
        )}

        {hintsShown < card.hints.length && (
          <button
            type="button"
            onClick={() => setHintsShown(h => h + 1)}
            className="block mx-auto text-xs font-bold text-[var(--muted)] hover:text-[var(--accent)]"
          >
            💡 Reveal a hint ({card.hints.length - hintsShown} left)
          </button>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <button onClick={() => setPhase('pick-winner')} className={`flex-1 ${BTN.primary}`}>
            🎉 Someone Guessed It!
          </button>
          <button onClick={() => awardWinner(thinkerIdx)} className={`flex-1 ${BTN.secondary}`}>
            {questionsLeft === 0 ? '🙈 Out of Questions — Reveal' : 'Give Up & Reveal'}
          </button>
        </div>
      </main>
    )
  }

  if (phase === 'pick-winner') return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <KidsGameBar slug="twenty-questions" name="20 Questions" emoji="❓" meta="Point Awarded" />
      <div className="text-center space-y-5">
        <div className="text-5xl">🎉</div>
        <h2 className="text-2xl font-black">Who guessed &ldquo;{card.word}&rdquo;?</h2>
        <div className="grid grid-cols-2 gap-2">
          {players.map((name, i) => i !== thinkerIdx && (
            <button
              key={name}
              onClick={() => awardWinner(i)}
              className="py-3 px-4 rounded-xl bg-white border-2 border-[var(--border)] font-bold hover:border-[var(--accent)]"
            >
              {name} (+1)
            </button>
          ))}
        </div>
        <button onClick={() => awardWinner(null)} className="text-sm font-bold text-[var(--muted)] hover:text-[var(--accent)]">
          Team effort (no individual point)
        </button>
      </div>
    </main>
  )

  if (phase === 'turn-result') return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <KidsGameBar slug="twenty-questions" name="20 Questions" emoji="❓" meta="Turn Result" />
      <div className="text-center space-y-5">
        <div className="text-5xl">✨</div>
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">The Secret Word Was</p>
        <h2 className="text-4xl font-black text-[var(--accent)]">{card.word}</h2>
        <p className="font-bold text-base">{turnSummary}</p>
        <button onClick={nextTurn} className={`w-full ${BTN.primary}`}>
          Next Turn →
        </button>
      </div>
    </main>
  )

  const sorted = players.map((name, i) => ({ name, score: scores[i] })).sort((a, b) => b.score - a.score)
  const top = sorted[0]?.score ?? 0
  const winners = sorted.filter(p => p.score === top)
  return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <KidsGameBar slug="twenty-questions" name="20 Questions" emoji="❓" meta="Game Over" />
      <GameOverCard
        eyebrow="❓ Kids n Play · 20 Questions"
        title={winners.length === 1 ? `${winners[0].name} wins!` : `It's a tie — ${winners.map(w => w.name).join(' & ')}!`}
      >
        <ul className="bg-white/10 rounded-xl divide-y divide-white/10 text-left">
          {sorted.map((p, i) => (
            <li key={p.name} className="flex items-center justify-between px-5 py-3.5 font-bold">
              <span>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`} {p.name}</span>
              <span className="text-xl font-mono font-black">{p.score} pt{p.score !== 1 ? 's' : ''}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <button onClick={() => startGame(players)} className={`flex-1 ${BTN.primary}`}>Play Again</button>
          <button onClick={() => setPhase('setup')} className={`flex-1 ${BTN.secondary}`}>Change Settings</button>
        </div>
      </GameOverCard>
    </main>
  )
}
