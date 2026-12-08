'use client'

import { useEffect, useRef, useState } from 'react'
import { saveKidsSession } from '@/app/actions/kids-session'
import { KidsGameBar, KidsLobby } from '@/components/games/KidsLobby'
import { BTN, GameOverCard } from '@/components/games/GameUI'

type Speed = 'relaxed' | 'normal' | 'fast'
type Phase = 'setup' | 'between' | 'watching' | 'input' | 'feedback' | 'gameover'

const PADS = [
  { id: 0, label: 'Red', freq: 329.63, idle: 'bg-red-500/80 border-red-700', lit: 'bg-red-400 border-red-200 scale-[1.03] shadow-[0_0_28px_rgba(239,68,68,0.85)]' },
  { id: 1, label: 'Blue', freq: 261.63, idle: 'bg-blue-500/80 border-blue-700', lit: 'bg-blue-400 border-blue-200 scale-[1.03] shadow-[0_0_28px_rgba(59,130,246,0.85)]' },
  { id: 2, label: 'Green', freq: 392.0, idle: 'bg-emerald-500/80 border-emerald-700', lit: 'bg-emerald-400 border-emerald-200 scale-[1.03] shadow-[0_0_28px_rgba(16,185,129,0.85)]' },
  { id: 3, label: 'Yellow', freq: 440.0, idle: 'bg-amber-400/85 border-amber-600', lit: 'bg-yellow-300 border-yellow-100 scale-[1.03] shadow-[0_0_28px_rgba(250,204,21,0.9)]' },
] as const

const SPEED_MS: Record<Speed, { flash: number; gap: number; label: string }> = {
  relaxed: { flash: 580, gap: 220, label: 'Relaxed' },
  normal: { flash: 420, gap: 160, label: 'Normal' },
  fast: { flash: 280, gap: 110, label: 'Fast' },
}

const randomPad = () => Math.floor(Math.random() * 4)

