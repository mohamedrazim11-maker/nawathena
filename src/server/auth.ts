import type { SupabaseClient, User, Session } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import {
  mapProfile,
  PROFILE_COLUMNS,
  type UserRecord,
  type UserRole,
} from '@/lib/supabase/profile'
import { tryGetAdminClient } from './admin'

export { mapProfile, PROFILE_COLUMNS }
export type { UserRecord, UserRole } from '@/lib/supabase/profile'

export const ACTIVE_ROLE_COOKIE = 'nawathena_active_role'

export const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Customer',
  owner: 'Property Owner',
  admin: 'Admin',
}

export interface AuthResult {
  user: UserRecord | null
  session: Session | null
  needsEmailConfirmation: boolean
  requiresRoleSelection: boolean
  availableRoles: UserRole[]
  message?: string
}

export interface RegistrationConflicts {
  email_exists_in_role: boolean
  phone_exists_in_role: boolean
  email_has_other_role: boolean
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra?: Record<string, unknown>,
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

function isUserRole(value: unknown): value is UserRole {
  return value === 'customer' || value === 'owner' || value === 'admin'
}

export function getRequestedActiveRole(request: NextRequest): UserRole | null {
  const raw = request.cookies.get(ACTIVE_ROLE_COOKIE)?.value
  return isUserRole(raw) ? raw : null
}

export function buildActiveRoleCookie(
  role: UserRole | null,
  request: NextRequest,
): string {
  const host = request.nextUrl.hostname
  const isLocalHost = host === 'localhost' || host === '127.0.0.1'
  const isSecure =
    request.nextUrl.protocol === 'https:' ||
    (process.env.NODE_ENV === 'production' && !isLocalHost)
  const secureAttr = isSecure ? '; Secure' : ''

  if (!role) {
    return `${ACTIVE_ROLE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureAttr}`
  }

  return `${ACTIVE_ROLE_COOKIE}=${role}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secureAttr}`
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

export function normalizeEmail(value: unknown) {
  const email = String(value ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(422, 'Please provide a valid email address.')
  }
  return email
}

export function mapUniqueConstraintError(
  error: { code?: string; message?: string; details?: string } | null | undefined,
  role: UserRole,
): ApiError | null {
  if (!error || error.code !== '23505') return null
  console.error('duplicate key error:', error.message, error.details)
  const text = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase()
  const label = ROLE_LABELS[role]
  if (text.includes('phone')) {
    return new ApiError(
      409,
      `This mobile number is already registered as a ${label}.`,
    )
  }
  if (text.includes('email') || text.includes('auth_user_role')) {
    return new ApiError(
      409,
      `This email address is already registered as a ${label}.`,
    )
  }
  return new ApiError(
    409,
    `An account with these details already exists for the ${label} role.`,
  )
}

const LEGACY_PROFILE_COLUMNS =
  'id,full_name,email,phone,secondary_phone,whatsapp_phone,role,is_active,is_verified,created_at,updated_at'

function isMissingDbRoutineOrColumn(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false
  const code = String(error.code ?? '').toUpperCase()
  const message = String(error.message ?? '').toLowerCase()
  return (
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === '42883' ||
    code === '42703' ||
    message.includes('could not find the function') ||
    message.includes('does not exist')
  )
}

function formatProfileInsertError(
  error: { code?: string; message?: string; details?: string } | null | undefined,
  role: UserRole,
): ApiError {
  const mapped = mapUniqueConstraintError(error, role)
  if (mapped) return mapped
  const code = String(error?.code ?? '').toUpperCase()
  if (error) {
    console.error('Profile insert error:', { code, message: error.message, details: error.details })
  }
  if (code === '42501') {
    return new ApiError(
      403,
      'Your session is not permitted to create this profile yet. Please confirm your email or apply the latest database migrations.',
    )
  }
  if (code === '23503') {
    return new ApiError(
      409,
      'Multi-role profile migration has not been applied to the database yet.',
    )
  }
  return new ApiError(500, 'Unable to create your profile. Please try again.')
}

async function insertProfileWithFallback(
  supabase: SupabaseClient,
  authUserId: string,
  insertPayload: Record<string, unknown>,
): Promise<{
  data: Record<string, unknown> | null
  error: { code?: string; message?: string; details?: string } | null
}> {
  const writer = tryGetAdminClient() ?? supabase
  const primaryInsert = await writer
    .from('profiles')
    .insert(insertPayload)
    .select(PROFILE_COLUMNS)
    .single()

  if (!primaryInsert.error) {
    return {
      data: (primaryInsert.data as unknown as Record<string, unknown> | null) ?? null,
      error: null,
    }
  }

  // If the multi-role migration (auth_user_id column) is not yet applied, retry with legacy id FK.
  if (isMissingDbRoutineOrColumn(primaryInsert.error)) {
    const legacyPayload: Record<string, unknown> = { ...insertPayload, id: authUserId }
    delete legacyPayload.auth_user_id
    const legacyInsert = await writer
      .from('profiles')
      .insert(legacyPayload)
      .select(LEGACY_PROFILE_COLUMNS)
      .single()
    return {
      data: (legacyInsert.data as unknown as Record<string, unknown> | null) ?? null,
      error: legacyInsert.error,
    }
  }

  // If RLS blocked an insert right after signUp with user client, retry once with admin client if configured.
  if (primaryInsert.error.code === '42501' && writer === supabase) {
    const adminClient = tryGetAdminClient()
    if (adminClient) {
      const adminInsert = await adminClient
        .from('profiles')
        .insert(insertPayload)
        .select(PROFILE_COLUMNS)
        .single()
      return {
        data: (adminInsert.data as unknown as Record<string, unknown> | null) ?? null,
        error: adminInsert.error,
      }
    }
  }

  return { data: null, error: primaryInsert.error }
}

export async function checkRegistrationConflicts(
  supabase: SupabaseClient,
  email: string,
  phone: string | null,
  role: UserRole,
): Promise<RegistrationConflicts> {
  const reader = tryGetAdminClient() ?? supabase
  const { data, error } = await reader.rpc('check_registration_conflicts', {
    p_email: email,
    p_phone: phone ?? '',
    p_role: role,
  })

  if (error) {
    console.error('check_registration_conflicts failed:', error)
    if (
      isMissingDbRoutineOrColumn(error) ||
      String(error.code ?? '') === '42501'
    ) {
      return {
        email_exists_in_role: false,
        phone_exists_in_role: false,
        email_has_other_role: false,
      }
    }
    throw new ApiError(500, 'Unable to verify registration availability.')
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | Partial<RegistrationConflicts>
    | null
    | undefined

  console.log('conflict check result:', row)
  return {
    email_exists_in_role: Boolean(row?.email_exists_in_role),
    phone_exists_in_role: Boolean(row?.phone_exists_in_role),
    email_has_other_role: Boolean(row?.email_has_other_role),
  }
}

export async function checkPhoneConflictInRole(
  supabase: SupabaseClient,
  phone: string | null,
  role: UserRole,
  excludeProfileId?: string,
): Promise<boolean> {
  if (!phone) return false
  const { data, error } = await supabase.rpc('check_phone_conflict_in_role', {
    p_phone: phone,
    p_role: role,
    p_exclude_profile_id: excludeProfileId ?? null,
  })
  if (error) {
    if (isMissingDbRoutineOrColumn(error)) {
      return false
    }
    throw new ApiError(500, 'Unable to verify mobile number availability.')
  }
  return Boolean(data)
}

export async function getProfilesForAuthUser(
  supabase: SupabaseClient,
  authUserId: string,
): Promise<UserRecord[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('auth_user_id', authUserId)
    .order('created_at', { ascending: true })

  if (error && isMissingDbRoutineOrColumn(error)) {
    const legacy = await supabase
      .from('profiles')
      .select(LEGACY_PROFILE_COLUMNS)
      .eq('id', authUserId)
    if (legacy.error) throw new ApiError(500, 'Unable to load your profile.')
    return ((legacy.data as unknown as Record<string, unknown>[]) ?? []).map(mapProfile)
  }

  if (error) throw new ApiError(500, 'Unable to load your profile.')
  return ((data as unknown as Record<string, unknown>[]) ?? []).map(mapProfile)
}

function attachAvailableRoles(
  profile: UserRecord,
  allProfiles: UserRecord[],
): UserRecord {
  const availableRoles = allProfiles
    .filter((entry) => entry.is_active && entry.role !== 'admin')
    .map((entry) => entry.role)
  return {
    ...profile,
    available_roles:
      profile.role === 'admin'
        ? ['admin']
        : availableRoles.length > 0
          ? availableRoles
          : [profile.role],
  }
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
  const existingProfiles = await getProfilesForAuthUser(supabase, authUser.id)
  const existing = existingProfiles.find((entry) => entry.role === data.role)
  if (existing) {
    return attachAvailableRoles(existing, existingProfiles)
  }

  const insertPayload: Record<string, unknown> = {
    auth_user_id: authUser.id,
    full_name: data.full_name,
    email: (authUser.email ?? '').trim().toLowerCase(),
    phone: data.phone,
    secondary_phone: data.secondary_phone,
    whatsapp_phone: data.whatsapp_phone,
    role: data.role,
    is_active: true,
    is_verified: false,
  }
  if (existingProfiles.length === 0) {
    insertPayload.id = authUser.id
  }

  const { data: inserted, error: insertError } = await insertProfileWithFallback(
    supabase,
    authUser.id,
    insertPayload,
  )

  if (insertError) {
    const mapped = mapUniqueConstraintError(insertError, data.role)
    if (mapped) {
      const recheckProfiles = await getProfilesForAuthUser(supabase, authUser.id)
      const recheck = recheckProfiles.find((entry) => entry.role === data.role)
      if (recheck) {
        return attachAvailableRoles(recheck, recheckProfiles)
      }
      throw mapped
    }
    throw formatProfileInsertError(insertError, data.role)
  }

  const profile = mapProfile(inserted as unknown as Record<string, unknown>)
  return attachAvailableRoles(profile, [...existingProfiles, profile])
}

export async function registerWithSupabase(
  supabase: SupabaseClient,
  payload: Record<string, unknown>,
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

  const conflicts = await checkRegistrationConflicts(supabase, email, phone, role)
  const roleLabel = ROLE_LABELS[role]

  if (conflicts.email_exists_in_role) {
    throw new ApiError(
      409,
      `This email address is already registered as a ${roleLabel}.`,
    )
  }
  if (conflicts.phone_exists_in_role) {
    throw new ApiError(
      409,
      `This mobile number is already registered as a ${roleLabel}.`,
    )
  }

  // Dual-role registration: same email exists under another role.
  // Require the existing account's password to prove ownership before adding the new role.
  if (conflicts.email_has_other_role) {
    const { data: signInData, error: signInError } =
      await supabase.auth.signInWithPassword({
        email,
        password,
      })

    if (/email (not )?confirm/i.test(signInError?.message ?? '')) {
      throw new ApiError(
        409,
        'Sign in first to verify your email, then add this role.',
      )
    }

    if (signInError || !signInData.session || !signInData.user) {
      throw new ApiError(
        409,
        `This email is already registered under another role. Enter your existing account password to add a ${roleLabel} account.`,
      )
    }

    const existingProfiles = await getProfilesForAuthUser(supabase, signInData.user.id)
    if (existingProfiles.some((entry) => !entry.is_active)) {
      await supabase.auth.signOut()
      throw new ApiError(403, 'This account has been deactivated. Please contact support.')
    }
    if (existingProfiles.some((entry) => entry.role === role)) {
      throw new ApiError(
        409,
        `This email address is already registered as a ${roleLabel}.`,
      )
    }

    const { data: inserted, error: insertError } = await insertProfileWithFallback(
      supabase,
      signInData.user.id,
      {
        auth_user_id: signInData.user.id,
        full_name: fullName,
        email,
        phone,
        secondary_phone: secondaryPhone,
        whatsapp_phone: whatsappPhone,
        role,
        is_active: true,
        is_verified: false,
      },
    )

    if (insertError) {
      throw formatProfileInsertError(insertError, role)
    }

    const created = mapProfile(inserted as unknown as Record<string, unknown>)
    const updatedProfiles = [...existingProfiles, created]
    const userWithRoles = attachAvailableRoles(created, updatedProfiles)

    return {
      user: userWithRoles,
      session: signInData.session,
      needsEmailConfirmation: false,
      requiresRoleSelection: false,
      availableRoles: userWithRoles.available_roles ?? [role],
    }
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
    },
  })

  if (error) {
    console.error('signUp failed:', error.status, error.code, error.message)
    const message = error.message.toLowerCase()
    if (
      message.includes('already registered') ||
      message.includes('already exists') ||
      message.includes('user already')
    ) {
      throw new ApiError(
        409,
        `This email is already registered under another role. Enter your existing account password to add a ${roleLabel} account.`,
      )
    }
    throw new ApiError(422, error.message || 'Unable to create your account.')
  }

  // Supabase hides existing accounts by returning a user with no identities and sending no code.
  if (data.user && !data.session && data.user.identities?.length === 0) {
    throw new ApiError(409, 'This email address is already registered. Please sign in.')
  }

  if (!data.user) {
    return {
      user: null,
      session: null,
      needsEmailConfirmation: true,
      requiresRoleSelection: false,
      availableRoles: [role],
    }
  }

  let activeUser = data.user
  let activeSession = data.session

  if (!activeSession) {
    // Email confirmation / OTP is currently disabled; auto-confirm and sign in immediately.
    const admin = tryGetAdminClient()
    if (admin) {
      await admin.auth.admin.updateUserById(activeUser.id, { email_confirm: true })
      const { data: signInData } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (signInData.session && signInData.user) {
        activeUser = signInData.user
        activeSession = signInData.session
      }
    }

    if (!activeSession) {
      /* OTP confirmation flow kept for later use:
      return {
        user: null,
        session: null,
        needsEmailConfirmation: true,
        requiresRoleSelection: false,
        availableRoles: [role],
        message: 'Enter the 6-digit code we sent to your email.',
      }
      */
      throw new ApiError(500, 'Unable to complete registration session. Please try signing in.')
    }
  }

  const user = await ensureProfile(supabase, activeUser, {
    full_name: fullName,
    phone,
    secondary_phone: secondaryPhone,
    whatsapp_phone: whatsappPhone,
    role,
  })

  return {
    user,
    session: activeSession,
    needsEmailConfirmation: false,
    requiresRoleSelection: false,
    availableRoles: user.available_roles ?? [role],
  }
}

export async function verifySignupOtp(
  supabase: SupabaseClient,
  emailValue: unknown,
  tokenValue: unknown,
): Promise<AuthResult> {
  const email = normalizeEmail(emailValue)
  const token = String(tokenValue ?? '').trim()
  if (!/^[0-9]{6}$/.test(token)) throw new ApiError(422, 'Enter the 6-digit code.')

  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'signup' })
  if (error || !data.user || !data.session) {
    throw new ApiError(400, 'That code is wrong or has expired. Request a new one.')
  }

  const meta = data.user.user_metadata ?? {}
  // Only the two public roles are accepted: the user can edit this metadata.
  const role: UserRole = meta.role === 'owner' ? 'owner' : 'customer'
  const details = {
    full_name: String(meta.full_name ?? '').trim() || email.split('@')[0],
    phone: normalizePhone(meta.phone),
    secondary_phone: normalizePhone(meta.secondary_phone),
    whatsapp_phone: normalizePhone(meta.whatsapp_phone),
    role,
  }

  // A database trigger creates a customer profile at sign-up. Update that row
  // instead of adding a second one.
  const profiles = await getProfilesForAuthUser(supabase, data.user.id)
  const only = profiles.length === 1 ? profiles[0] : null
  if (only && only.id === data.user.id && (only.role === 'customer' || only.role === role)) {
    const writer = tryGetAdminClient() ?? supabase
    const { error: updateError } = await writer.from('profiles').update(details).eq('id', only.id)
    if (updateError) throw formatProfileInsertError(updateError, role)
  }

  const user = await ensureProfile(supabase, data.user, details)
  return {
    user,
    session: data.session,
    needsEmailConfirmation: false,
    requiresRoleSelection: false,
    availableRoles: user.available_roles ?? [role],
  }
}

