export const MAX_DISPLAY_NAME_LENGTH = 40

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/

export type DisplayNameValidation =
  | { ok: true; value: string | null }
  | { ok: false; error: string }

export function normalizeDisplayName(raw: unknown): DisplayNameValidation {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null }
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Display name must be text.' }
  }
  if (CONTROL_CHARS.test(raw)) {
    return { ok: false, error: 'Display name contains invalid characters.' }
  }
  const cleaned = raw.trim().replace(/\s+/g, ' ')
  if (!cleaned) {
    return { ok: true, value: null }
  }
  if (cleaned.length > MAX_DISPLAY_NAME_LENGTH) {
    return { ok: false, error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.` }
  }
  return { ok: true, value: cleaned }
}

export function resolveUserDisplayName(displayName?: string | null, email?: string | null): string {
  const cleaned = typeof displayName === 'string' ? displayName.trim() : ''
  if (cleaned) return cleaned
  return typeof email === 'string' && email.trim() ? email.trim() : 'Player'
}

export function hasCustomDisplayName(name?: string | null, email?: string | null): boolean {
  const cleanName = typeof name === 'string' ? name.trim() : ''
  const cleanEmail = typeof email === 'string' ? email.trim() : ''
  return !!cleanName && cleanName.toLowerCase() !== cleanEmail.toLowerCase()
}

export function isMissingColumnError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'P2022'
}
