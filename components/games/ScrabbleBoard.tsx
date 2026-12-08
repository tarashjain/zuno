'use client'
import { useEffect, useMemo, useState } from 'react'
import { useLiveBoard } from '@/components/room/useLiveBoard'
import {
  startScrabbleGame, getScrabbleRack, playScrabbleWord, exchangeScrabbleTiles, passScrabbleTurn,
  type ScrabblePublic,
} from '@/app/actions/scrabble'
import { BOARD_SIZE, BLANK, CENTER, LETTER_VALUES, getCellBonus, type CellBonus } from '@/lib/scrabble'
import { BTN, GameAlert, GameHero, GameOverCard, ScoreStrip, StatusBanner } from '@/components/games/GameUI'

type Player = { id: number; guestName: string; scores: { points: number; round: number }[] }
type Session = { id: string; mode: string }
type PendingTile = { row: number; col: number; letter: string; isBlank: boolean; rackIndex: number }

const BONUS_LABEL: Record<Exclude<CellBonus, null>, string> = { TW: 'TW', DW: 'DW', TL: 'TL', DL: 'DL' }
const BONUS_COLOR: Record<Exclude<CellBonus, null>, string> = {
  TW: 'bg-red-400 text-white',
  DW: 'bg-pink-300 text-red-900',
  TL: 'bg-blue-600 text-white',
  DL: 'bg-sky-300 text-blue-900',
}
const A_TO_Z = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))

