import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './auth'

export function tryGetAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    return null
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

export function getAdminClient(): SupabaseClient {
  const client = tryGetAdminClient()
  if (!client) {
    throw new ApiError(503, 'Administrator provisioning is not configured on the server.')
  }
  return client
}
