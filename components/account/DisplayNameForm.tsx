'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { MAX_DISPLAY_NAME_LENGTH, resolveUserDisplayName } from '@/lib/display-name'

export default function DisplayNameForm({
  email,
  initialDisplayName,
}: {
  email: string
  initialDisplayName: string | null
}) {
  const router = useRouter()
  const { update } = useSession()
  const [displayName, setDisplayName] = useState(initialDisplayName ?? '')
  const [savedDisplayName, setSavedDisplayName] = useState(initialDisplayName ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const trimmed = displayName.trim().replace(/\s+/g, ' ')
  const previewName = resolveUserDisplayName(trimmed, email)
  const isDirty = trimmed !== savedDisplayName

  const saveName = async (nextValue: string) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const response = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: nextValue }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setError(data?.error ?? 'Could not update display name.')
        return
      }
      const persisted = typeof data?.displayName === 'string' ? data.displayName : ''
      setDisplayName(persisted)
      setSavedDisplayName(persisted)
      await update()
      router.refresh()
      setMessage(persisted ? `Display name updated to "${persisted}".` : 'Display name cleared.')
    } catch {
      setError('Could not update display name. Try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void saveName(displayName)
  }

  return (
    <div className="bg-white border-2 border-[var(--border)] rounded-2xl p-6 sm:p-8 space-y-6">
      <div className="flex items-center gap-4 p-4 bg-[var(--cream)] border border-[var(--border)] rounded-xl">
        <div className="w-12 h-12 rounded-full bg-[var(--accent)] flex items-center justify-center text-lg font-black text-white shrink-0">
          {previewName[0]?.toUpperCase() ?? '?'}
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
            How you appear in Zuno
          </p>
          <p className="text-lg font-black truncate">{previewName}</p>
          {trimmed && (
            <p className="text-xs font-medium text-[var(--muted)] truncate">{email}</p>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="display-name-input" className="text-sm font-bold">
              Display Name
            </label>
            <span className="text-xs font-semibold text-[var(--muted)]">
              {trimmed.length}/{MAX_DISPLAY_NAME_LENGTH}
            </span>
          </div>
          <input
            id="display-name-input"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Alex"
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            className="w-full px-4 py-3 bg-[var(--paper)] border-2 border-[var(--border)] rounded-xl text-sm font-semibold focus:outline-none focus:border-[var(--accent)] transition-colors"
          />
          <p className="text-xs text-[var(--muted)] mt-2">
            Shown in the navbar, hosted room lobbies, and pre-filled when you join a room. Your email stays private to guests.
          </p>
        </div>

        <div>
          <label className="block text-sm font-bold mb-2">Email</label>
          <input
            type="email"
            value={email}
            disabled
            className="w-full px-4 py-3 bg-[var(--surface2)] border border-[var(--border)] rounded-xl text-sm font-medium text-[var(--muted)] cursor-not-allowed"
          />
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-700">
            {error}
          </div>
        )}
        {message && (
          <div className="p-3 bg-green-50 border border-green-200 rounded-xl text-sm font-semibold text-green-700">
            {message}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving || !isDirty}
            className="px-6 py-3 bg-[var(--accent)] text-white font-bold rounded-xl hover:brightness-110 transition-all shadow-[0_2px_0_#b83208] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving…' : 'Save Display Name'}
          </button>
          {savedDisplayName && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveName('')}
              className="px-4 py-3 bg-[var(--surface2)] text-[var(--text)] font-bold rounded-xl border border-[var(--border)] hover:border-[var(--accent)] transition-colors disabled:opacity-50"
            >
              Clear Name
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