export async function resendSignupOtp(
  supabase: SupabaseClient,
  emailValue: unknown,
): Promise<void> {
  const email = normalizeEmail(emailValue)
  const { error } = await supabase.auth.resend({ type: 'signup', email })
  if (!error) return
  console.error('resend failed:', error.status, error.code, error.message)
  if (error.status === 429) {
    throw new ApiError(429, 'Please wait a minute before requesting another code.')
  }
  throw new ApiError(500, 'Unable to send a new code. Please try again.')
}

export async function loginWithSupabase(
  supabase: SupabaseClient,
  emailValue: unknown,
  passwordValue: unknown,
  allowAdmin = false,
  preferredRole?: UserRole | null,
): Promise<AuthResult> {
  const email = normalizeEmail(emailValue)
  const password = String(passwordValue ?? '')

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    if (/email (not )?confirm/i.test(error.message ?? '')) {
      throw new ApiError(
        400,
        'Email not confirmed. Enter the 6-digit code we emailed you.',
      )
    }
    throw invalidCredentials()
  }
  if (!data.session || !data.user) throw invalidCredentials()

  const profiles = await getProfilesForAuthUser(supabase, data.user.id)

  if (allowAdmin) {
    const adminProfile = profiles.find((entry) => entry.role === 'admin')
    if (!adminProfile) {
      await supabase.auth.signOut()
      throw new ApiError(401, 'Invalid administrator credentials.')
    }
    if (!adminProfile.is_active) {
      await supabase.auth.signOut()
      throw new ApiError(403, 'This administrator account has been deactivated.')
    }
    return {
      user: attachAvailableRoles(adminProfile, profiles),
      session: data.session,
      needsEmailConfirmation: false,
      requiresRoleSelection: false,
      availableRoles: ['admin'],
    }
  }

  const nonAdminProfiles = profiles.filter((entry) => entry.role !== 'admin')
  const activeNonAdminProfiles = nonAdminProfiles.filter((entry) => entry.is_active)

  if (activeNonAdminProfiles.length === 0) {
    await supabase.auth.signOut()
    if (nonAdminProfiles.length > 0) {
      throw new ApiError(403, 'This user account has been deactivated.')
    }
    throw invalidCredentials()
  }

  const availableRoles = activeNonAdminProfiles.map((entry) => entry.role)

  if (preferredRole && preferredRole !== 'admin') {
    const matched = activeNonAdminProfiles.find((entry) => entry.role === preferredRole)
    if (!matched) {
      await supabase.auth.signOut()
      throw new ApiError(
        403,
        `This email does not have an active ${ROLE_LABELS[preferredRole]} account.`,
      )
    }
    return {
      user: attachAvailableRoles(matched, profiles),
      session: data.session,
      needsEmailConfirmation: false,
      requiresRoleSelection: false,
      availableRoles,
    }
  }

  if (activeNonAdminProfiles.length === 1) {
    return {
      user: attachAvailableRoles(activeNonAdminProfiles[0], profiles),
      session: data.session,
      needsEmailConfirmation: false,
      requiresRoleSelection: false,
      availableRoles,
    }
  }

  return {
    user: null,
    session: data.session,
    needsEmailConfirmation: false,
    requiresRoleSelection: true,
    availableRoles,
    message: 'This email is registered with multiple roles. Please choose how you want to sign in.',
  }
}

