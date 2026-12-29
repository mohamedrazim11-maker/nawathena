import type { NextRequest } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { handleApi } from '@/server/api'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ segments: string[] }> }

async function withSupabase(
  request: NextRequest,
  context: RouteContext,
  handler: (
    request: NextRequest,
    context: RouteContext,
    supabase: ReturnType<typeof createSupabaseServerClient>['supabase'],
  ) => Promise<Response>,
) {
  const { supabase, setCookieHeaders, responseHeaders } =
    createSupabaseServerClient(request)
  const response = await handler(request, context, supabase)

  for (const [name, value] of Object.entries(responseHeaders)) {
    response.headers.set(name, value)
  }
  for (const cookie of setCookieHeaders) {
    response.headers.append('Set-Cookie', cookie)
  }

  return response
}

export async function GET(request: NextRequest, context: RouteContext) {
  return withSupabase(request, context, handleApi)
}

export async function POST(request: NextRequest, context: RouteContext) {
  return withSupabase(request, context, handleApi)
}

export async function PUT(request: NextRequest, context: RouteContext) {
  return withSupabase(request, context, handleApi)
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return withSupabase(request, context, handleApi)
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  return withSupabase(request, context, handleApi)
}