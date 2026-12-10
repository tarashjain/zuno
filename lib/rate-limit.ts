export type RateLimitOptions = {
  limit: number
  windowMs: number
  now?: number
}

export type RateLimitResult = {
  ok: boolean
  remaining: number
  retryAfterSeconds: number
}

type Bucket = {
  count: number
  resetAt: number
}

type HeadersLike =
  | { get(name: string): string | null | undefined }
  | Record<string, string | string[] | undefined>
  | null
  | undefined

const MAX_BUCKETS = 5_000

declare const globalThis: {
  zunoRateLimitStore?: Map<string, Bucket>
} & typeof global

function getStore(): Map<string, Bucket> {
  if (!globalThis.zunoRateLimitStore) {
    globalThis.zunoRateLimitStore = new Map<string, Bucket>()
  }
  return globalThis.zunoRateLimitStore
}

function pruneStore(store: Map<string, Bucket>, now: number, maxSize = MAX_BUCKETS) {
  if (store.size < maxSize) return
  store.forEach((bucket, key) => {
    if (bucket.resetAt <= now) store.delete(key)
  })
  while (store.size >= maxSize) {
    const oldestKey = store.keys().next().value
    if (oldestKey === undefined) break
    store.delete(oldestKey)
  }
}

export function checkRateLimit(
  key: string,
  { limit, windowMs, now = Date.now() }: RateLimitOptions,
  maxBuckets = MAX_BUCKETS
): RateLimitResult {
  const store = getStore()
  const existing = store.get(key)

  if (existing && existing.resetAt > now) {
    if (existing.count >= limit) {
      return {
        ok: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      }
    }
    existing.count += 1
    return {
      ok: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: 0,
    }
  }

  if (existing) store.delete(key)
  pruneStore(store, now, maxBuckets)
  store.set(key, { count: 1, resetAt: now + windowMs })
  return {
    ok: true,
    remaining: Math.max(0, limit - 1),
    retryAfterSeconds: 0,
  }
}

export function resetRateLimit(key: string) {
  getStore().delete(key)
}

export function clearRateLimitStore() {
  getStore().clear()
}

function readHeader(headersLike: HeadersLike, name: string): string | null {
  if (!headersLike) return null
  if (typeof (headersLike as { get?: unknown }).get === 'function') {
    const value = (headersLike as { get(n: string): string | null | undefined }).get(name)
    return typeof value === 'string' ? value : null
  }
  const record = headersLike as Record<string, string | string[] | undefined>
  const direct = record[name] ?? record[name.toLowerCase()]
  if (Array.isArray(direct)) return typeof direct[0] === 'string' ? direct[0] : null
  return typeof direct === 'string' ? direct : null
}

export function getClientIp(headersLike: HeadersLike): string {
  const forwarded = readHeader(headersLike, 'x-forwarded-for')
  const candidate = forwarded ? forwarded.split(',')[0]?.trim() : readHeader(headersLike, 'x-real-ip')?.trim()
  if (!candidate) return 'unknown'
  return candidate.slice(0, 64)
}
