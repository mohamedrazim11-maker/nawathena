import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'

type ServerClient = SupabaseClient<any>

interface ServerSupabase {
  supabase: ServerClient
  setCookieHeaders: string[]
  responseHeaders: Record<string, string>
}

interface CookieOptions {
  domain?: string
  expires?: Date | number | string
  httpOnly?: boolean
  maxAge?: number
  sameSite?: boolean | 'lax' | 'strict' | 'none'
  path?: string
  priority?: 'low' | 'medium' | 'high'
  secure?: boolean
}

function serializeCookie(
  name: string,
  value: string,
  options: CookieOptions = {},
): string {
  let cookie = `${name}=${encodeURIComponent(value)}`

  if (typeof options.maxAge === 'number') {
    cookie += `; Max-Age=${Math.floor(options.maxAge)}`
  }
  if (options.domain) cookie += `; Domain=${options.domain}`
  if (options.path) cookie += `; Path=${options.path}`

  const expired =
    options.maxAge === 0 ||
    (options.expires &&
      new Date(options.expires).getTime() <= Date.now())

  if (expired) {
    cookie += '; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
  } else if (options.expires) {
    const expires =
      options.expires instanceof Date
        ? options.expires
        : new Date(options.expires)
    cookie += `; Expires=${expires.toUTCString()}`
  }

  if (options.httpOnly) cookie += '; HttpOnly'
  if (options.secure) cookie += '; Secure'

  if (options.sameSite) {
    const sameSite =
      typeof options.sameSite === 'string'
        ? options.sameSite
        : options.sameSite === true
          ? 'Strict'
          : 'None'
    cookie += `; SameSite=${sameSite}`
  }

  if (options.priority) cookie += `; Priority=${options.priority}`

  return cookie
}

export function createSupabaseServerClient(
  request: NextRequest,
): ServerSupabase {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    throw new Error(
      'Missing Supabase environment variables. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.',
    )
  }

  const jar = new Map<string, { name: string; value: string }>()
  for (const cookie of request.cookies.getAll()) {
    jar.set(cookie.name, { name: cookie.name, value: cookie.value })
  }

  const setCookieHeaders: string[] = []
  const responseHeaders: Record<string, string> = {}

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => [...jar.values()],
      setAll: (cookies, headers) => {
        for (const cookie of cookies) {
          const expiresAt = cookie.options.expires
            ? new Date(cookie.options.expires).getTime()
            : null
          const isExpired =
            cookie.options.maxAge === 0 ||
            (expiresAt !== null && expiresAt <= Date.now())
          if (isExpired) jar.delete(cookie.name)
          else jar.set(cookie.name, { name: cookie.name, value: cookie.value })
          setCookieHeaders.push(
            serializeCookie(cookie.name, cookie.value, cookie.options),
          )
        }
        for (const [name, value] of Object.entries(headers)) {
          responseHeaders[name] = value
        }
      },
    },
  })

  return { supabase, setCookieHeaders, responseHeaders }
}