import Link from 'next/link'
import { APP_VERSION } from '@/lib/version'

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-[var(--border)] bg-[var(--surface)]/80">
      <div className="max-w-5xl mx-auto px-4 md:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <div className="flex items-center gap-2 font-semibold">
          <Link href="/" className="font-black tracking-tighter text-sm text-[var(--ink)]">
            ZU<span className="text-[var(--accent)]">N</span>O
          </Link>
          <span>·</span>
          <span>Party Game Hub</span>
        </div>
        <span
          aria-label={`Version ${APP_VERSION}`}
          className="font-mono font-bold px-2.5 py-0.5 rounded-full bg-[var(--cream)] border border-[var(--border)] text-[var(--ink)]"
        >
          v{APP_VERSION}
        </span>
      </div>
    </footer>
  )
}