export default function ScrabbleBoard({
  session,
  players: initialPlayers,
  isHost,
  myPlayerId,
  initialBoardState = null,
}: {
  session: Session
  players: Player[]
  isHost: boolean
  myPlayerId: number | null
  initialBoardState?: ScrabblePublic | null
}) {
  const { boardState, replaceBoardState, players } = useLiveBoard<ScrabblePublic | null, Player>(
    session.id,
    initialBoardState?.kind === 'scrabble' ? initialBoardState : null,
    initialPlayers
  )
  const [myRack, setMyRack] = useState<string[] | null>(null)
  const [pending, setPending] = useState<PendingTile[]>([])
  const [selectedRackIndex, setSelectedRackIndex] = useState<number | null>(null)
  const [blankPickerFor, setBlankPickerFor] = useState<{ row: number; col: number; rackIndex: number } | null>(null)
  const [exchangeMode, setExchangeMode] = useState(false)
  const [exchangeIndices, setExchangeIndices] = useState<number[]>([])
  const [revealed, setRevealed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isLocal = session.mode === 'local'
  const isPlaying = boardState?.phase === 'playing'
  const turnPlayerId = boardState && boardState.phase === 'playing' ? boardState.turnOrder[boardState.turnIndex] : null
  const playerNames = useMemo(() => new Map(players.map(p => [p.id, p.guestName])), [players])
  const turnPlayerName = turnPlayerId !== null ? (playerNames.get(turnPlayerId) ?? '—') : '—'
  const canInteract = isPlaying && (isLocal || myPlayerId === turnPlayerId)
  const rackVisible = isPlaying && canInteract && (isLocal ? revealed : myRack !== null)

  useEffect(() => {
    setPending([])
    setSelectedRackIndex(null)
    setBlankPickerFor(null)
    setExchangeMode(false)
    setExchangeIndices([])
    setRevealed(false)
    setMyRack(null)
  }, [boardState?.turnKey])

  useEffect(() => {
    if (isLocal || !isPlaying || !myPlayerId || myPlayerId !== turnPlayerId || myRack !== null) return
    getScrabbleRack(session.id, myPlayerId).then(r => setMyRack(r.rack)).catch(e => setError(e instanceof Error ? e.message : 'Could not load your tiles'))
  }, [boardState?.turnKey, isLocal, isPlaying, myPlayerId, turnPlayerId, myRack, session.id])

  const { pendingByCell, usedRackIndices } = useMemo(() => {
    const byCell = new Map<number, PendingTile>()
    const used = new Set<number>()
    for (const tile of pending) {
      byCell.set(tile.row * BOARD_SIZE + tile.col, tile)
      used.add(tile.rackIndex)
    }
    return { pendingByCell: byCell, usedRackIndices: used }
  }, [pending])

  const exchangeSet = useMemo(() => new Set(exchangeIndices), [exchangeIndices])

  const startGame = async () => {
    setLoading(true)
    setError(null)
    try {
      const state = await startScrabbleGame(session.id)
      replaceBoardState(state)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the game')
    } finally { setLoading(false) }
  }

  const revealMyTiles = async () => {
    if (turnPlayerId === null) return
    try {
      const r = await getScrabbleRack(session.id, turnPlayerId)
      setMyRack(r.rack)
      setRevealed(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load tiles')
    }
  }

  const placeTile = (row: number, col: number) => {
    if (selectedRackIndex === null || !myRack) return
    const rackIndex = selectedRackIndex
    const letter = myRack[rackIndex]
    if (letter === BLANK) {
      setBlankPickerFor({ row, col, rackIndex })
    } else {
      setPending(current => [...current, { row, col, letter, isBlank: false, rackIndex }])
    }
    setSelectedRackIndex(null)
  }

  const pickBlankLetter = (letter: string) => {
    if (!blankPickerFor) return
    const { row, col, rackIndex } = blankPickerFor
    setPending(current => [...current, { row, col, rackIndex, letter, isBlank: true }])
    setBlankPickerFor(null)
  }

  const recallTile = (row: number, col: number) => {
    setPending(current => current.filter(p => !(p.row === row && p.col === col)))
  }

  const playWord = async () => {
    if (turnPlayerId === null || pending.length === 0) return
    setLoading(true)
    setError(null)
    try {
      const res = await playScrabbleWord(session.id, turnPlayerId, pending.map(({ row, col, letter, isBlank }) => ({ row, col, letter, isBlank })))
      replaceBoardState(res.state)
      setMyRack(res.rack)
      setPending([])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not play that word')
    } finally { setLoading(false) }
  }

  const toggleExchangeIndex = (idx: number) => {
    setExchangeIndices(current => current.includes(idx) ? current.filter(i => i !== idx) : [...current, idx])
  }

  const confirmExchange = async () => {
    if (turnPlayerId === null || !myRack || exchangeIndices.length === 0) return
    const rack = myRack
    setLoading(true)
    setError(null)
    try {
      const letters = exchangeIndices.map(i => rack[i])
      const res = await exchangeScrabbleTiles(session.id, turnPlayerId, letters)
      replaceBoardState(res.state)
      setMyRack(res.rack)
      setExchangeMode(false)
      setExchangeIndices([])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not exchange tiles')
    } finally { setLoading(false) }
  }

  const pass = async () => {
    if (turnPlayerId === null) return
    setLoading(true)
    setError(null)
    try {
      const res = await passScrabbleTurn(session.id, turnPlayerId)
      replaceBoardState(res.state)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not pass')
    } finally { setLoading(false) }
  }

  if (!boardState || boardState.phase === 'lobby') {
    const validCount = initialPlayers.length >= 2 && initialPlayers.length <= 4
    return (
      <div className="max-w-md mx-auto">
        <GameHero
          emoji="🔤"
          title="Scrabble"
          description="Take turns placing tiles to build words on the board. Letter/word multipliers and the 7-tile bonus are scored automatically."
        />
        {!validCount && (
          <p className="text-center text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4">
            Scrabble needs 2 to 4 players.
          </p>
        )}
        {isHost ? (
          <button onClick={startGame} disabled={loading || !validCount} className={`w-full ${BTN.primary}`}>
            {loading ? 'Starting…' : '🔤 Start Game →'}
          </button>
        ) : (
          <p className="text-center py-8 font-bold text-[var(--muted)]">Waiting for the host to start the game…</p>
        )}
        <div className="mt-4"><GameAlert message={error} /></div>
      </div>
    )
  }

  const lastMoveText = boardState.lastMove
    ? boardState.lastMove.type === 'play'
      ? `${playerNames.get(boardState.lastMove.playerId) ?? '—'} played ${boardState.lastMove.words.join(' + ')} (+${boardState.lastMove.score})`
      : boardState.lastMove.type === 'exchange'
        ? `${playerNames.get(boardState.lastMove.playerId) ?? '—'} exchanged tiles`
        : `${playerNames.get(boardState.lastMove.playerId) ?? '—'} passed`
    : undefined

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <StatusBanner
        eyebrow={boardState.phase === 'finished' ? '✓ Game Over' : 'Current Turn'}
        title={boardState.phase === 'finished' ? 'Final Standings' : `${turnPlayerName}'s turn`}
        subtitle={lastMoveText}
        right={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold tabular-nums">
            🎒 {boardState.bagCount} left
          </span>
        }
      />

      <ScoreStrip
        items={players.map(p => {
          const total = p.scores.reduce((sum, s) => sum + s.points, 0)
          const isTurn = p.id === turnPlayerId && boardState.phase === 'playing'
          const isWinner = boardState.winnerIds?.includes(p.id)
          return {
            id: p.id,
            name: p.guestName,
            score: total,
            badge: isWinner ? '🏆 Winner' : isTurn ? 'Playing' : undefined,
            subtitle: `${boardState.rackCounts[String(p.id)] ?? 0} tiles`,
            highlighted: isTurn || !!isWinner,
          }
        })}
      />

      {/* Board */}
      <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-2 sm:p-4 overflow-x-auto">
        <div className="grid gap-[2px] mx-auto" style={{ gridTemplateColumns: `repeat(${BOARD_SIZE}, minmax(0, 1fr))`, maxWidth: '560px' }}>
          {boardState.board.map((row, r) => row.map((cell, c) => {
            const pendingHere = pendingByCell.get(r * BOARD_SIZE + c)
            const bonus = getCellBonus(r, c)
            const isCenter = r === CENTER.row && c === CENTER.col
            const canPlaceHere = canInteract && rackVisible && !cell && !pendingHere && boardState.phase === 'playing'

            let content: string | null = null
            let value = 0
            let cellClass = 'bg-[var(--surface2)]'
            if (cell) {
              content = cell.letter
              value = cell.isBlank ? 0 : (LETTER_VALUES[cell.letter] ?? 0)
              cellClass = 'bg-[#f5e6c8] text-[var(--ink)] border border-[#d4b98c]'
            } else if (pendingHere) {
              content = pendingHere.letter
              value = pendingHere.isBlank ? 0 : (LETTER_VALUES[pendingHere.letter] ?? 0)
              cellClass = 'bg-orange-100 text-[var(--accent)] border-2 border-[var(--accent)]'
            } else if (bonus) {
              cellClass = BONUS_COLOR[bonus]
            }

            return (
              <button
                key={`${r}-${c}`}
                onClick={() => (pendingHere ? recallTile(r, c) : canPlaceHere ? placeTile(r, c) : undefined)}
                disabled={!pendingHere && !canPlaceHere}
                className={`relative aspect-square flex items-center justify-center text-[10px] sm:text-xs font-bold rounded-sm ${cellClass} ${canPlaceHere ? 'cursor-pointer hover:brightness-95' : ''}`}
              >
                {content ? (
                  <span className="relative">
                    {content}
                    {value > 0 && <span className="absolute -bottom-1 -right-2 text-[6px] sm:text-[8px] font-normal">{value}</span>}
                  </span>
                ) : isCenter ? '★' : bonus ? BONUS_LABEL[bonus] : ''}
              </button>
            )
          }))}
        </div>
      </div>

      {/* Blank letter picker */}
      {blankPickerFor && (
        <div className="bg-white border-2 border-[var(--accent)] rounded-2xl p-4">
          <div className="text-sm font-bold mb-2">Choose a letter for the blank tile:</div>
          <div className="grid grid-cols-9 gap-1">
            {A_TO_Z.map(l => (
              <button key={l} onClick={() => pickBlankLetter(l)} className="py-1.5 bg-[var(--surface2)] rounded font-bold hover:bg-[var(--accent)] hover:text-white transition-colors">
                {l}
              </button>
            ))}
          </div>
          <button onClick={() => setBlankPickerFor(null)} className="text-xs font-bold text-[var(--muted)] mt-2">Cancel</button>
        </div>
      )}

      {/* Rack + controls */}
      {boardState.phase === 'playing' && canInteract && (
        <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-4 space-y-3">
          {isLocal && !revealed ? (
            <button onClick={revealMyTiles} className={`w-full ${BTN.dark}`}>
              👁️ Reveal My Tiles
            </button>
          ) : myRack ? (
            <>
              <div className="flex gap-1.5 flex-wrap justify-center">
                {myRack.map((letter, idx) => {
                  const used = usedRackIndices.has(idx)
                  const isSelected = selectedRackIndex === idx
                  const isMarkedForExchange = exchangeSet.has(idx)
                  return (
                    <button
                      key={idx}
                      disabled={used}
                      onClick={() => exchangeMode ? toggleExchangeIndex(idx) : setSelectedRackIndex(current => current === idx ? null : idx)}
                      className={`w-10 h-10 sm:w-12 sm:h-12 rounded-lg font-black text-lg relative transition-all ${used ? 'opacity-20' : isSelected ? 'bg-[var(--accent)] text-white scale-110' : isMarkedForExchange ? 'bg-red-100 border-2 border-red-500' : 'bg-[#f5e6c8] text-[var(--ink)] border border-[#d4b98c] hover:brightness-95'}`}
                    >
                      {letter === BLANK ? '_' : letter}
                      {!used && letter !== BLANK && (
                        <span className="absolute -bottom-1 -right-1 text-[8px] font-normal">{LETTER_VALUES[letter] ?? 0}</span>
                      )}
                    </button>
                  )
                })}
              </div>

              {exchangeMode ? (
                <div className="flex gap-2">
                  <button onClick={confirmExchange} disabled={loading || exchangeIndices.length === 0} className={`flex-1 ${BTN.danger}`}>
                    Confirm Exchange ({exchangeIndices.length})
                  </button>
                  <button onClick={() => { setExchangeMode(false); setExchangeIndices([]) }} className={BTN.secondary}>
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex gap-2 flex-wrap">
                  <button onClick={playWord} disabled={loading || pending.length === 0} className={`flex-1 ${BTN.primary}`}>
                    Play Word
                  </button>
                  <button onClick={() => setPending([])} disabled={pending.length === 0} className={BTN.secondary}>
                    Recall
                  </button>
                  <button onClick={() => setExchangeMode(true)} disabled={pending.length > 0 || boardState.bagCount < 7} className={BTN.secondary}>
                    Exchange
                  </button>
                  <button onClick={pass} disabled={loading || pending.length > 0} className={BTN.secondary}>
                    Pass
                  </button>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {boardState.phase === 'playing' && !canInteract && (
        <p className="text-center py-4 font-bold text-[var(--muted)]">Waiting for {turnPlayerName}…</p>
      )}

      {boardState.phase === 'finished' && (
        <GameOverCard
          title={boardState.winnerIds && boardState.winnerIds.length > 0
            ? `Winner: ${boardState.winnerIds.map(id => playerNames.get(id)).filter(Boolean).join(' & ')}`
            : 'Game Over'}
          subtitle="Leftover-tile penalties and bonuses are reflected in the scores above."
        >
          {isHost && (
            <button onClick={startGame} disabled={loading} className={`w-full ${BTN.primary}`}>
              {loading ? 'Starting…' : '▶ New Game'}
            </button>
          )}
        </GameOverCard>
      )}

      <GameAlert message={error} />
    </div>
  )
}