export async function selectActiveRole(
  supabase: SupabaseClient,
  roleValue: unknown,
): Promise<{ user: UserRecord; availableRoles: UserRole[] }> {
  if (roleValue !== 'customer' && roleValue !== 'owner') {
    throw new ApiError(422, 'Please select a valid role (customer or owner).')
  }

  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser()

  if (error || !authUser) {
    throw new ApiError(401, 'Could not validate authentication credentials.')
  }

  const profiles = await getProfilesForAuthUser(supabase, authUser.id)
  const matched = profiles.find((entry) => entry.role === roleValue && entry.is_active)

  if (!matched) {
    throw new ApiError(
      403,
      `This email does not have an active ${ROLE_LABELS[roleValue]} account.`,
    )
  }

  const userWithRoles = attachAvailableRoles(matched, profiles)
  return {
    user: userWithRoles,
    availableRoles: userWithRoles.available_roles ?? [roleValue],
  }
}

export async function logoutWithSupabase(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw new ApiError(400, 'Unable to sign out.')
}

export async function getProfile(
  supabase: SupabaseClient,
  profileId: string,
): Promise<UserRecord> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', profileId)
    .maybeSingle()

  if (error) throw new ApiError(500, 'Unable to load your profile.')
  if (!data) throw new ApiError(401, 'Could not validate authentication credentials.')
  return mapProfile(data as unknown as Record<string, unknown>)
}

