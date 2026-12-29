import type { SupabaseClient, User, Session } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import {
  mapProfile,
  PROFILE_COLUMNS,
  type UserRecord,
  type UserRole,
} from '@/lib/supabase/profile'

export { mapProfile, PROFILE_COLUMNS }
export type { UserRecord, UserRole } from '@/lib/supabase/profile'

export interface AuthResult {
  user: UserRecord | null
  session: Session | null
  needsEmailConfirmation: boolean
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export function publicUser(user: UserRecord): UserRecord {
  return { ...user }
}

function invalidCredentials() {
  return new ApiError(401, 'Invalid email or password.')
}

export function validatePassword(password: string) {
  if (password.length < 8) throw new ApiError(422, 'Password must be at least 8 characters long.')
  if (Buffer.byteLength(password, 'utf8') > 72) throw new ApiError(422, 'Password must not exceed 72 bytes.')
  if (!/[A-Z]/.test(password)) throw new ApiError(422, 'Password must include at least one uppercase letter.')
  if (!/[a-z]/.test(password)) throw new ApiError(422, 'Password must include at least one lowercase letter.')
  if (!/[0-9]/.test(password)) throw new ApiError(422, 'Password must include at least one digit.')
}

export function normalizePhone(value: unknown) {
  if (value === undefined || value === null) return null
  const phone = String(value).trim().replace(/[\s\-()]+/g, '')
  if (!phone) return null
  if (!/^\+?[0-9]{9,15}$/.test(phone)) {
    throw new ApiError(422, "Phone number must contain 9 to 15 digits and may start with '+'.")
  }
  return phone
}

function normalizeEmail(value: unknown) {
  const email = String(value ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(422, 'Please provide a valid email address.')
  }
  return email
}

async function ensureProfile(
  supabase: SupabaseClient,
  authUser: User,
  data: {
    full_name: string
    phone: string | null
    secondary_phone: string | null
    whatsapp_phone: string | null
    role: UserRole
  },
): Promise<UserRecord> {
  const { data: existing, error: selectError } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', authUser.id)
    .maybeSingle()

  if (selectError) throw new ApiError(500, 'Unable to load your profile.')
  if (existing) {
    if (String(existing.role) !== String(data.role)) {
      const { data: updated, error: updateError } = await supabase
        .from('profiles')
        .update({ role: data.role, updated_at: new Date().toISOString() })
        .eq('id', authUser.id)
        .select(PROFILE_COLUMNS)
        .single()
      if (updateError) throw new ApiError(500, 'Unable to update your profile role.')
      return mapProfile(updated)
    }
    return mapProfile(existing)
  }

  const { data: inserted, error: insertError } = await supabase
    .from('profiles')
    .insert({
      id: authUser.id,
      full_name: data.full_name,
      email: authUser.email ?? '',
      phone: data.phone,
      secondary_phone: data.secondary_phone,
      whatsapp_phone: data.whatsapp_phone,
      role: data.role,
      is_active: true,
      is_verified: false,
    })
    .select(PROFILE_COLUMNS)
    .single()

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: recheck, error: recheckError } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', authUser.id)
        .maybeSingle()
      if (recheckError) throw new ApiError(500, 'Unable to load your profile.')
      if (recheck) return mapProfile(recheck)
    }
    throw new ApiError(500, 'Unable to create your profile. Please try again.')
  }

  return mapProfile(inserted)
}

