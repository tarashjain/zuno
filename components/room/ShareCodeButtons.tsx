'use client'
import { useState } from 'react'
import { buildRoomShareMessage } from '@/lib/share-text'

export default function ShareCodeButtons({ code, gameName }: { code: string; gameName: string }) {
  const [copied, setCopied] = useState<'link' | 'code' | null>(null)

  const getMessage = () => buildRoomShareMessage(gameName, code, window.location.href)

  const handleMessage = () => {
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    window.location.href = `sms:${isIOS ? '&' : '?'}body=${encodeURIComponent(getMessage())}`
  }

  const handleWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(getMessage())}`, '_blank')
  }

  const copyText = async (value: string, kind: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      setTimeout(() => setCopied(prev => (prev === kind ? null : prev)), 2000)
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="flex flex-wrap gap-2 mt-3">
      <button
        type="button"
        onClick={() => void copyText(window.location.href, 'link')}
        className="flex items-center gap-1.5 text-xs font-bold bg-white border-2 border-[var(--border)] rounded-lg px-3 py-2 hover:border-[var(--accent)] transition-colors"
      >
        {copied === 'link' ? '✓ Link Copied!' : '🔗 Copy Link'}
      </button>
      <button
        type="button"
        onClick={() => void copyText(code, 'code')}
        className="flex items-center gap-1.5 text-xs font-bold bg-white border-2 border-[var(--border)] rounded-lg px-3 py-2 hover:border-[var(--accent)] transition-colors"
      >
        {copied === 'code' ? '✓ Code Copied!' : '📋 Copy Code'}
      </button>
      <button
        type="button"
        onClick={handleMessage}
        className="flex items-center gap-1.5 text-xs font-bold bg-white border-2 border-[var(--border)] rounded-lg px-3 py-2 hover:border-[var(--accent)] transition-colors"
      >
        💬 Message
      </button>
      <button
        type="button"
        onClick={handleWhatsApp}
        className="flex items-center gap-1.5 text-xs font-bold bg-white border-2 border-[var(--border)] rounded-lg px-3 py-2 hover:border-[#25D366] transition-colors"
      >
        <span className="text-[#25D366]">●</span> WhatsApp
      </button>
    </div>
  )
}
