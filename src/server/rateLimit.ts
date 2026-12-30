import type { NextRequest } from 'next/server'
import { tryGetAdminClient } from './admin'
import { ApiError } from './auth'

const TOO_MANY = 'Too many requests. Please wait a moment and try again.'
const MAX_BUCKETS = 10_000
const buckets = new Map<string, number[]>()

// Prefer headers set by the host. The first x-forwarded-for value can be typed by the caller,
// so as a fallback use the last one, which the nearest proxy added.
function getClientIp(request: NextRequest): string {
  const trusted =
    request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip')
  if (trusted) return trusted.split(',')[0].trim()
  return request.headers.get('x-forwarded-for')?.split(',').pop()?.trim() || 'unknown'
}

// Used only if the shared database counter is not available.
function memoryLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  if (buckets.size > MAX_BUCKETS) buckets.clear()
  const recent = (buckets.get(key) ?? []).filter((time) => time > now - windowMs)
  const allowed = recent.length < limit
  if (allowed) recent.push(now)
  buckets.set(key, recent)
  return allowed
}

export async function enforceRateLimit(
  request: NextRequest,
  scope: string,
  limit: number,
  windowMs: number,
): Promise<void> {
  const key = `${scope}:${getClientIp(request)}`
  const admin = tryGetAdminClient()
  if (admin) {
    const { data, error } = await admin.rpc('nw_rate_limit', {
      p_key: key,
      p_limit: limit,
      p_window_seconds: Math.ceil(windowMs / 1000),
    })
    if (!error) {
      if (data === false) throw new ApiError(429, TOO_MANY)
      return
    }
    console.error('Shared rate limit unavailable:', error.message)
  }
  if (!memoryLimit(key, limit, windowMs)) throw new ApiError(429, TOO_MANY)
}