export async function currentUser(
  supabase: SupabaseClient,
  request: NextRequest,
  optional?: false,
): Promise<UserRecord>
export async function currentUser(
  supabase: SupabaseClient,
  request: NextRequest,
  optional: true,
): Promise<UserRecord | null>
export async function currentUser(
  supabase: SupabaseClient,
  request: NextRequest,
  optional = false,
): Promise<UserRecord | null> {
  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser()

  if (error || !authUser) {
    if (optional) return null
    throw new ApiError(401, 'Could not validate authentication credentials.')
  }

  const profiles = await getProfilesForAuthUser(supabase, authUser.id)
  if (profiles.length === 0) {
    if (optional) return null
    throw new ApiError(401, 'Could not validate authentication credentials.')
  }

  const activeProfiles = profiles.filter((entry) => entry.is_active)
  if (activeProfiles.length === 0) {
    if (optional) return null
    throw new ApiError(403, 'This user account has been deactivated.')
  }

  const requestedRole = getRequestedActiveRole(request)
  if (requestedRole) {
    const matched = activeProfiles.find((entry) => entry.role === requestedRole)
    if (matched) {
      return attachAvailableRoles(matched, profiles)
    }
  }

  const activeNonAdminProfiles = activeProfiles.filter((entry) => entry.role !== 'admin')
  if (activeProfiles.length === 1) {
    return attachAvailableRoles(activeProfiles[0], profiles)
  }
  if (activeNonAdminProfiles.length === 1 && !requestedRole) {
    return attachAvailableRoles(activeNonAdminProfiles[0], profiles)
  }

  if (optional) return null
  throw new ApiError(
    409,
    'Please select which role to continue with.',
    {
      requires_role_selection: true,
      available_roles: activeNonAdminProfiles.map((entry) => entry.role),
    },
  )
}

export async function requireRole(
  supabase: SupabaseClient,
  request: NextRequest,
  ...roles: UserRole[]
): Promise<UserRecord> {
  const user = await currentUser(supabase, request)
  if (!roles.includes(user.role)) {
    throw new ApiError(
      403,
      `Insufficient permissions. Required role: ${roles.join(', ')}.`,
    )
  }
  return user
}