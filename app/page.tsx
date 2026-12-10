import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { GAME_CATEGORIES, QUICK_TOOLS } from '@/lib/game-catalog'
import { hasCustomDisplayName } from '@/lib/display-name'

export default async function Home() {
  const session = await getServerSession(authOptions)
  const greetingName = hasCustomDisplayName(session?.user?.name, session?.user?.email)
    ? session?.user?.name
    : null

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 md:py-16">
      {/* Hero */}
      <div className="mb-14 text-center">
        <div className="inline-flex items-center gap-2 bg-[var(--cream)] border border-[var(--border)] rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-5">
          {greetingName ? `👋 Welcome back, ${greetingName}` : '🎮 Party Game Hub'}
        </div>
        <h1 className="text-5xl md:text-7xl font-black tracking-tighter leading-none mb-4">
          ZU<span className="text-[var(--accent)]">N</span>O
        </h1>
        <p className="text-[var(--muted)] text-lg md:text-xl font-medium max-w-lg mx-auto mb-8">
          Play word, card, dice, and family games together — on one device or across phones via room code.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          {!session ? (
            <>
              <Link
                href="/auth/register"
                className="w-full sm:w-auto px-8 py-3.5 bg-[var(--accent)] text-white font-bold rounded-xl hover:brightness-110 transition-all shadow-[0_2px_0_#b83208] text-base text-center"
              >
                Create Account →
              </Link>
              <Link
                href="/auth/signin"
                className="w-full sm:w-auto px-8 py-3.5 bg-white border-2 border-[var(--border)] font-bold rounded-xl hover:border-[var(--accent)] transition-all text-base text-center"
              >
                Sign in
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/join"
                className="w-full sm:w-auto px-7 py-3.5 bg-[var(--accent)] text-white font-bold rounded-xl hover:brightness-110 transition-all shadow-[0_2px_0_#b83208] text-base text-center"
              >
                🔑 Join a Room
              </Link>
              <Link
                href="/history"
                className="w-full sm:w-auto px-7 py-3.5 bg-white border-2 border-[var(--border)] font-bold rounded-xl hover:border-[var(--accent)] transition-all text-base text-center"
              >
                📋 My Games
              </Link>
            </>
          )}
        </div>

        {!session && (
          <p className="mt-5 text-sm font-semibold text-[var(--muted)]">
            Have a room code?{' '}
            <Link href="/join" className="text-[var(--accent)] font-bold hover:underline">
              Join a Room →
            </Link>
          </p>
        )}
      </div>

      {/* Game Hub */}
      <div className="space-y-10">
        {GAME_CATEGORIES.map(category => (
          <section key={category.label}>
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-[var(--border)]">
              <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
                <span>{category.emoji}</span>
                <span>{category.label}</span>
              </h2>
              <span className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">
                {category.games.length} {category.games.length === 1 ? 'game' : 'games'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {category.games.map(game => (
                <Link
                  key={game.slug}
                  href={game.href}
                  className="group bg-white border-2 border-[var(--border)] rounded-2xl p-4 hover:border-[var(--accent)] hover:bg-[var(--cream)]/40 transition-all flex flex-col"
                >
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <span className="text-3xl leading-none">{game.emoji}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[var(--surface2)] text-[var(--muted)] border border-[var(--border)]">
                      {game.modeLabel}
                    </span>
                  </div>
                  <h3 className="font-black text-base text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                    {game.name}
                  </h3>
                  <p className="text-xs font-semibold text-[var(--muted)] mt-1 leading-relaxed flex-1">
                    {game.desc}
                  </p>
                  <span className="mt-3 text-xs font-bold text-[var(--accent)] inline-flex items-center gap-1">
                    Play <span className="group-hover:translate-x-1 transition-transform">→</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}

        {/* Quick Tools */}
        <section>
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-[var(--border)]">
            <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <span>🧰</span>
              <span>Quick Tools</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {QUICK_TOOLS.map(tool => (
              <Link
                key={tool.slug}
                href={tool.href}
                className="group bg-[var(--cream)] border-2 border-[var(--border)] rounded-2xl p-4 hover:border-[var(--accent)] transition-all flex items-center gap-4"
              >
                <span className="text-3xl shrink-0">{tool.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-black text-base text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                      {tool.name}
                    </h3>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white text-[var(--muted)] border border-[var(--border)]">
                      {tool.modeLabel}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[var(--muted)] mt-0.5">{tool.desc}</p>
                </div>
                <span className="text-[var(--accent)] font-bold group-hover:translate-x-1 transition-transform">→</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