export async function registerWithSupabase(
  supabase: SupabaseClient,
  payload: Record<string, unknown>,
  emailRedirectTo?: string,
): Promise<AuthResult> {
  const email = normalizeEmail(payload.email)
  const fullName = String(payload.full_name ?? '').trim().replace(/\s+/g, ' ')
  const password = String(payload.password ?? '')
  const requestedRole = payload.role ?? 'customer'

  if (requestedRole === 'admin') {
    throw new ApiError(403, 'Admin accounts cannot be created via public registration.')
  }
  const role: UserRole =
    requestedRole === 'owner' || requestedRole === 'customer'
      ? requestedRole
      : 'customer'

  if (
    !fullName ||
    fullName.length < 2 ||
    fullName.length > 120 ||
    password.length > 128
  ) {
    throw new ApiError(422, 'Please provide valid registration details.')
  }
  validatePassword(password)

  const phone = normalizePhone(payload.phone)
  const secondaryPhone = normalizePhone(payload.secondary_phone)
  const whatsappPhone = normalizePhone(payload.whatsapp_phone)
  if (role === 'owner' && !phone) {
    throw new ApiError(422, 'Property owners must provide a mobile number.')
  }
  if (whatsappPhone && !phone) {
    throw new ApiError(422, 'A WhatsApp number can only be provided with a mobile number.')
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        phone: phone ?? '',
        secondary_phone: secondaryPhone ?? '',
        whatsapp_phone: whatsappPhone ?? '',
        role,
      },
      ...(emailRedirectTo ? { emailRedirectTo } : {}),
    },
  })

  if (error) {
    const message = error.message.toLowerCase()
    if (
      message.includes('already registered') ||
      message.includes('already exists') ||
      message.includes('user already')
    ) {
      throw new ApiError(409, 'An account with this email address already exists.')
    }
    throw new ApiError(422, error.message || 'Unable to create your account.')
  }

  if (!data.user) {
    return {
      user: null,
      session: null,
      needsEmailConfirmation: true,
    }
  }

  if (data.session) {
    const user = await ensureProfile(supabase, data.user, {
      full_name: fullName,
      phone,
      secondary_phone: secondaryPhone,
      whatsapp_phone: whatsappPhone,
      role,
    })
    return { user, session: data.session, needsEmailConfirmation: false }
  }

  return {
    user: null,
    session: null,
    needsEmailConfirmation: true,
    message: 'Please check your email and follow the confirmation link before signing in.',
  }
}

export async function loginWithSupabase(
  supabase: SupabaseClient,
  emailValue: unknown,
  passwordValue: unknown,
  allowAdmin = false,
): Promise<AuthResult> {
  const email = normalizeEmail(emailValue)
  const password = String(passwordValue ?? '')

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    const message = error.message || 'Invalid email or password.'
    if (/email (not )?confirm/i.test(message)) {
      throw new ApiError(400, 'Email not confirmed. Please check your email and follow the confirmation link before signing in.')
    }
    throw new ApiError(401, message)
  }
  if (!data.session || !data.user) throw invalidCredentials()

  const profile = await getProfile(supabase, data.user.id)
  if (!profile.is_active) {
    throw new ApiError(403, 'This user account has been deactivated.')
  }
  if (profile.role === 'admin' && !allowAdmin) throw invalidCredentials()

  return { user: profile, session: data.session, needsEmailConfirmation: false }
}

export async function logoutWithSupabase(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw new ApiError(400, 'Unable to sign out.')
}

export async function getProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserRecord> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle()

  if (error) throw new ApiError(500, 'Unable to load your profile.')
  if (!data) throw new ApiError(401, 'Could not validate authentication credentials.')
  return mapProfile(data)
}

export async function currentUser(
  supabase: SupabaseClient,
  _request: NextRequest,
  optional?: false,
): Promise<UserRecord>
export async function currentUser(
  supabase: SupabaseClient,
  _request: NextRequest,
  optional: true,
): Promise<UserRecord | null>
export async function currentUser(
  supabase: SupabaseClient,
  _request: NextRequest,
  optional = false,
): Promise<UserRecord | null> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    if (optional) return null
    throw new ApiError(401, 'Could not validate authentication credentials.')
  }

  const profile = await getProfile(supabase, user.id)
  if (!profile.is_active) {
    throw new ApiError(403, 'This user account has been deactivated.')
  }
  return profile
}

export async function requireRole(
  supabase: SupabaseClient,
  _request: NextRequest,
  ...roles: UserRole[]
): Promise<UserRecord> {
  const user = await currentUser(supabase, _request as NextRequest)
  if (!roles.includes(user.role)) {
    throw new ApiError(
      403,
      `Insufficient permissions. Required role: ${roles.join(', ')}.`,
    )
  }
  return user
}