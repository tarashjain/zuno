'use client'
import { useEffect, useState } from 'react'
import {
  DEFAULT_MAFIA_SETTINGS,
  MAFIA_MIN_PLAYERS,
  normalizeMafiaSettings,
  recommendedMafiaComposition,
  validateMafiaComposition,
  type MafiaComposition,
  type MafiaSettings,
} from '@/lib/mafia'
import { BTN, GameAlert, GameHero } from '@/components/games/GameUI'

const SETTINGS_STORAGE_KEY = 'zuno_mafia_settings_v1'

export default function MafiaSetup({
  playerCount,
  isLocal,
  isHost,
  loading,
  error,
  onStart,
  onBackToLobby,
}: {
  playerCount: number
  isLocal: boolean
  isHost: boolean
  loading: boolean
  error: string | null
  onStart: (composition: MafiaComposition, settings: MafiaSettings) => void
  onBackToLobby: () => void
}) {
  const canPlay = playerCount >= MAFIA_MIN_PLAYERS
  const [composition, setComposition] = useState<MafiaComposition>(() =>
    canPlay ? recommendedMafiaComposition(playerCount) : { mafia: 1, doctor: 1, detective: 1 }
  )
  const [settings, setSettings] = useState<MafiaSettings>(DEFAULT_MAFIA_SETTINGS)
  const [showRules, setShowRules] = useState(false)

  // Remember preferred house rules across sessions on this device
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY)
      if (saved) setSettings(normalizeMafiaSettings(JSON.parse(saved)))
    } catch {
      // ignore storage errors
    }
  }, [])

  useEffect(() => {
    if (canPlay) {
      setComposition(recommendedMafiaComposition(playerCount))
    }
  }, [playerCount, canPlay])

  const updateSettings = (patch: Partial<MafiaSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch }
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const validation = validateMafiaComposition(playerCount, composition)

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <GameHero
        emoji="🌙"
        title="Mafia"
        description={
          isLocal
            ? 'GM-Led Table (One Phone): Pass the phone for private role reveals, read story scripts aloud, and record night/day outcomes with Undo.'
            : 'Multi-Phone Room: Private roles on every phone, sequential anti-tell night turns, and secret-ballot voting.'
        }
      />

      {!canPlay && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-center space-y-3">
          <p className="text-sm font-bold text-amber-900">
            Mafia needs at least {MAFIA_MIN_PLAYERS} players (currently {playerCount}).
          </p>
          {isHost && (
            <button type="button" onClick={onBackToLobby} disabled={loading} className={BTN.secondary}>
              ← Back to Lobby to Add Players
            </button>
          )}
        </div>
      )}

      {canPlay && isHost && (
        <>
          {playerCount <= 5 && (
            <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-center">
              Tip: 4–5 players works for fast rounds; 6–12 players gives the deepest Mafia balance.
            </p>
          )}

          {/* Role Composition */}
          <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]">
                🃏 Role Composition ({playerCount} players)
              </h3>
              <button
                type="button"
                onClick={() => setComposition(recommendedMafiaComposition(playerCount))}
                className="text-xs font-bold text-[var(--accent)] hover:underline"
              >
                ⚖️ Reset Balanced
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[var(--paper)] border border-[var(--border)] p-3 flex items-center justify-between">
                <span className="font-bold text-sm">🔪 Mafia</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setComposition(c => ({ ...c, mafia: Math.max(1, c.mafia - 1) }))}
                    className="w-7 h-7 rounded-lg bg-white border border-[var(--border)] font-black"
                  >
                    −
                  </button>
                  <span className="font-mono font-black w-5 text-center">{composition.mafia}</span>
                  <button
                    type="button"
                    onClick={() => setComposition(c => ({ ...c, mafia: c.mafia + 1 }))}
                    className="w-7 h-7 rounded-lg bg-white border border-[var(--border)] font-black"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[var(--paper)] border border-[var(--border)] p-3 flex items-center justify-between">
                <span className="font-bold text-sm">🩺 Doctor</span>
                <button
                  type="button"
                  onClick={() => setComposition(c => ({ ...c, doctor: c.doctor ? 0 : 1 }))}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold border ${
                    composition.doctor
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-white text-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  {composition.doctor ? '1 (On)' : '0 (Off)'}
                </button>
              </div>

              <div className="rounded-xl bg-[var(--paper)] border border-[var(--border)] p-3 flex items-center justify-between">
                <span className="font-bold text-sm">🔍 Detective</span>
                <button
                  type="button"
                  onClick={() => setComposition(c => ({ ...c, detective: c.detective ? 0 : 1 }))}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold border ${
                    composition.detective
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-white text-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  {composition.detective ? '1 (On)' : '0 (Off)'}
                </button>
              </div>

              <div className="rounded-xl bg-[var(--cream)] border border-[var(--border)] p-3 flex items-center justify-between">
                <span className="font-bold text-sm">🏡 Villagers</span>
                <span className="font-mono font-black text-base">
                  {validation.ok ? validation.villagers : '—'}
                </span>
              </div>
            </div>

            {!validation.ok && (
              <p className="text-xs font-bold text-red-600">{validation.error}</p>
            )}
          </div>

          {/* House Rules */}
          <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-5 space-y-3">
            <button
              type="button"
              onClick={() => setShowRules(prev => !prev)}
              className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-widest text-[var(--muted)]"
            >
              <span>⚙️ House Rules & Settings</span>
              <span>{showRules ? 'Hide ▲' : 'Customize ▼'}</span>
            </button>

            {showRules && (
              <div className="space-y-3 pt-2 border-t border-[var(--border)] text-sm">
                <label className="flex items-center justify-between gap-3 font-semibold">
                  <span>Doctor can save themselves</span>
                  <input
                    type="checkbox"
                    checked={settings.allowDoctorSelfSave}
                    onChange={e => updateSettings({ allowDoctorSelfSave: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 font-semibold">
                  <span>Doctor can save same player twice in a row</span>
                  <input
                    type="checkbox"
                    checked={settings.allowDoctorRepeatSave}
                    onChange={e => updateSettings({ allowDoctorRepeatSave: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 font-semibold">
                  <span>Reveal role on elimination</span>
                  <input
                    type="checkbox"
                    checked={settings.revealRoleOnDeath}
                    onChange={e => updateSettings({ revealRoleOnDeath: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 font-semibold">
                  <span>Dim low-glare role card (anti-peek)</span>
                  <input
                    type="checkbox"
                    checked={settings.dimRoleCard}
                    onChange={e => updateSettings({ dimRoleCard: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 font-semibold">
                  <span>Brief GM cues (shorter narration)</span>
                  <input
                    type="checkbox"
                    checked={settings.briefNarration}
                    onChange={e => updateSettings({ briefNarration: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>

                <div className="flex items-center justify-between gap-3 font-semibold">
                  <span>Day vote tie rule</span>
                  <select
                    value={settings.tieRule}
                    onChange={e => updateSettings({ tieRule: e.target.value as MafiaSettings['tieRule'] })}
                    className="rounded-lg border border-[var(--border)] bg-[var(--paper)] px-2.5 py-1.5 text-xs font-bold"
                  >
                    <option value="no-elim">No elimination</option>
                    <option value="revote">Revote tied players</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-3 font-semibold">
                  <span>Day discussion timer</span>
                  <select
                    value={settings.discussionTimerSec}
                    onChange={e => updateSettings({ discussionTimerSec: Number(e.target.value) })}
                    className="rounded-lg border border-[var(--border)] bg-[var(--paper)] px-2.5 py-1.5 text-xs font-bold"
                  >
                    <option value={0}>Off</option>
                    <option value={60}>1 min</option>
                    <option value={120}>2 min</option>
                    <option value={180}>3 min</option>
                    <option value={300}>5 min</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onStart(composition, settings)}
              disabled={loading || !validation.ok}
              className={`w-full ${BTN.primary}`}
            >
              🃏 Deal Secret Roles →
            </button>
            <button
              type="button"
              onClick={onBackToLobby}
              disabled={loading}
              className={`w-full ${BTN.secondary}`}
            >
              ← Back to Lobby
            </button>
          </div>
        </>
      )}

      {canPlay && !isHost && (
        <p className="text-center py-6 font-bold text-[var(--muted)]">
          Waiting for the host to confirm roles and deal cards…
        </p>
      )}

      <GameAlert message={error} />
    </div>
  )
}
