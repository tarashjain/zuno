'use client'
import { useState } from 'react'

export default function ShareLinkButton({
  title,
  text,
  className,
}: {
  title: string
  text?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)

  const handleShare = async () => {
    const url = window.location.href
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
        return
      }
    } catch {
      // Fall through to native share if clipboard write is blocked
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: text ?? `Check out ${title} on Zuno!`, url })
      } catch {
        // User dismissed share sheet
      }
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      className={
        className ??
        'px-5 py-3 bg-white text-[var(--text)] font-bold rounded-xl border-2 border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all'
      }
    >
      {copied ? '✓ Link Copied!' : '🔗 Share Link'}
    </button>
  )
}
