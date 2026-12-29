import type { NextRequest } from 'next/server'
import { ApiError } from './auth'

interface Bucket {
  timestamps: number[]
}

const buckets = new Map<string, Bucket>()
const MAX_BUCKETS = 10_000

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown'
}

export function enforceRateLimit(
  request: NextRequest,
  scope: string,
  limit: number,
  windowMs: number,
): void {
  const now = Date.now()
  const cutoff = now - windowMs
  const key = `${scope}:${getClientIp(request)}`

  if (buckets.size > MAX_BUCKETS) {
    for (const [entryKey, entry] of buckets) {
      const kept = entry.timestamps.filter((ts) => ts > cutoff)
      if (kept.length === 0) buckets.delete(entryKey)
      else entry.timestamps = kept
    }
  }

  const bucket = buckets.get(key) ?? { timestamps: [] }
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff)

  if (bucket.timestamps.length >= limit) {
    throw new ApiError(429, 'Too many requests. Please wait a moment and try again.')
  }

  bucket.timestamps.push(now)
  buckets.set(key, bucket)
}
