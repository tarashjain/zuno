'use client'

import type { ReactNode } from 'react'

export const BTN = {
  primary: 'rounded-xl bg-[var(--accent)] text-white font-bold px-5 py-3 hover:brightness-110 active:translate-y-[1px] disabled:opacity-45 disabled:cursor-not-allowed transition-all shadow-[0_2px_0_#b83208]',
  secondary: 'rounded-xl bg-[var(--surface2)] text-[var(--ink)] border-2 border-[var(--border)] font-bold px-4 py-3 hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors',
  ghost: 'rounded-xl bg-white text-[var(--ink)] border-2 border-[var(--border)] font-bold px-4 py-3 hover:border-[var(--ink)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors',
  dark: 'rounded-xl bg-[var(--ink)] text-[var(--paper)] font-bold px-5 py-3 hover:brightness-125 disabled:opacity-45 disabled:cursor-not-allowed transition-all',
  success: 'rounded-xl bg-[#16a34a] text-white font-bold px-4 py-3 hover:brightness-110 active:translate-y-[1px] disabled:opacity-45 disabled:cursor-not-allowed transition-all shadow-[0_2px_0_#166534]',
  danger: 'rounded-xl bg-[#dc2626] text-white font-bold px-4 py-3 hover:brightness-110 active:translate-y-[1px] disabled:opacity-45 disabled:cursor-not-allowed transition-all shadow-[0_2px_0_#991b1b]',
} as const

export function GameCard({
  children,
  tone = 'white',
  className = '',
}: {
  children: ReactNode
  tone?: 'white' | 'cream' | 'surface' | 'ink'
  className?: string
}) {
  const toneClass =
    tone === 'cream'
      ? 'bg-[var(--cream)] border-2 border-[var(--border)] text-[var(--ink)]'
      : tone === 'surface'
        ? 'bg-[var(--surface2)] border-2 border-[var(--border)] text-[var(--ink)]'
        : tone === 'ink'
          ? 'bg-[var(--ink)] border-2 border-[var(--ink)] text-[var(--paper)]'
          : 'bg-white border-2 border-[var(--border)] text-[var(--ink)]'
  return <div className={`rounded-2xl p-5 ${toneClass} ${className}`}>{children}</div>
}

export function GameHero({
  emoji,
  title,
  description,
  eyebrow,
}: {
  emoji: string
  title: string
  description: string
  eyebrow?: string
}) {
  return (
    <div className="bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-6 text-center mb-5">
      {eyebrow && (
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--accent)] mb-2">
          {eyebrow}
        </p>
      )}
      <div className="text-4xl mb-2">{emoji}</div>
      <h2 className="text-2xl font-black tracking-tight mb-1.5">{title}</h2>
      <p className="text-sm font-semibold text-[var(--muted)] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
    </div>
  )
}

export function StatusBanner({
  eyebrow,
  title,
  subtitle,
  right,
  tone = 'ink',
}: {
  eyebrow: string
  title: string
  subtitle?: string
  right?: ReactNode
  tone?: 'ink' | 'cream'
}) {
  const isInk = tone === 'ink'
  return (
    <div
      className={`rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3 ${
        isInk
          ? 'bg-[var(--ink)] text-[var(--paper)]'
          : 'bg-[var(--cream)] border-2 border-[var(--border)] text-[var(--ink)]'
      }`}
    >
      <div className="min-w-0">
        <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${isInk ? 'opacity-70' : 'text-[var(--muted)]'}`}>
          {eyebrow}
        </p>
        <p className="text-lg sm:text-xl font-black tracking-tight truncate mt-0.5">{title}</p>
        {subtitle && (
          <p className={`text-xs sm:text-sm font-semibold mt-0.5 ${isInk ? 'opacity-80' : 'text-[var(--muted)]'}`}>
            {subtitle}
          </p>
        )}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  )
}

export type ScoreStripItem = {
  id: string | number
  name: string
  score: string | number
  badge?: string
  subtitle?: string
  highlighted?: boolean
  muted?: boolean
}

export function ScoreStrip({ items }: { items: ScoreStripItem[] }) {
  return (
    <div className="flex gap-2.5 flex-wrap">
      {items.map(item => (
        <div
          key={item.id}
          className={`flex-1 min-w-[100px] rounded-2xl border-2 px-3.5 py-3 text-center transition-colors ${
            item.highlighted
              ? 'bg-[var(--cream)] border-[var(--accent)]'
              : 'bg-white border-[var(--border)]'
          } ${item.muted ? 'opacity-50' : ''}`}
        >
          {item.badge && (
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--accent)] mb-0.5">
              {item.badge}
            </div>
          )}
          <div className="text-xs font-bold text-[var(--muted)] uppercase tracking-wide truncate">
            {item.name}
          </div>
          <div className="text-2xl font-mono font-bold tabular-nums text-[var(--accent)] mt-0.5">
            {item.score}
          </div>
          {item.subtitle && (
            <div className="text-[11px] font-semibold text-[var(--muted)] mt-0.5">{item.subtitle}</div>
          )}
        </div>
      ))}
    </div>
  )
}

export function GameAlert({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-sm font-bold text-[var(--red)]"
    >
      {message}
    </p>
  )
}

export function GameToast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[var(--ink)] text-[var(--paper)] text-sm font-bold px-5 py-3 rounded-full z-50 shadow-xl border border-white/10 animate-in"
    >
      {message}
    </div>
  )
}

export function GameOverCard({
  emoji = '🏆',
  eyebrow = 'Game Over',
  title,
  subtitle,
  children,
}: {
  emoji?: string
  eyebrow?: string
  title: string
  subtitle?: string
  children?: ReactNode
}) {
  return (
    <div className="bg-[var(--ink)] text-[var(--paper)] rounded-2xl p-6 sm:p-8 text-center space-y-4">
      <div className="text-5xl">{emoji}</div>
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] opacity-65 mb-1">{eyebrow}</p>
        <h2 className="text-3xl font-black tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm font-semibold opacity-80 mt-1.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}
