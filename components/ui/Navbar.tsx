'use client'
import { useState, useRef, useEffect } from 'react'
import { useSession, signOut } from 'next-auth/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { NAVBAR_CATEGORIES, type GameCategory } from '@/lib/game-catalog'
import { hasCustomDisplayName } from '@/lib/display-name'

function DropdownMenu({ category, pathname, onClose }: { category: GameCategory; pathname: string; onClose: () => void }) {
  return (
    <div className="absolute top-full left-0 mt-2 w-72 max-h-[75vh] overflow-y-auto bg-[var(--surface)] border-2 border-[var(--border)] rounded-2xl shadow-xl z-50 animate-in">
      <div className="px-4 py-2.5 bg-[var(--cream)] border-b border-[var(--border)]">
        <span className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
          {category.emoji} {category.label}
        </span>
      </div>
      <div className="divide-y divide-[var(--border)]/50">
        {category.games.map((game) => {
          const isActive = pathname === game.href || pathname.startsWith(`${game.href}/`)
          return (
            <Link
              key={game.slug}
              href={game.href}
              onClick={onClose}
              className={`flex items-start gap-3 px-4 py-3 transition-colors group ${isActive ? 'bg-[var(--surface2)]' : 'hover:bg-[var(--surface2)]'}`}
            >
              <span className="text-lg leading-none mt-0.5 shrink-0">{game.emoji}</span>
              <div className="min-w-0">
                <div className={`font-bold text-sm transition-colors ${isActive ? 'text-[var(--accent)]' : 'text-[var(--text)] group-hover:text-[var(--accent)]'}`}>
                  {game.name}
                </div>
                <div className="text-xs text-[var(--muted)] mt-0.5 line-clamp-1">{game.desc}</div>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export default function Navbar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  const [openCat, setOpenCat] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null)
  const navRef = useRef<HTMLDivElement>(null)

  // Close dropdown on outside click (only listen while a dropdown is open)
  useEffect(() => {
    if (!openCat) return
    const handler = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenCat(null)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [openCat])

  useEffect(() => { setMobileOpen(false); setOpenCat(null) }, [pathname])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1536px)')
    const closeOnDesktop = () => { if (desktop.matches) setMobileOpen(false) }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMobileOpen(false); setOpenCat(null) }
    }
    desktop.addEventListener('change', closeOnDesktop)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      desktop.removeEventListener('change', closeOnDesktop)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  // Prevent body scroll when mobile menu open
  useEffect(() => {
    if (!mobileOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [mobileOpen])

  return (
    <>
      <nav
        ref={navRef}
        className="sticky top-0 z-40 h-16 bg-[var(--surface)] shadow-sm md:bg-[var(--surface)]/95 md:backdrop-blur-md border-b border-[var(--border)] flex items-center px-4 md:px-6"
      >
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 mr-4 flex-shrink-0" onClick={() => setOpenCat(null)}>
          <span className="text-xl font-black tracking-tighter leading-none">
            ZU<span className="text-[var(--accent)]">N</span>O
          </span>
        </Link>

        {/* Desktop category nav */}
        <div className="hidden 2xl:flex items-center gap-0.5 flex-1">
          {NAVBAR_CATEGORIES.map((cat) => {
            const catActive = cat.games.some(g => pathname === g.href || pathname.startsWith(`${g.href}/`))
            return (
              <div key={cat.label} className="relative">
                <button
                  onClick={() => setOpenCat(openCat === cat.label ? null : cat.label)}
                  className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors
                    ${openCat === cat.label || catActive
                      ? 'bg-[var(--surface2)] text-[var(--accent)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface2)]'
                    }`}
                >
                  <span>{cat.emoji}</span>
                  <span>{cat.label}</span>
                  <svg
                    className={`w-3.5 h-3.5 transition-transform ${openCat === cat.label ? 'rotate-180' : ''}`}
                    fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {openCat === cat.label && (
                  <DropdownMenu category={cat} pathname={pathname} onClose={() => setOpenCat(null)} />
                )}
              </div>
            )
          })}
          <div className="ml-2">
            <Link
              href="/games/score-keeper"
              onClick={() => setOpenCat(null)}
              aria-current={pathname === '/games/score-keeper' ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${pathname === '/games/score-keeper' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface2)]'}`}
            >
              <span>📝</span>
              <span>Score Keeper</span>
            </Link>
          </div>
          <Link
            href="/tiny-decision"
            onClick={() => setOpenCat(null)}
            aria-current={pathname === '/tiny-decision' ? 'page' : undefined}
            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${pathname === '/tiny-decision' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface2)]'}`}
          >
            <span>🤔</span>
            Tiny Decision
          </Link>
          <Link
            href="/games/buzzer"
            onClick={() => setOpenCat(null)}
            aria-current={pathname === '/games/buzzer' ? 'page' : undefined}
            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${pathname === '/games/buzzer' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface2)]'}`}
          >
            <span>🔔</span>
            Buzzer
          </Link>
          <Link
            href="/turn-order"
            onClick={() => setOpenCat(null)}
            aria-current={pathname === '/turn-order' ? 'page' : undefined}
            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${pathname === '/turn-order' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface2)]'}`}
          >
            <span>🔀</span>
            Turn Order
          </Link>
        </div>

        {/* Desktop right side */}
        <div className="hidden 2xl:flex items-center gap-2.5 ml-auto">
          <Link
            href="/join"
            aria-current={pathname === '/join' ? 'page' : undefined}
            className={`flex items-center gap-1.5 text-sm font-bold px-3 py-2 rounded-xl border transition-colors whitespace-nowrap ${pathname === '/join' ? 'bg-[var(--cream)] border-[var(--accent)] text-[var(--accent)]' : 'bg-[var(--surface2)] border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--accent)]'}`}
          >
            🔑 Join Room
          </Link>
          {session ? (
            <>
              <Link
                href="/history"
                aria-current={pathname === '/history' ? 'page' : undefined}
                className={`text-sm font-semibold transition-colors px-2.5 py-2 rounded-lg whitespace-nowrap ${pathname === '/history' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}
              >
                My Games
              </Link>
              <Link
                href="/account"
                title="Edit display name"
                aria-current={pathname === '/account' ? 'page' : undefined}
                className={`flex items-center gap-2 rounded-xl px-3 py-1.5 border transition-colors ${
                  pathname === '/account'
                    ? 'bg-[var(--cream)] border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--surface2)] border-[var(--border)] hover:border-[var(--accent)]'
                }`}
              >
                {session?.user?.image ? (
                  <img src={session.user.image} alt="" className="w-6 h-6 rounded-full" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[var(--accent)] flex items-center justify-center text-xs font-bold text-white">
                    {session?.user?.name?.[0]?.toUpperCase() ?? session?.user?.email?.[0]?.toUpperCase()}
                  </div>
                )}
                <span className="text-sm font-semibold max-w-[120px] truncate">
                  {session?.user?.name ?? session?.user?.email}
                </span>
              </Link>
              <button
                onClick={() => signOut()}
                className="text-sm font-semibold text-[var(--muted)] hover:text-[var(--red)] transition-colors px-2 py-1"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/auth/signin"
                className="text-sm font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-colors px-3 py-2"
              >
                Sign in
              </Link>
              <Link
                href="/auth/register"
                className="text-sm font-bold bg-[var(--accent)] text-white px-4 py-2 rounded-xl hover:brightness-110 transition-all"
              >
                Sign up
              </Link>
            </>
          )}
        </div>

        {/* Mobile right: join shortcut + auth shortcut + hamburger */}
        <div className="flex 2xl:hidden items-center gap-2 ml-auto">
          <Link
            href="/join"
            className="text-sm font-bold text-[var(--accent)]"
          >
            🔑 Join
          </Link>
          {!session && (
            <Link href="/auth/signin" className="text-sm font-bold text-[var(--accent)]">
              Sign in
            </Link>
          )}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="w-9 h-9 flex flex-col items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--surface2)] transition-colors"
            aria-label="Menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
          >
            <span className={`block w-5 h-0.5 bg-[var(--text)] transition-all ${mobileOpen ? 'rotate-45 translate-y-2' : ''}`} />
            <span className={`block w-5 h-0.5 bg-[var(--text)] transition-all ${mobileOpen ? 'opacity-0' : ''}`} />
            <span className={`block w-5 h-0.5 bg-[var(--text)] transition-all ${mobileOpen ? '-rotate-45 -translate-y-2' : ''}`} />
          </button>
        </div>
      </nav>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-30 2xl:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile drawer */}
      <div
        id="mobile-navigation"
        aria-hidden={!mobileOpen}
        className={`fixed top-16 right-0 h-[calc(100vh-64px)] w-80 max-w-[90vw] bg-[var(--surface)] shadow-2xl border-l border-[var(--border)] z-40 2xl:hidden transition-transform duration-300 ease-out overflow-y-auto
          ${mobileOpen ? 'visible translate-x-0' : 'invisible translate-x-full'}`}
      >
        <div className="p-4 space-y-1">
          {/* Game categories */}
          {NAVBAR_CATEGORIES.map((cat) => (
            <div key={cat.label}>
              <button
                onClick={() => setMobileExpanded(mobileExpanded === cat.label ? null : cat.label)}
                className="w-full flex items-center justify-between px-3 py-3 rounded-xl hover:bg-[var(--surface2)] transition-colors"
              >
                <span className="font-bold text-base flex items-center gap-2">
                  <span>{cat.emoji}</span>
                  <span>{cat.label}</span>
                </span>
                <svg
                  className={`w-4 h-4 text-[var(--muted)] transition-transform ${mobileExpanded === cat.label ? 'rotate-180' : ''}`}
                  fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {mobileExpanded === cat.label && (
                <div className="ml-4 mt-1 space-y-0.5 border-l border-[var(--border)] pl-3">
                  {cat.games.map((game) => (
                    <Link
                      key={game.slug}
                      href={`/games/${game.slug}`}
                      className="flex flex-col px-3 py-2.5 rounded-lg hover:bg-[var(--surface2)] transition-colors"
                    >
                      <span className="font-semibold text-sm text-[var(--text)]">{game.name}</span>
                      <span className="text-xs text-[var(--muted)] mt-0.5">{game.desc}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}

          <div className="mt-2">
            <Link
              href="/games/score-keeper"
              aria-current={pathname === '/games/score-keeper' ? 'page' : undefined}
              className={`flex items-center gap-2 px-3 py-3 rounded-xl font-semibold transition-colors ${pathname === '/games/score-keeper' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'hover:bg-[var(--surface2)]'}`}
            >
              📝 Score Keeper
            </Link>
          </div>

          <Link
            href="/tiny-decision"
            onClick={() => setMobileOpen(false)}
            aria-current={pathname === '/tiny-decision' ? 'page' : undefined}
            className={`flex items-center gap-2 px-3 py-3 rounded-xl font-semibold transition-colors ${pathname === '/tiny-decision' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'hover:bg-[var(--surface2)]'}`}
          >
            <span>🤔</span>
            Tiny Decision
          </Link>

          <Link
            href="/games/buzzer"
            onClick={() => setMobileOpen(false)}
            aria-current={pathname === '/games/buzzer' ? 'page' : undefined}
            className={`flex items-center gap-2 px-3 py-3 rounded-xl font-semibold transition-colors ${pathname === '/games/buzzer' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'hover:bg-[var(--surface2)]'}`}
          >
            <span>🔔</span>
            Buzzer
          </Link>

          <Link
            href="/turn-order"
            onClick={() => setMobileOpen(false)}
            aria-current={pathname === '/turn-order' ? 'page' : undefined}
            className={`flex items-center gap-2 px-3 py-3 rounded-xl font-semibold transition-colors ${pathname === '/turn-order' ? 'bg-[var(--surface2)] text-[var(--accent)]' : 'hover:bg-[var(--surface2)]'}`}
          >
            <span>🔀</span>
            Turn Order
          </Link>

          <div className="border-t border-[var(--border)] my-3" />

          {/* Auth section */}
          {session ? (
            <>
              <Link
                href="/account"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-3 px-3 py-3 bg-[var(--surface2)] border border-[var(--border)] hover:border-[var(--accent)] rounded-xl mb-2 transition-colors"
              >
                {session?.user?.image ? (
                  <img src={session.user.image} alt="" className="w-9 h-9 rounded-full" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[var(--accent)] flex items-center justify-center text-sm font-bold text-white shrink-0">
                    {session?.user?.name?.[0]?.toUpperCase() ?? session?.user?.email?.[0]?.toUpperCase() ?? '?'}
                  </div>
                )}
                <div className="min-w-0 overflow-hidden">
                  <div className="font-bold text-sm truncate">{session?.user?.name ?? session?.user?.email}</div>
                  <div className="text-xs text-[var(--muted)] truncate">
                    {hasCustomDisplayName(session?.user?.name, session?.user?.email)
                      ? session?.user?.email
                      : 'Tap to set a display name'}
                  </div>
                </div>
              </Link>
              <Link
                href="/history"
                className="flex items-center gap-2 px-3 py-3 rounded-xl hover:bg-[var(--surface2)] font-semibold transition-colors"
              >
                📋 My Game History
              </Link>
              <button
                onClick={() => signOut()}
                className="w-full flex items-center gap-2 px-3 py-3 rounded-xl hover:bg-[var(--surface2)] font-semibold text-[var(--red)] transition-colors text-left"
              >
                ← Sign out
              </button>
            </>
          ) : (
            <div className="space-y-2 pt-1">
              <Link
                href="/auth/signin"
                className="block text-center w-full py-3 rounded-xl border border-[var(--border)] font-bold hover:border-[var(--accent)] transition-colors"
              >
                Sign in
              </Link>
              <Link
                href="/auth/register"
                className="block text-center w-full py-3 rounded-xl bg-[var(--accent)] font-bold text-white hover:brightness-110 transition-all"
              >
                Create account
              </Link>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