export default function SimonSaysBoard() {
  const [pendingPlayers, setPendingPlayers] = useState<string[]>([])
  const [speed, setSpeed] = useState<Speed>('normal')
  const [soundOn, setSoundOn] = useState(true)

  const [phase, setPhase] = useState<Phase>('setup')
  const [players, setPlayers] = useState<string[]>([])
  const [scores, setScores] = useState<number[]>([])
  const [aliveIndices, setAliveIndices] = useState<number[]>([])
  const [turnPos, setTurnPos] = useState(0)
  const [sequence, setSequence] = useState<number[]>([])
  const [stepIdx, setStepIdx] = useState(0)
  const [litPad, setLitPad] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const audioCtxRef = useRef<AudioContext | null>(null)
  const savedRef = useRef(false)

  const clearTimers = () => {
    for (const id of timersRef.current) clearTimeout(id)
    timersRef.current = []
  }

  useEffect(() => () => {
    clearTimers()
    void audioCtxRef.current?.close()
  }, [])

  useEffect(() => {
    if (phase !== 'gameover' || savedRef.current || players.length === 0) return
    savedRef.current = true
    const maxScore = Math.max(...scores, 0)
    saveKidsSession(
      'simon-says',
      players.map((name, i) => ({
        name,
        score: scores[i],
        won: players.length > 1 ? aliveIndices.includes(i) : scores[i] === maxScore,
      }))
    ).catch(() => {})
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps

  function playTone(freq: number, ms = 220) {
    if (!soundOn || typeof window === 'undefined') return
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx()
      const ctx = audioCtxRef.current
      if (ctx.state === 'suspended') void ctx.resume()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.14, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + ms / 1000)
    } catch {
      // ignore blocked audio contexts
    }
  }

  function playSequence(seq: number[]) {
    clearTimers()
    setPhase('watching')
    setStepIdx(0)
    setLitPad(null)
    const { flash, gap } = SPEED_MS[speed]
    const stepTime = flash + gap
    seq.forEach((padId, i) => {
      timersRef.current.push(setTimeout(() => {
        setLitPad(padId)
        playTone(PADS[padId].freq, flash * 0.85)
      }, 350 + i * stepTime))
      timersRef.current.push(setTimeout(() => {
        setLitPad(null)
      }, 350 + i * stepTime + flash))
    })
    timersRef.current.push(setTimeout(() => {
      setLitPad(null)
      setPhase('input')
    }, 350 + seq.length * stepTime))
  }

  function startGame(playerNames: string[]) {
    clearTimers()
    savedRef.current = false
    const initialSeq = [randomPad()]
    setPlayers(playerNames)
    setScores(new Array(playerNames.length).fill(0))
    setAliveIndices(playerNames.map((_, i) => i))
    setTurnPos(0)
    setSequence(initialSeq)
    setFeedback(null)
    if (playerNames.length === 1) {
      playSequence(initialSeq)
    } else {
      setPhase('between')
    }
  }

  function handlePadTap(padId: number) {
    if (phase !== 'input') return
    setLitPad(padId)
    playTone(PADS[padId].freq, 180)
    timersRef.current.push(setTimeout(() => setLitPad(null), 170))

    const playerIdx = aliveIndices[turnPos]
    const expected = sequence[stepIdx]

    if (padId !== expected) {
      playTone(130, 380)
      if (players.length === 1) {
        setFeedback({ ok: false, text: `Oops! You reached level ${sequence.length}.` })
        setPhase('gameover')
        return
      }
      const nextAlive = aliveIndices.filter((_, i) => i !== turnPos)
      setAliveIndices(nextAlive)
      if (nextAlive.length <= 1) {
        setPhase('gameover')
        return
      }
      const nextPos = turnPos % nextAlive.length
      setTurnPos(nextPos)
      setFeedback({ ok: false, text: `${players[playerIdx]} missed — out!` })
      setPhase('feedback')
      return
    }

    if (stepIdx + 1 === sequence.length) {
      const nextScores = scores.map((s, i) => (i === playerIdx ? s + 1 : s))
      setScores(nextScores)
      const nextSeq = [...sequence, randomPad()]
      setSequence(nextSeq)
      if (players.length === 1) {
        setFeedback({ ok: true, text: `Level ${sequence.length} cleared!` })
        setPhase('feedback')
        timersRef.current.push(setTimeout(() => {
          setFeedback(null)
          playSequence(nextSeq)
        }, 700))
      } else {
        setTurnPos((turnPos + 1) % aliveIndices.length)
        setFeedback({ ok: true, text: `${players[playerIdx]} nailed level ${sequence.length}!` })
        setPhase('feedback')
      }
    } else {
      setStepIdx(stepIdx + 1)
    }
  }

  const currentPlayerIdx = aliveIndices[turnPos] ?? 0
  const currentPlayerName = players[currentPlayerIdx] ?? ''

  if (phase === 'setup') return (
    <KidsLobby
      slug="simon-says"
      name="Simon Says"
      emoji="🔴"
      subtitle="Watch the flashing pattern, then repeat it from memory!"
      players={pendingPlayers}
      onPlayersChange={setPendingPlayers}
      onStart={() => pendingPlayers.length > 0 && startGame(pendingPlayers)}
      settings={
        <>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">Speed</p>
          <div className="flex gap-2 mb-5">
            {(['relaxed', 'normal', 'fast'] as Speed[]).map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`px-3 py-1.5 rounded-lg font-bold border text-xs ${speed === s ? 'bg-[var(--accent)] text-white border-[var(--accent)]' : 'bg-white border-[var(--border)]'}`}
              >
                {SPEED_MS[s].label}
              </button>
            ))}
          </div>
        </>
      }
    />
  )

  if (phase === 'between' || (phase === 'feedback' && players.length > 1)) return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <KidsGameBar slug="simon-says" name="Simon Says" emoji="🔴" meta={`Level ${sequence.length}`} />
      <div className="text-center space-y-5">
        {feedback && (
          <div className={`p-3 rounded-xl border-2 font-black text-base ${feedback.ok ? 'bg-green-50 border-green-300 text-green-800' : 'bg-red-50 border-red-300 text-red-700'}`}>
            {feedback.ok ? '✨ ' : '💥 '}{feedback.text}
          </div>
        )}
        <div className="text-6xl">🔴</div>
        <h2 className="text-3xl font-black">Pass to {currentPlayerName}</h2>
        <p className="text-[var(--muted)]">Watch the {sequence.length}-step sequence and tap it back!</p>
        <button
          onClick={() => { setFeedback(null); playSequence(sequence) }}
          className={`text-lg ${BTN.primary}`}
        >
          Watch Pattern →
        </button>
      </div>
    </main>
  )

  if (phase === 'gameover') {
    const winnerIdx = players.length > 1 ? aliveIndices[0] : 0
    const ranked = players.map((name, i) => ({ name, score: scores[i], alive: aliveIndices.includes(i) }))
      .sort((a, b) => (b.alive ? 1 : 0) - (a.alive ? 1 : 0) || b.score - a.score)
    return (
      <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
        <KidsGameBar slug="simon-says" name="Simon Says" emoji="🔴" meta="Game Over" />
        <GameOverCard
          eyebrow="🔴 Kids n Play · Simon Says"
          title={players.length > 1 ? `${players[winnerIdx]} wins!` : `${scores[0]} level${scores[0] !== 1 ? 's' : ''} cleared`}
          subtitle={players.length > 1 ? `Reached a ${sequence.length}-step pattern` : 'Great memory!'}
        >
          {players.length > 1 && (
            <ul className="bg-white/10 rounded-xl divide-y divide-white/10 text-left">
              {ranked.map((p, i) => (
                <li key={p.name} className="flex items-center justify-between px-5 py-3.5 font-bold">
                  <span>{i === 0 ? '🏆 ' : `${i + 1}. `}{p.name}</span>
                  <span className="font-mono">{p.score} cleared</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <button onClick={() => startGame(players)} className={`flex-1 ${BTN.primary}`}>Play Again</button>
            <button onClick={() => { clearTimers(); setPhase('setup') }} className={`flex-1 ${BTN.secondary}`}>Change Settings</button>
          </div>
        </GameOverCard>
      </main>
    )
  }

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 text-center">
      <KidsGameBar
        slug="simon-says"
        name="Simon Says"
        emoji="🔴"
        meta={`Level ${sequence.length} · ${currentPlayerName}`}
        right={
          <button
            type="button"
            onClick={() => setSoundOn(s => !s)}
            className="text-xs font-bold px-3 py-1 rounded-full border border-[var(--border)] bg-white"
          >
            {soundOn ? '🔊 Sound' : '🔇 Muted'}
          </button>
        }
      />

      <p className="text-lg font-black mb-6 min-h-7">
        {phase === 'watching'
          ? '👀 Watch carefully…'
          : phase === 'feedback'
            ? `✨ ${feedback?.text ?? 'Nice!'}`
            : `👆 Your turn! (${stepIdx} / ${sequence.length})`}
      </p>

      <div className="grid grid-cols-2 gap-4 max-w-sm mx-auto mb-8">
        {PADS.map(pad => (
          <button
            key={pad.id}
            type="button"
            aria-label={pad.label}
            disabled={phase !== 'input'}
            onClick={() => handlePadTap(pad.id)}
            className={`aspect-square rounded-3xl border-4 font-black text-white text-xl transition-all duration-150 select-none ${litPad === pad.id ? pad.lit : pad.idle} ${phase === 'input' ? 'active:scale-95 cursor-pointer' : 'cursor-default'}`}
          >
            {pad.label}
          </button>
        ))}
      </div>

      <p className="text-xs font-semibold text-[var(--muted)]">
        Score: {scores[currentPlayerIdx] ?? 0} level{(scores[currentPlayerIdx] ?? 0) !== 1 ? 's' : ''} cleared
      </p>
    </main>
  )
}
