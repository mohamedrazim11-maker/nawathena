import type { PostgrestFilterBuilder, SupabaseClient } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import {
  ApiError,
  PROFILE_COLUMNS,
  ROLE_LABELS,
  buildActiveRoleCookie,
  checkPhoneConflictInRole,
  checkRegistrationConflicts,
  currentUser,
  loginWithSupabase,
  logoutWithSupabase,
  mapProfile,
  mapUniqueConstraintError,
  normalizePhone,
  publicUser,
  registerWithSupabase,
  resendSignupOtp,
  verifySignupOtp,
  requireRole,
  selectActiveRole,
  validatePassword,
  type AuthResult,
  type UserRecord,
  type UserRole,
} from './auth'
import {
  PROPERTY_SELECT,
  assertPropertyOwner,
  createProperty,
  enrichProperties,
  getProperty,
  haversineKm,
  listProperties,
  ownerProperties,
  updateProperty,
} from './properties'
import { getAdminClient } from './admin'
import { enforceRateLimit } from './rateLimit'
import { COMMON_FACILITIES } from '@/types/property'

const IMAGE_BUCKET = 'property-images'
const STANDARD_MONTHLY_PRICE_LKR = 10_000

// Removes photo files from Supabase Storage. Call only after checking ownership.
async function removeStoredImages(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  const { error } = await getAdminClient().storage.from(IMAGE_BUCKET).remove(paths)
  // A failed cleanup should not leave the database half updated.
  if (error) console.error('Storage cleanup failed:', error.message)
}

// Turns a saved number into international digits, e.g. 077 123 4567 -> 94771234567.
function internationalNumber(value: string): string {
  let digits = value.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 10 && digits.startsWith('0')) return `94${digits.slice(1)}`
  if (digits.length === 9 && digits.startsWith('7')) return `94${digits}`
  return digits
}

type ContactCounts = Record<string, { call: number; whatsapp: number }>

// Call and WhatsApp clicks for each of one owner's properties.
async function contactCounts(ownerId: string): Promise<ContactCounts> {
  const counts: ContactCounts = {}
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await getAdminClient()
      .from('contact_interactions')
      .select('property_id,contact_method')
      .eq('owner_id', ownerId)
      .order('id')
      .range(from, from + pageSize - 1)
    if (error) throw new ApiError(500, 'Unable to load contact statistics.')
    for (const row of data ?? []) {
      const entry = (counts[String(row.property_id)] ??= { call: 0, whatsapp: 0 })
      if (row.contact_method === 'call') entry.call += 1
      if (row.contact_method === 'whatsapp') entry.whatsapp += 1
    }
    if ((data ?? []).length < pageSize) return counts
  }
}

type Context = { params: Promise<{ segments: string[] }> }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type QueryBuilder = PostgrestFilterBuilder<any, any, any, any, any, any, any, any>

function idFrom(value: string | undefined, label: string): string {
  if (!value || !UUID_PATTERN.test(value)) {
    throw new ApiError(422, `Invalid ${label}.`)
  }
  return value
}

function isUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_PATTERN.test(value))
}

function json(data: unknown, status = 200, cookies: string[] = []): Response {
  const response = Response.json(data, { status })
  for (const cookie of cookies) {
    response.headers.append('Set-Cookie', cookie)
  }
  return response
}

async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  if (!request.body) return {}
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) return {}
  try {
    const body = await request.json()
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function assertionStatus(row: Record<string, unknown>): string {
  const endsAt = new Date(String(row.ends_at)).getTime()
  if (row.status === 'active' && endsAt <= Date.now()) return 'expired'
  if (row.status === 'expired' || row.status === 'cancelled') return row.status
  if (row.status === 'pending_payment') return 'pending_payment'
  return 'active'
}

function mapSubscription(row: Record<string, unknown>): Record<string, unknown> {
  const property = row.property as Record<string, unknown> | null | undefined
  const owner = row.owner as Record<string, unknown> | null | undefined
  return {
    ...row,
    property: property
      ? {
          id: String(property.id),
          title: String(property.title),
          town: String(property.town),
          district: String(property.district),
          monthly_rent: property.monthly_rent,
        }
      : null,
    owner: owner ? mapProfile(owner) : null,
    display_status: assertionStatus(row),
  }
}

function subscriptionRows(
  supabase: SupabaseClient,
  filters?: {
    ownerId?: string
    status?: string
    propertyId?: string
  },
) {
  return (async () => {
    await supabase
      .from('subscriptions')
      .update({ status: 'expired', updated_at: new Date().toISOString() })
      .eq('status', 'active')
      .lt('ends_at', new Date().toISOString())

    let query = supabase
      .from('subscriptions')
      .select(
        'id,owner_id,property_id,plan_type,status,amount_lkr,payment_provider,payment_reference,starts_at,ends_at,created_at,updated_at,property:properties(id,title,town,district,monthly_rent),owner:profiles(' +
          PROFILE_COLUMNS +
          ')',
      )

    if (filters?.ownerId) query = query.eq('owner_id', filters.ownerId)
    if (filters?.status) query = query.eq('status', filters.status)
    if (filters?.propertyId) query = query.eq('property_id', filters.propertyId)

    const { data, error } = await query.order('created_at', {
      ascending: false,
    }).order('id', { ascending: false })

    if (error) throw new ApiError(500, 'Unable to load subscriptions.')
    return ((data as unknown as Record<string, unknown>[]) ?? []).map((row) => mapSubscription(row))
  })()
}

function subscriptionSummaryFromRows(rows: Record<string, unknown>[]) {
  const latest = new Map<string, Record<string, unknown>>()
  for (const row of rows) {
    const propertyId = String(row.property_id)
    const existing = latest.get(propertyId)
    if (!existing || new Date(String(row.created_at)) > new Date(String(existing.created_at))) {
      latest.set(propertyId, row)
    }
  }

  const summary: Record<string, number> = {
    trial: 0,
    active: 0,
    expired: 0,
    pending_payment: 0,
    cancelled: 0,
    standard_monthly_price_lkr: STANDARD_MONTHLY_PRICE_LKR,
    free_trial_months: 90,
  }

  for (const row of latest.values()) {
    const displayStatus = String(row.display_status)
    if (displayStatus in summary) summary[displayStatus] += 1
  }

  return summary
}

function mapPropertySummary(row: Record<string, unknown> | null) {
  if (!row) return null
  return {
    id: String(row.id),
    title: String(row.title),
    town: String(row.town),
    district: String(row.district),
    monthly_rent: row.monthly_rent,
  }
}

function inquiryRows(
  supabase: SupabaseClient,
  build?: (query: QueryBuilder) => QueryBuilder,
) {
  return (async () => {
    let query = supabase
      .from('inquiries')
      .select('*, property:properties(id,title,town,district,monthly_rent)')
    if (build) query = build(query as never) as never
    const { data, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false })
    if (error) throw new ApiError(500, 'Unable to load inquiries.')
    return (data ?? []).map((row) => ({
      ...row,
      property: mapPropertySummary(row.property as Record<string, unknown> | null),
    }))
  })()
}

function reportRows(
  supabase: SupabaseClient,
  build?: (query: QueryBuilder) => QueryBuilder,
) {
  return (async () => {
    let query = supabase
      .from('property_reports')
      .select(
        '*, property:properties(id,title,town,district,monthly_rent), reporter:profiles(' +
          PROFILE_COLUMNS +
          ')',
      )
    if (build) query = build(query as never) as never
    const { data, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false })
    if (error) throw new ApiError(500, 'Unable to load reports.')
    return ((data as unknown as Record<string, unknown>[]) ?? []).map((row) => ({
      ...row,
      property: mapPropertySummary(row.property as Record<string, unknown> | null),
      reporter: row.reporter ? mapProfile(row.reporter as Record<string, unknown>) : null,
    }))
  })()
}

function favouriteRows(supabase: SupabaseClient, userId: string) {
  return (async () => {
    const { data, error } = await supabase
      .from('favourites')
      .select(
        'id,user_id,property_id,created_at,property:properties(' +
          PROPERTY_SELECT +
          ')',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })

    if (error) throw new ApiError(500, 'Unable to load favourites.')
    const rows = (data as unknown as Record<string, unknown>[]) ?? []
    const rawProperties = rows
      .map((row) => row.property as Record<string, unknown> | null)
      .filter((prop): prop is Record<string, unknown> => Boolean(prop))
    const enriched = await enrichProperties(supabase, rawProperties)
    const propertyById = new Map(enriched.map((prop) => [prop.id, prop]))

    return rows.map((row) => ({
      ...row,
      property: row.property_id
        ? propertyById.get(String(row.property_id)) ?? null
        : null,
    })) as unknown as Record<string, unknown>[]
  })()
}

function toAuthResponse(result: AuthResult) {
  if (result.needsEmailConfirmation) {
    return {
      user: result.user,
      needs_email_confirmation: true,
      requires_role_selection: false,
      available_roles: result.availableRoles,
      message:
        result.message ??
        'Enter the 6-digit code we sent to your email.',
    }
  }

  if (result.requiresRoleSelection || !result.user || !result.session) {
    return {
      user: null,
      needs_email_confirmation: false,
      requires_role_selection: true,
      available_roles: result.availableRoles,
      message:
        result.message ??
        'This email is registered with multiple roles. Please choose how you want to sign in.',
    }
  }

  return {
    token_type: 'bearer',
    expires_in: Math.max(
      0,
      (result.session.expires_at ?? 0) - Math.floor(Date.now() / 1000),
    ),
    user: result.user,
    needs_email_confirmation: false,
    requires_role_selection: false,
    available_roles: result.availableRoles,
  }
}

async function receivedInquiryRows(supabase: SupabaseClient, ownerId: string) {
  const { data: properties, error: propertyError } = await supabase
    .from('properties')
    .select('id')
    .eq('owner_id', ownerId)

  if (propertyError) throw new ApiError(500, 'Unable to load properties.')
  const ids = (properties ?? []).map((row) => String(row.id))
  if (ids.length === 0) return []

  const { data, error } = await supabase
    .from('inquiries')
    .select('*, property:properties(id,title,town,district,monthly_rent)')
    .in('property_id', ids)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })

  if (error) throw new ApiError(500, 'Unable to load inquiries.')
  return (data ?? []).map((row) => ({
    ...row,
    property: mapPropertySummary(row.property as Record<string, unknown> | null),
  }))
}

async function countRows(
  supabase: SupabaseClient,
  table: string,
  build?: (query: QueryBuilder) => QueryBuilder,
): Promise<number> {
  let query = supabase.from(table).select('id', { count: 'exact', head: true })
  if (build) query = build(query as never) as never
  const { count, error } = await query
  if (error) throw new ApiError(500, `Unable to count ${table}.`)
  return count ?? 0
}

const DEFAULT_LANDMARKS = [
  { name: 'University of Peradeniya', category: 'university', district: 'Central', town: 'Peradeniya', latitude: 7.275, longitude: 80.585 },
  { name: 'University of Colombo', category: 'university', district: 'Western', town: 'Colombo', latitude: 6.908, longitude: 79.864 },
  { name: 'University of Kelaniya', category: 'university', district: 'Western', town: 'Kelaniya', latitude: 6.951, longitude: 79.870 },
  { name: 'University of Moratuwa', category: 'university', district: 'Western', town: 'Moratuwa', latitude: 6.870, longitude: 79.900 },
  { name: 'University of Jaffna', category: 'university', district: 'Northern', town: 'Jaffna', latitude: 9.660, longitude: 80.018 },
  { name: 'University of Sri Jayewardenepura', category: 'university', district: 'Western', town: 'Gangawatakorale', latitude: 6.881, longitude: 79.886 },
  { name: 'Sri Jayawardenepura Kotte Hospital', category: 'hospital', district: 'Western', town: 'Kotte', latitude: 6.898, longitude: 79.904 },
  { name: 'National Hospital of Sri Lanka', category: 'hospital', district: 'Western', town: 'Colombo', latitude: 6.927, longitude: 79.856 },
  { name: 'Lady Ridgeway Hospital', category: 'hospital', district: 'Western', town: 'Colombo', latitude: 6.916, longitude: 79.852 },
  { name: 'Nawaloka Hospital', category: 'hospital', district: 'Western', town: 'Colombo', latitude: 6.887, longitude: 79.844 },
  { name: 'Asiri Hospital', category: 'hospital', district: 'Western', town: 'Colombo', latitude: 6.903, longitude: 79.870 },
  { name: 'Sri Jayewardenepura General Hospital', category: 'hospital', district: 'Western', town: 'Colombo', latitude: 6.906, longitude: 79.875 },
  { name: 'Colombo Fort Railway Station', category: 'railway_station', district: 'Western', town: 'Colombo', latitude: 6.950, longitude: 79.859 },
  { name: 'Maradana Railway Station', category: 'railway_station', district: 'Western', town: 'Colombo', latitude: 6.944, longitude: 79.864 },
  { name: 'Kandy Railway Station', category: 'railway_station', district: 'Central', town: 'Kandy', latitude: 7.289, longitude: 80.634 },
  { name: 'Jaffna Railway Station', category: 'railway_station', district: 'Northern', town: 'Jaffna', latitude: 9.670, longitude: 80.025 },
  { name: 'Colombo Main Bus Terminal', category: 'bus_terminal', district: 'Western', town: 'Colombo', latitude: 6.923, longitude: 79.870 },
  { name: 'Kandy Bus Stand', category: 'bus_terminal', district: 'Central', town: 'Kandy', latitude: 7.295, longitude: 80.633 },
  { name: 'Jaffna Bus Stand', category: 'bus_terminal', district: 'Northern', town: 'Jaffna', latitude: 9.665, longitude: 80.020 },
  { name: 'Nawaloka Trading Centre', category: 'workplace', district: 'Western', town: 'Colombo', latitude: 6.905, longitude: 79.846 },
  { name: 'Colombo Fort Business District', category: 'workplace', district: 'Western', town: 'Colombo', latitude: 6.950, longitude: 79.860 },
  { name: 'Sri Lanka Institute of Information Technology', category: 'workplace', district: 'Western', town: 'Malabe', latitude: 6.913, longitude: 79.957 },
  { name: 'IT Park Colombo 06', category: 'workplace', district: 'Western', town: 'Colombo', latitude: 6.914, longitude: 79.860 },
  { name: 'Independent Avenue Media Hub', category: 'workplace', district: 'Western', town: 'Colombo', latitude: 6.906, longitude: 79.870 },
  { name: 'Port City Colombo', category: 'other', district: 'Western', town: 'Colombo', latitude: 6.923, longitude: 79.845 },
  { name: 'Kerawalapitiya Industrial Zone', category: 'other', district: 'Western', town: 'Kerawalapitiya', latitude: 6.886, longitude: 79.936 },
  { name: 'Kotte Shopping City', category: 'other', district: 'Western', town: 'Kotte', latitude: 6.896, longitude: 79.918 },
  { name: 'Dehiwala Mount Lavinia', category: 'other', district: 'Western', town: 'Dehiwala', latitude: 6.827, longitude: 79.834 },
]

function sanitizeFilterTerm(value: string): string {
  return value.replace(/[,().%*_\\]/g, ' ').replace(/\s+/g, ' ').trim()
}

async function listLandmarks(
  supabase: SupabaseClient,
  request: NextRequest,
) {
  const params = request.nextUrl.searchParams
  const category = params.get('category')?.trim() || ''
  const district = params.get('district')?.trim() || ''
  const queryText = sanitizeFilterTerm(params.get('q') ?? '')
  const hasFilters = Boolean(category || district || queryText)

  const select = 'id,name,category,district,town,latitude,longitude,created_at,updated_at'
  let query = supabase.from('landmarks').select(select)
  if (category) query = query.eq('category', category)
  if (district) query = query.ilike('district', `%${sanitizeFilterTerm(district)}%`)
  if (queryText) {
    query = query.or(
      `name.ilike.%${queryText}%,town.ilike.%${queryText}%,district.ilike.%${queryText}%`,
    )
  }
  query = query.order('category').order('name')

  const { data, error } = await query
  if (error) throw new ApiError(500, 'Unable to load landmarks.')

  let items = data ?? []

  // Only seed default landmarks when an unfiltered request sees an empty table.
  if (items.length === 0 && !hasFilters) {
    const { error: seedError } = await supabase.from('landmarks').insert(
      DEFAULT_LANDMARKS.map((landmark) => ({
        name: landmark.name,
        category: landmark.category,
        district: landmark.district,
        town: landmark.town,
        latitude: landmark.latitude,
        longitude: landmark.longitude,
      })),
    )
    if (!seedError) {
      const { data: seeded } = await supabase
        .from('landmarks')
        .select(select)
        .order('category')
        .order('name')
      items = seeded ?? []
    }
  }

  return { items, total: items.length }
}

async function uploadPropertyImages(
  supabase: SupabaseClient,
  request: NextRequest,
  propertyId: string,
) {
  const { property: _property } = await assertPropertyOwner(supabase, request, propertyId)
  const form = await request.formData()
  const files = form.getAll('files').filter((value): value is File => value instanceof File)

  const maxImages = Number(process.env.MAX_IMAGES_PER_PROPERTY ?? 10)
  const maxBytes = Number(process.env.MAX_IMAGE_SIZE_MB ?? 5) * 1024 * 1024

  if (files.length === 0) throw new ApiError(422, 'No files were uploaded.')
  if (files.length > maxImages) {
    throw new ApiError(422, `You can upload up to ${maxImages} images per property.`)
  }

  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
  if (files.some((file) => !allowedTypes.includes(file.type))) {
    throw new ApiError(422, 'Only JPG, PNG, and WEBP images are allowed.')
  }
  if (files.some((file) => file.size === 0 || file.size > maxBytes)) {
    throw new ApiError(422, `Each image must be between 1 byte and ${maxBytes / 1024 / 1024} MB.`)
  }

  const { data: existingImages, error: existingError } = await supabase
    .from('property_images')
    .select('id,display_order')
    .eq('property_id', propertyId)
    .order('display_order')

  if (existingError) throw new ApiError(500, 'Unable to load property images.')
  if ((existingImages ?? []).length + files.length > maxImages) {
    throw new ApiError(422, `You can upload up to ${maxImages} images per property.`)
  }

  const storage = getAdminClient().storage.from(IMAGE_BUCKET)
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  }
  const startOrder = (existingImages ?? []).reduce(
    (next, image) => Math.max(next, Number(image.display_order) + 1),
    0,
  )
  const firstIsPrimary = (existingImages ?? []).length === 0
  const rows: Array<Record<string, unknown>> = []

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]
    const path = `${propertyId}/${Date.now()}-${index}.${extensions[file.type]}`
    const { error: uploadError } = await storage.upload(
      path,
      Buffer.from(await file.arrayBuffer()),
      { contentType: file.type },
    )
    if (uploadError) {
      console.error('Storage upload failed:', uploadError.message)
      await removeStoredImages(rows.map((row) => String(row.public_id)))
      throw new ApiError(500, 'Unable to upload the image to storage.')
    }
    rows.push({
      property_id: propertyId,
      image_url: storage.getPublicUrl(path).data.publicUrl,
      public_id: path,
      is_primary: firstIsPrimary && index === 0,
      display_order: startOrder + index,
    })
  }

  const { error: insertError } = await supabase
    .from('property_images')
    .insert(rows)

  if (insertError) {
    await removeStoredImages(rows.map((row) => String(row.public_id)))
    throw new ApiError(500, 'Unable to store property images.')
  }

  return {
    property_id: propertyId,
    images: await propertyImages(supabase, propertyId),
  }
}

async function propertyImages(supabase: SupabaseClient, propertyId: string) {
  const { data, error } = await supabase
    .from('property_images')
    .select('id,image_url,public_id,is_primary,display_order')
    .eq('property_id', propertyId)
    .order('display_order')

  if (error) throw new ApiError(500, 'Unable to load property images.')
  return (data ?? []).map((image) => ({
    id: String(image.id),
    image_url: image.image_url,
    public_id: image.public_id ?? null,
    is_primary: Boolean(image.is_primary),
    display_order: Number(image.display_order),
  }))
}

async function reorderImages(
  supabase: SupabaseClient,
  propertyId: string,
  imageIds: string[],
) {
  if (imageIds.length === 0) {
    return {
      property_id: propertyId,
      images: await propertyImages(supabase, propertyId),
    }
  }

  for (const [index, imageId] of imageIds.entries()) {
    const { error } = await supabase
      .from('property_images')
      .update({ display_order: index })
      .eq('id', imageId)
      .eq('property_id', propertyId)
    if (error) throw new ApiError(500, 'Unable to reorder property images.')
  }

  return {
    property_id: propertyId,
    images: await propertyImages(supabase, propertyId),
  }
}

async function adminCreateUser(supabase: SupabaseClient, payload: Record<string, unknown>) {
  const fullName = String(payload.full_name ?? '').trim().replace(/\s+/g, ' ')
  const email = String(payload.email ?? '').trim().toLowerCase()
  const password = String(payload.password ?? '')
  const role = (payload.role ?? 'customer') as 'customer' | 'owner' | 'admin'
  const phone = normalizePhone(payload.phone)
  const secondaryPhone = normalizePhone(payload.secondary_phone)
  const whatsappPhone = normalizePhone(payload.whatsapp_phone)

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(422, 'Please provide a valid email address.')
  }
  if (!fullName || fullName.length < 2 || fullName.length > 120) {
    throw new ApiError(422, 'Full name must be between 2 and 120 characters.')
  }
  if (!['customer', 'owner', 'admin'].includes(role)) {
    throw new ApiError(422, 'Invalid role.')
  }
  validatePassword(password)

  const conflicts = await checkRegistrationConflicts(supabase, email, phone, role)
  if (conflicts.email_exists_in_role) {
    throw new ApiError(409, `This email address is already registered as a ${ROLE_LABELS[role]}.`)
  }
  if (conflicts.phone_exists_in_role) {
    throw new ApiError(409, `This mobile number is already registered as a ${ROLE_LABELS[role]}.`)
  }

  const adminDb = getAdminClient()

  let authUserId: string | null = null
  if (conflicts.email_has_other_role) {
    const { data: usersPage } = await adminDb.auth.admin.listUsers({ page: 1, perPage: 1000 })
    const existingAuthUser = usersPage?.users.find(
      (candidate) => candidate.email?.toLowerCase() === email,
    )
    if (existingAuthUser) authUserId = existingAuthUser.id
  }

  if (!authUserId) {
    const { data: authData, error: authError } = await adminDb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone: phone ?? '',
        secondary_phone: secondaryPhone ?? '',
        whatsapp_phone: whatsappPhone ?? '',
        role,
      },
      app_metadata: { role },
    })

    if (authError) {
      const message = authError.message.toLowerCase()
      if (message.includes('already')) {
        throw new ApiError(409, `This email address is already registered as a ${ROLE_LABELS[role]}.`)
      }
      if (
        message.includes('invalid api key') ||
        message.includes('invalid service') ||
        message.includes('not configured')
      ) {
        throw new ApiError(503, 'Administrator provisioning is not configured on the server.')
      }
      throw new ApiError(422, authError.message || 'Unable to create the user.')
    }

    authUserId = authData.user.id

    // The database trigger gives every new login a customer profile. Remove it
    // for administrators, otherwise the admin profile below clashes with it.
    if (role === 'admin') {
      const { error: cleanupError } = await adminDb
        .from('profiles')
        .delete()
        .eq('id', authUserId)
        .eq('role', 'customer')
      if (cleanupError) throw new ApiError(500, 'Unable to create the user profile.')
    }
  }

  const { data: profile, error: profileError } = await adminDb
    .from('profiles')
    .upsert(
      {
        ...(conflicts.email_has_other_role ? {} : { id: authUserId }),
        auth_user_id: authUserId,
        full_name: fullName,
        email,
        phone,
        secondary_phone: secondaryPhone,
        whatsapp_phone: whatsappPhone,
        role,
        is_active: payload.is_active !== false,
        is_verified: payload.is_verified !== false,
      },
      { onConflict: 'auth_user_id,role' },
    )
    .select(PROFILE_COLUMNS)
    .single()

  if (profileError) {
    const mapped = mapUniqueConstraintError(profileError, role)
    if (mapped) throw mapped
    throw new ApiError(500, 'Unable to create the user profile.')
  }
  return mapProfile(profile)
}

async function adminUpdateUser(
  supabase: SupabaseClient,
  admin: UserRecord,
  userId: string,
  payload: Record<string, unknown>,
) {
  const { data: target, error: targetError } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle()

  if (targetError) throw new ApiError(500, 'Unable to load the user.')
  if (!target) throw new ApiError(404, 'User was not found.')

  const current = mapProfile(target)
  const updates: Record<string, unknown> = {}

  if ('full_name' in payload) {
    const fullName = String(payload.full_name ?? '').trim().replace(/\s+/g, ' ')
    if (fullName.length < 2 || fullName.length > 120) {
      throw new ApiError(422, 'Full name must be between 2 and 120 characters.')
    }
    updates.full_name = fullName
  }
  if ('email' in payload) {
    const email = String(payload.email ?? '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(422, 'Please provide a valid email address.')
    }
    if (email !== current.email) updates.email = email
  }
  if ('phone' in payload) updates.phone = normalizePhone(payload.phone)
  if ('secondary_phone' in payload) updates.secondary_phone = normalizePhone(payload.secondary_phone)
  if ('whatsapp_phone' in payload) updates.whatsapp_phone = normalizePhone(payload.whatsapp_phone)
  if ('role' in payload) {
    if (!['customer', 'owner', 'admin'].includes(String(payload.role))) {
      throw new ApiError(422, 'Invalid role.')
    }
    updates.role = payload.role
  }
  if ('is_active' in payload) updates.is_active = Boolean(payload.is_active)
  if ('is_verified' in payload) updates.is_verified = Boolean(payload.is_verified)

  if (!Object.keys(updates).length) return current

  const role = (updates.role as 'customer' | 'owner' | 'admin') ?? current.role
  const isActive = (updates.is_active as boolean) ?? current.is_active
  if (current.role === 'admin' && current.is_active && (role !== 'admin' || !isActive)) {
    if (userId === admin.id) {
      throw new ApiError(400, 'You cannot deactivate or demote your own administrator account.')
    }
    const { data: activeAdmins } = await supabase
      .from('profiles')
      .select('id')
      .eq('role', 'admin')
      .eq('is_active', true)
    if ((activeAdmins?.length ?? 0) <= 1) {
      throw new ApiError(400, 'At least one active administrator is required.')
    }
  }

  if ('phone' in updates && updates.phone) {
    const hasConflict = await checkPhoneConflictInRole(
      supabase,
      updates.phone as string,
      role,
      userId,
    )
    if (hasConflict) {
      throw new ApiError(409, `This mobile number is already registered as a ${ROLE_LABELS[role]}.`)
    }
  }

  if ('email' in updates) {
    const adminDb = getAdminClient()
    const { error: authError } = await adminDb.auth.admin.updateUserById(current.auth_user_id, {
      email: updates.email as string,
    })
    if (authError) {
      if (authError.message.toLowerCase().includes('already')) {
        throw new ApiError(409, 'An account with this email already exists.')
      }
      if (
        authError.message.toLowerCase().includes('invalid api key') ||
        authError.message.toLowerCase().includes('invalid service')
      ) {
        throw new ApiError(503, 'Administrator provisioning is not configured on the server.')
      }
      throw new ApiError(500, 'Unable to update the email address.')
    }

    const { data: updated, error: profileError } = await adminDb
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select(PROFILE_COLUMNS)
      .single()

    if (profileError) {
      const mapped = mapUniqueConstraintError(profileError, role)
      if (mapped) throw mapped
      throw new ApiError(500, 'Unable to update the user profile.')
    }
    return mapProfile(updated)
  }

  const { data: updated, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single()

  if (error) {
    const mapped = mapUniqueConstraintError(error, role)
    if (mapped) throw mapped
    throw new ApiError(500, 'Unable to update the user profile.')
  }
  return mapProfile(updated)
}

async function adminDeleteUser(
  supabase: SupabaseClient,
  admin: UserRecord,
  userId: string,
) {
  if (userId === admin.id) {
    throw new ApiError(400, 'You cannot delete your own administrator account.')
  }

  const adminDb = getAdminClient()
  const { data: existing, error: loadError } = await adminDb
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle()

  if (loadError) throw new ApiError(500, 'Unable to load the user profile.')
  if (!existing) throw new ApiError(404, 'User was not found.')

  const target = mapProfile(existing as unknown as Record<string, unknown>)

  if (target.role === 'admin' && target.is_active) {
    const { data: activeAdmins } = await adminDb
      .from('profiles')
      .select('id')
      .eq('role', 'admin')
      .eq('is_active', true)
    if ((activeAdmins?.length ?? 0) <= 1) {
      throw new ApiError(400, 'At least one active administrator is required.')
    }
  }

  const { error: deleteProfileError } = await adminDb
    .from('profiles')
    .delete()
    .eq('id', userId)

  if (deleteProfileError) {
    throw new ApiError(500, 'Unable to delete the user profile.')
  }

  const { count: remainingProfiles, error: countError } = await adminDb
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('auth_user_id', target.auth_user_id)

  if (!countError && (remainingProfiles ?? 0) === 0) {
    const { error: authDeleteError } = await adminDb.auth.admin.deleteUser(
      target.auth_user_id,
    )
    if (
      authDeleteError &&
      !authDeleteError.message.toLowerCase().includes('not found')
    ) {
      throw new ApiError(500, 'Profile deleted, but unable to remove authentication account.')
    }
  }

  return { deleted: true, id: userId }
}

async function handleApiRequest(
  request: NextRequest,
  context: Context,
  supabase: SupabaseClient,
): Promise<Response> {
  const { segments } = await context.params
  const [resource, sub, subId] = segments
  const body = await readBody(request)

  if (resource === 'health' && !sub && request.method === 'GET') {
    const { error } = await supabase.from('properties').select('id', { count: 'exact', head: true })
    if (error) return json({ status: 'error', detail: 'Database is unavailable.' }, 503)
    return json({ status: 'ok', database: 'supabase', generated_at: new Date().toISOString() })
  }

  if (resource === 'contact' && !sub && request.method === 'POST') {
    await enforceRateLimit(request, 'contact', 10, 60_000)
    const senderName = String(body.name ?? '').trim()
    const senderEmail = String(body.email ?? '').trim().toLowerCase()
    const subject = String(body.subject ?? '').trim()
    const message = String(body.message ?? '').trim()

    if (senderName.length < 2 || senderName.length > 120) {
      throw new ApiError(422, 'Please enter your name (2 to 120 characters).')
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
      throw new ApiError(422, 'Please enter a valid email address.')
    }
    if (subject.length < 2 || subject.length > 160) {
      throw new ApiError(422, 'Please enter a subject (2 to 160 characters).')
    }
    if (message.length < 5 || message.length > 5000) {
      throw new ApiError(422, 'Message must be between 5 and 5000 characters.')
    }

    const { error } = await getAdminClient().from('contact_messages').insert({
      sender_name: senderName,
      sender_email: senderEmail,
      subject,
      message,
    })
    if (error) throw new ApiError(500, 'Unable to send your message. Please try again later.')
    return json({ message: 'Thank you for reaching out. Our support team will respond shortly.' }, 201)
  }

  if (resource === 'auth' && request.method === 'POST') {
    await enforceRateLimit(request, 'auth', 20, 60_000)
    if (sub === 'register' && !subId) {
      const result = await registerWithSupabase(supabase, body)
      const cookies = result.user
        ? [buildActiveRoleCookie(result.user.role, request)]
        : []
      return json(toAuthResponse(result), 201, cookies)
    }
    if (sub === 'verify-otp' && !subId) {
      await enforceRateLimit(request, 'verify-otp', 10, 60_000)
      const result = await verifySignupOtp(supabase, body.email, body.token)
      const cookies = result.user
        ? [buildActiveRoleCookie(result.user.role, request)]
        : []
      return json(toAuthResponse(result), 200, cookies)
    }
    if (sub === 'resend-otp' && !subId) {
      await resendSignupOtp(supabase, body.email)
      return json({ message: 'A new code has been sent if this email is waiting for verification.' })
    }
    if (sub === 'login' && !subId) {
      const preferredRole =
        body.role === 'customer' || body.role === 'owner'
          ? (body.role as UserRole)
          : null
      const result = await loginWithSupabase(
        supabase,
        body.email,
        body.password,
        false,
        preferredRole,
      )
      const cookies = result.user
        ? [buildActiveRoleCookie(result.user.role, request)]
        : [buildActiveRoleCookie(null, request)]
      return json(toAuthResponse(result), 200, cookies)
    }
    if (sub === 'select-role' && !subId) {
      const result = await selectActiveRole(supabase, body.role)
      return json(
        {
          user: publicUser(result.user),
          available_roles: result.availableRoles,
          needs_email_confirmation: false,
          requires_role_selection: false,
        },
        200,
        [buildActiveRoleCookie(result.user.role, request)],
      )
    }
    if (sub === 'token' && !subId) {
      const form = await request.formData()
      const result = await loginWithSupabase(
        supabase,
        form.get('username') ?? body.email,
        form.get('password') ?? body.password,
        false,
      )
      const cookies = result.user
        ? [buildActiveRoleCookie(result.user.role, request)]
        : [buildActiveRoleCookie(null, request)]
      return json(toAuthResponse(result), 200, cookies)
    }
    if (sub === 'admin' && subId === 'login') {
      const result = await loginWithSupabase(
        supabase,
        body.email ?? body.username,
        body.password,
        true,
      )
      if (result.user?.role !== 'admin') {
        await logoutWithSupabase(supabase)
        throw new ApiError(401, 'Invalid administrator credentials.')
      }
      return json(toAuthResponse(result), 200, [buildActiveRoleCookie('admin', request)])
    }
    if (sub === 'logout' && !subId) {
      const user = await currentUser(supabase, request, true)
      await logoutWithSupabase(supabase)
      return json(
        { message: 'Logged out successfully.', email: user?.email ?? null },
        200,
        [buildActiveRoleCookie(null, request)],
      )
    }
  }

  if (resource === 'auth' && sub === 'me' && !subId && request.method === 'GET') {
    return json(publicUser(await currentUser(supabase, request)))
  }

  if (resource === 'users' && (!sub || sub === 'me') && request.method === 'GET') {
    return json(publicUser(await currentUser(supabase, request)))
  }

  if (resource === 'users' && (!sub || sub === 'me') && request.method === 'PATCH') {
    const user = await currentUser(supabase, request)
    const updates: Record<string, unknown> = {}
    if ('full_name' in body) {
      const fullName = String(body.full_name ?? '').trim().replace(/\s+/g, ' ')
      if (fullName.length < 2 || fullName.length > 120) {
        throw new ApiError(422, 'Full name must be between 2 and 120 characters.')
      }
      updates.full_name = fullName
    }
    for (const field of ['phone', 'secondary_phone', 'whatsapp_phone'] as const) {
      if (field in body) updates[field] = normalizePhone(body[field])
    }
    if (Object.keys(updates).length === 0) throw new ApiError(422, 'No valid fields provided.')

    if ('phone' in updates) {
      const nextPhone = updates.phone as string | null
      if (user.role === 'owner' && !nextPhone) {
        throw new ApiError(422, 'Property owners must provide a mobile number.')
      }
      if (nextPhone) {
        const conflict = await checkPhoneConflictInRole(supabase, nextPhone, user.role, user.id)
        if (conflict) {
          throw new ApiError(
            409,
            `This mobile number is already registered as a ${ROLE_LABELS[user.role]}.`,
          )
        }
      }
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select(PROFILE_COLUMNS)
      .single()

    if (error) {
      const mapped = mapUniqueConstraintError(error, user.role)
      if (mapped) throw mapped
      throw new ApiError(500, 'Unable to update your profile.')
    }
    const updated = mapProfile(data as unknown as Record<string, unknown>)
    return json(publicUser({ ...updated, available_roles: user.available_roles }))
  }

  if (resource === 'users' && sub === 'customer-portal' && request.method === 'GET') {
    const user = await requireRole(supabase, request, 'customer')
    return json({ user, message: 'Customer portal is available.' })
  }

  if (resource === 'users' && sub === 'owner-portal' && request.method === 'GET') {
    const user = await requireRole(supabase, request, 'owner')
    return json({ user, message: 'Owner portal is available.' })
  }

  if (resource === 'properties' && !sub && request.method === 'GET') {
    return json(await listProperties(supabase, request, undefined, 50))
  }

  if (resource === 'properties' && !sub && request.method === 'POST') {
    return json(await createProperty(supabase, request, body), 201)
  }

  if (
    ((resource === 'properties' && sub === 'search') ||
      (resource === 'search' && sub === 'properties')) &&
    request.method === 'GET'
  ) {
    return json(await listProperties(supabase, request, undefined, 24))
  }

  if (resource === 'search' && sub === 'filters' && request.method === 'GET') {
    const { data: districtRows, error: districtError } = await supabase
      .from('properties')
      .select('district')
      .eq('status', 'approved')
    if (districtError) throw new ApiError(500, 'Unable to load districts.')

    const { data: townRows, error: townError } = await supabase
      .from('properties')
      .select('town')
      .eq('status', 'approved')
    if (townError) throw new ApiError(500, 'Unable to load towns.')

    const { data: rentRows, error: rentError } = await supabase
      .from('properties')
      .select('monthly_rent')
      .eq('status', 'approved')
      .order('monthly_rent', { ascending: true })
    if (rentError) throw new ApiError(500, 'Unable to load rent data.')

    const districts = [...new Set((districtRows ?? []).map((row: Record<string, unknown>) => String(row.district)))]
    const towns = [...new Set((townRows ?? []).map((row: Record<string, unknown>) => String(row.town)))]

    let minRent: string | number | null = null
    let maxRent: string | number | null = null
    if (rentRows?.length > 0) {
      minRent = rentRows[0].monthly_rent
      maxRent = rentRows[rentRows.length - 1].monthly_rent
    }

    return json({
      towns,
      districts,
      facilities: COMMON_FACILITIES,
      min_rent: minRent,
      max_rent: maxRent,
    })
  }

  if (resource === 'properties' && sub === 'mine' && request.method === 'GET') {
    return json(await ownerProperties(supabase, request))
  }

  if (resource === 'properties' && sub === 'owner' && segments[2] === 'summary' && request.method === 'GET') {
    const owner = await requireRole(supabase, request, 'owner')
    const { data: properties, error } = await supabase
      .from('properties')
      .select('id,availability_status,status,is_available')
      .eq('owner_id', owner.id)

    if (error) throw new ApiError(500, 'Unable to load owner properties.')

    const all = properties ?? []
    const inquiries = await receivedInquiryRows(supabase, owner.id)
    const subscriptions = await subscriptionRows(supabase, { ownerId: owner.id })

    return json({
      total_properties: all.length,
      active_properties: all.filter(
        (property) => property.availability_status === 'available' && property.status === 'approved',
      ).length,
      pending_approval_properties: all.filter(
        (property) => property.status === 'pending',
      ).length,
      unavailable_properties: all.filter(
        (property) => property.availability_status !== 'available',
      ).length,
      total_inquiries: inquiries.length,
      unread_inquiries: inquiries.filter(
        (inquiry) => inquiry.status === 'new',
      ).length,
      subscription_summary: subscriptionSummaryFromRows(subscriptions),
      contact_counts: await contactCounts(owner.id),
    })
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'GET' && segments[2] === 'images') {
    return json(await propertyImages(supabase, sub))
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'POST' && segments[2] === 'images') {
    return json(await uploadPropertyImages(supabase, request, sub), 201)
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'PUT' && segments[2] === 'images' && (!segments[3] || segments[3] === 'reorder')) {
    const imageIds = Array.isArray(body.image_ids) ? body.image_ids.map(String) : []
    await assertPropertyOwner(supabase, request, sub)
    return json(await reorderImages(supabase, sub, imageIds))
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'PATCH' && segments[2] === 'images' && isUuid(segments[3]) && (!segments[4] || segments[4] === 'primary')) {
    const imageId = idFrom(segments[3], 'image ID')
    await assertPropertyOwner(supabase, request, sub)
    const { data: images } = await supabase
      .from('property_images')
      .select('id,property_id')
      .eq('property_id', sub)

    if (!images?.some((image) => String(image.id) === imageId)) {
      throw new ApiError(404, 'Property image was not found.')
    }

    const { error } = await supabase
      .from('property_images')
      .update({ is_primary: false })
      .eq('property_id', sub)

    if (error) throw new ApiError(500, 'Unable to update property images.')
    const { error: primaryError } = await supabase
      .from('property_images')
      .update({ is_primary: true })
      .eq('id', imageId)
      .eq('property_id', sub)

    if (primaryError) throw new ApiError(500, 'Unable to update property images.')
    return json({ property_id: sub, images: await propertyImages(supabase, sub) })
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'DELETE' && segments[2] === 'images' && isUuid(segments[3])) {
    const imageId = idFrom(segments[3], 'image ID')
    const { data: image } = await supabase
      .from('property_images')
      .select('id,public_id,is_primary')
      .eq('id', imageId)
      .eq('property_id', sub)
      .maybeSingle()

    if (!image) throw new ApiError(404, 'Property image was not found.')
    await assertPropertyOwner(supabase, request, sub)

    if (image.public_id) await removeStoredImages([String(image.public_id)])

    const { error } = await supabase
      .from('property_images')
      .delete()
      .eq('id', imageId)

    if (error) throw new ApiError(500, 'Unable to delete the property image.')

    const { data: images } = await supabase
      .from('property_images')
      .select('id,is_primary,display_order')
      .eq('property_id', sub)
      .order('display_order')

    if (images && images.length > 0 && !images.some((row) => row.is_primary)) {
      const { error: promoteError } = await supabase
        .from('property_images')
        .update({ is_primary: true })
        .eq('id', String(images[0].id))
      if (promoteError) throw new ApiError(500, 'Unable to update property images.')
    }

    return json({ property_id: sub, images: await propertyImages(supabase, sub) })
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'GET' && !segments[2]) {
    const property = await getProperty(supabase, sub)
    if (property.status !== 'approved') {
      const viewer = await currentUser(supabase, request, true)
      if (!viewer || (viewer.role !== 'admin' && viewer.id !== property.owner_id)) {
        throw new ApiError(404, `Property with ID ${sub} was not found.`)
      }
    }
    return json(property)
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'PATCH' && !segments[2]) {
    return json(await updateProperty(supabase, request, sub, body))
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'DELETE' && !segments[2]) {
    const { property } = await assertPropertyOwner(supabase, request, sub)
    const { data: images, error: imageError } = await supabase
      .from('property_images')
      .select('public_id')
      .eq('property_id', sub)

    if (imageError) throw new ApiError(500, 'Unable to load property images.')

    await removeStoredImages(
      (images ?? []).flatMap((image) => (image.public_id ? [String(image.public_id)] : [])),
    )

    const { error } = await supabase.from('properties').delete().eq('id', sub)
    if (error) throw new ApiError(500, 'Unable to delete the property.')
    void property
    return new Response(null, { status: 204 })
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'PATCH' && segments[2] === 'availability') {
    const owner = await requireRole(supabase, request, 'owner')
    const property = await getProperty(supabase, sub)
    if (property.owner_id !== owner.id) {
      throw new ApiError(403, 'You do not have permission to modify another owner\'s property.')
    }
    const available = body.is_available
    if (typeof available !== 'boolean') throw new ApiError(422, 'is_available must be a boolean.')
    const { data: updated, error } = await supabase
      .from('properties')
      .update({
        availability_status: available ? 'available' : 'not_available',
        is_available: available,
      })
      .eq('id', sub)
      .select(PROPERTY_SELECT)
      .single()
    if (error) throw new ApiError(500, 'Unable to update property availability.')
    const [enriched] = await enrichProperties(supabase, [
      updated as unknown as Record<string, unknown>,
    ])
    return json(enriched)
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'POST' && segments[2] === 'report') {
    await enforceRateLimit(request, 'report', 10, 60_000)
    const user = await currentUser(supabase, request)
    const property = await getProperty(supabase, sub)
    if (property.owner_id === user.id) {
      throw new ApiError(403, 'You cannot report your own property.')
    }
    const reason = String(body.reason ?? '').trim()
    if (!reason) throw new ApiError(422, 'A report reason is required.')
    const details = body.details === null || body.details === undefined
      ? null
      : String(body.details).trim() || null
    if (reason.length > 120 || (details && details.length > 2000)) {
      throw new ApiError(422, 'The report is too long.')
    }

    const { data: report, error } = await supabase
      .from('property_reports')
      .insert({
        property_id: sub,
        reporter_id: user.id,
        reason,
        details,
      })
      .select('id,property_id,reporter_id,reason,details,status,admin_notes,created_at,updated_at')
      .single()

    if (error) throw new ApiError(500, 'Unable to submit the report.')
    const [hydrated] = await reportRows(supabase, (query) => query.eq('id', String(report.id)))
    return json(hydrated ?? report, 201)
  }

  if (resource === 'properties' && sub && isUuid(sub) && request.method === 'POST' && segments[2] === 'contact') {
    await enforceRateLimit(request, 'contact-owner', 15, 60_000)
    const user = await currentUser(supabase, request, true)
    const property = await getProperty(supabase, sub)
    if (user && property.owner_id === user.id) {
      throw new ApiError(403, 'You cannot contact the owner of your own property.')
    }
    if (property.status !== 'approved') {
      throw new ApiError(404, 'This property is not available for contact.')
    }
    const method = body.method
    if (method !== 'call' && method !== 'whatsapp') {
      throw new ApiError(422, 'method must be either call or whatsapp.')
    }

    // Owner numbers are private, so read them on the server only.
    const admin = getAdminClient()
    const { data: owner, error: ownerError } = await admin
      .from('profiles')
      .select('phone,secondary_phone,whatsapp_phone')
      .eq('id', property.owner_id)
      .maybeSingle()
    if (ownerError) throw new ApiError(500, 'Unable to load the owner contact details.')

    const saved = method === 'call' ? owner?.phone || owner?.secondary_phone : owner?.whatsapp_phone
    const number = internationalNumber(String(saved ?? ''))
    if (!number) {
      throw new ApiError(422, 'This owner has not provided a number for this contact method.')
    }

    // Every click is counted against this owner and property.
    const { error: countError } = await admin.from('contact_interactions').insert({
      property_id: sub,
      owner_id: property.owner_id,
      contact_method: method,
      visitor_name: user?.full_name ?? null,
      visitor_email: user?.email ?? null,
      visitor_phone: user?.phone ?? null,
    })
    // A counting problem should not stop the customer reaching the owner.
    if (countError) console.error('Contact count failed:', countError.message)

    const text = `Hello, I saw your property "${property.title}" in ${property.town} on Nawathena. Is it still available?`
    const url = method === 'call'
      ? `tel:+${number}`
      : `https://wa.me/${number}?text=${encodeURIComponent(text)}`
    return json({ url })
  }

  if (resource === 'favourites' && !sub && request.method === 'GET') {
    const user = await currentUser(supabase, request)
    return json(await favouriteRows(supabase, user.id))
  }

  if (resource === 'favourites' && sub === 'ids' && request.method === 'GET') {
    const user = await currentUser(supabase, request)
    const rows = await favouriteRows(supabase, user.id)
    return json({ property_ids: rows.map((row) => row.property_id) })
  }

  if (resource === 'favourites' && sub && isUuid(sub) && request.method === 'POST') {
    const user = await currentUser(supabase, request)
    const property = await getProperty(supabase, sub)
    if (property.status !== 'approved') {
      throw new ApiError(404, 'This property is not available.')
    }
    if (!property.is_available) {
      throw new ApiError(409, 'This property is no longer available.')
    }

    const { data: existing } = await supabase
      .from('favourites')
      .select('id')
      .eq('user_id', user.id)
      .eq('property_id', sub)
      .maybeSingle()

    if (!existing) {
      const { error } = await supabase
        .from('favourites')
        .insert({ user_id: user.id, property_id: sub })
      if (error && error.code !== '23505') {
        throw new ApiError(500, 'Unable to save this favourite.')
      }
    }

    const rows = await favouriteRows(supabase, user.id)
    const favourite = rows.find((row) => row.property_id === sub) ?? null
    return json(favourite, 201)
  }

  if (resource === 'favourites' && sub && isUuid(sub) && request.method === 'DELETE') {
    const user = await currentUser(supabase, request)
    const { error } = await supabase
      .from('favourites')
      .delete()
      .eq('user_id', user.id)
      .eq('property_id', sub)

    if (error) throw new ApiError(500, 'Unable to remove this favourite.')
    return new Response(null, { status: 204 })
  }

  if (resource === 'inquiries' && !sub && request.method === 'POST') {
    await enforceRateLimit(request, 'inquiries', 15, 60_000)
    const user = await currentUser(supabase, request)
    const propertyId = idFrom(String(body.property_id ?? ''), 'property ID')
    const property = await getProperty(supabase, propertyId)
    if (property.owner_id === user.id) {
      throw new ApiError(403, 'You cannot send an inquiry to your own property.')
    }

    if (property.status !== 'approved') {
      throw new ApiError(404, 'This property is not available.')
    }

    const message = String(body.message ?? '').trim()
    if (message.length < 5 || message.length > 2000) {
      throw new ApiError(422, 'Message must be between 5 and 2000 characters.')
    }
    if (String(body.sender_name ?? '').length > 120 || String(body.sender_email ?? '').length > 254) {
      throw new ApiError(422, 'Name or email is too long.')
    }

    const senderPhone = normalizePhone(body.sender_phone ?? user.phone)
    if (!senderPhone) throw new ApiError(422, 'A phone number is required.')

    const senderEmail = body.sender_email
      ? String(body.sender_email).trim().toLowerCase()
      : user.email
    if (senderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
      throw new ApiError(422, 'Please provide a valid email address.')
    }

    const { data: inquiry, error } = await supabase
      .from('inquiries')
      .insert({
        property_id: propertyId,
        sender_id: user.id,
        sender_name: String(body.sender_name ?? user.full_name).trim(),
        sender_email: senderEmail,
        sender_phone: senderPhone,
        message,
        contact_method: null,
      })
      .select('id,property_id,sender_id,sender_name,sender_email,sender_phone,message,contact_method,status,created_at,updated_at')
      .single()

    if (error) throw new ApiError(500, 'Unable to send the inquiry.')
    const [hydrated] = await inquiryRows(supabase, (query) => query.eq('id', String(inquiry.id)))
    return json(hydrated ?? inquiry, 201)
  }

  if (resource === 'inquiries' && (!sub || sub === 'mine') && request.method === 'GET') {
    const user = await currentUser(supabase, request)
    return json(await inquiryRows(supabase, (query) => query.eq('sender_id', user.id)))
  }

  if (resource === 'inquiries' && sub === 'received' && request.method === 'GET') {
    const owner = await requireRole(supabase, request, 'owner')
    return json(await receivedInquiryRows(supabase, owner.id))
  }

  if (resource === 'inquiries' && sub && isUuid(sub) && request.method === 'PATCH' && segments[2] === 'status') {
    const owner = await requireRole(supabase, request, 'owner')
    const { data: inquiry } = await supabase
      .from('inquiries')
      .select('id,property_id')
      .eq('id', sub)
      .maybeSingle()

    if (!inquiry) throw new ApiError(404, 'Inquiry was not found.')

    const { data: property } = await supabase
      .from('properties')
      .select('owner_id')
      .eq('id', String(inquiry.property_id))
      .maybeSingle()

    if (!property || property.owner_id !== owner.id) {
      throw new ApiError(403, 'You do not have permission to update this inquiry.')
    }

    const status = String(body.status ?? '')
    if (!['new', 'read', 'replied', 'archived'].includes(status)) {
      throw new ApiError(422, 'Invalid inquiry status.')
    }

    const { error } = await supabase
      .from('inquiries')
      .update({ status })
      .eq('id', sub)

    if (error) throw new ApiError(500, 'Unable to update the inquiry.')
    const [hydrated] = await inquiryRows(supabase, (query) => query.eq('id', sub))
    return json(hydrated)
  }

  if (resource === 'subscriptions' && !sub && request.method === 'GET') {
    const owner = await requireRole(supabase, request, 'owner')
    const rows = await subscriptionRows(supabase, { ownerId: owner.id })
    return json({
      subscriptions: rows,
      summary: subscriptionSummaryFromRows(rows),
    })
  }

  if (resource === 'subscriptions' && sub === 'mine' && !subId && request.method === 'GET') {
    const owner = await requireRole(supabase, request, 'owner')
    const rows = await subscriptionRows(supabase, { ownerId: owner.id })
    return json(subscriptionSummaryFromRows(rows))
  }

  if (resource === 'subscriptions' && sub === 'history' && !subId && request.method === 'GET') {
    const owner = await requireRole(supabase, request, 'owner')
    const rows = await subscriptionRows(supabase, { ownerId: owner.id })
    return json(rows)
  }

  if (resource === 'subscriptions' && sub === 'renew' && !subId && request.method === 'POST') {
    const owner = await requireRole(supabase, request, 'owner')
    const propertyId = idFrom(String(body.property_id ?? ''), 'property ID')
    const { property } = await assertPropertyOwner(supabase, request, propertyId)

    const months = Number(body.months ?? 1)
    if (!Number.isInteger(months) || months < 1 || months > 12) {
      throw new ApiError(422, 'Months must be between 1 and 12.')
    }
    const provider = String(body.payment_provider ?? 'nawathena')
    if (body.payment_reference !== undefined && body.payment_reference !== null &&
        !/^[a-zA-Z0-9_-]{1,255}$/.test(String(body.payment_reference))) {
      throw new ApiError(422, 'Invalid payment reference.')
    }

    const existing = await subscriptionRows(supabase, {
      ownerId: owner.id,
      propertyId,
      status: 'active',
    })
    if (existing.some((row) => row.display_status === 'active')) throw new ApiError(409, 'This property already has an active subscription.')

    const startsAt = new Date()
    const endsAt = new Date(startsAt.getTime() + months * 30 * 24 * 60 * 60 * 1000)
    const monthlyPrice = STANDARD_MONTHLY_PRICE_LKR

    const { data: created, error } = await supabase
      .from('subscriptions')
      .insert({
        owner_id: owner.id,
        property_id: propertyId,
        plan_type: 'standard',
        status: 'pending_payment',
        amount_lkr: monthlyPrice * months,
        payment_provider: provider,
        payment_reference: body.payment_reference ?? null,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
      })
      .select('id,owner_id,property_id,plan_type,status,amount_lkr,payment_provider,payment_reference,starts_at,ends_at,created_at,updated_at')
      .single()

    if (error) throw new ApiError(500, 'Unable to create the subscription.')
    return json({
      subscription: mapSubscription(created as Record<string, unknown>),
      monthly_price_lkr: monthlyPrice,
      total_amount_lkr: monthlyPrice * months,
      currency: 'LKR',
      payment_gateway_ready: false,
      checkout_url: null,
      message: 'Pending payment is required to activate this listing.',
    })
  }

  if (resource === 'subscriptions' && sub && isUuid(sub) && request.method === 'POST' && segments[2] === 'cancel') {
    const owner = await requireRole(supabase, request, 'owner')
    const { data: subscription } = await supabase
      .from('subscriptions')
      .select('id,owner_id,status,ends_at')
      .eq('id', sub)
      .maybeSingle()

    if (!subscription) throw new ApiError(404, 'Subscription was not found.')
    if (String(subscription.owner_id) !== owner.id) {
      throw new ApiError(403, 'You do not have permission to cancel this subscription.')
    }
    if (subscription.status !== 'active' && subscription.status !== 'pending_payment') {
      throw new ApiError(409, 'Only active or pending subscriptions can be cancelled.')
    }
    if (subscription.status === 'active' && new Date(String(subscription.ends_at)).getTime() <= Date.now()) {
      throw new ApiError(409, 'This subscription has already expired.')
    }

    const { data: updated, error } = await supabase
      .from('subscriptions')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', sub)
      .select('id,owner_id,property_id,plan_type,status,amount_lkr,payment_provider,payment_reference,starts_at,ends_at,created_at,updated_at')
      .single()

    if (error) throw new ApiError(500, 'Unable to cancel the subscription.')
    return json(mapSubscription(updated as unknown as Record<string, unknown>))
  }

  if (resource === 'admin' && sub === 'overview' && request.method === 'GET') {
    const admin = await requireRole(supabase, request, 'admin')
    return json({
      message: `Admin console ready for ${admin.full_name}.`,
      role: admin.role,
      generated_at: new Date().toISOString(),
    })
  }

  if (resource === 'admin' && sub === 'users' && request.method === 'GET') {
    await requireRole(supabase, request, 'admin')
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
    if (error) throw new ApiError(500, 'Unable to load users.')
    return json((data ?? []).map((row) => mapProfile(row as Record<string, unknown>)))
  }

  if (resource === 'admin' && sub === 'users' && request.method === 'POST') {
    await requireRole(supabase, request, 'admin')
    return json(await adminCreateUser(supabase, body), 201)
  }

  if (resource === 'admin' && sub === 'users' && subId && isUuid(subId) && request.method === 'PATCH') {
    const admin = await requireRole(supabase, request, 'admin')
    return json(await adminUpdateUser(supabase, admin, subId, body))
  }

  if (resource === 'admin' && sub === 'users' && subId && isUuid(subId) && request.method === 'DELETE') {
    const admin = await requireRole(supabase, request, 'admin')
    return json(await adminDeleteUser(supabase, admin, subId))
  }

  if (resource === 'admin' && sub === 'stats' && request.method === 'GET') {
    await requireRole(supabase, request, 'admin')
    const now = new Date().toISOString()

    const totalUsers = await countRows(supabase, 'profiles')
    const totalCustomers = await countRows(supabase, 'profiles', (q) => q.eq('role', 'customer'))
    const totalOwners = await countRows(supabase, 'profiles', (q) => q.eq('role', 'owner'))
    const totalAdmins = await countRows(supabase, 'profiles', (q) => q.eq('role', 'admin'))
    const totalProperties = await countRows(supabase, 'properties')
    const pendingProperties = await countRows(supabase, 'properties', (q) => q.eq('status', 'pending'))
    const approvedProperties = await countRows(supabase, 'properties', (q) => q.eq('status', 'approved'))
    const rejectedProperties = await countRows(supabase, 'properties', (q) => q.eq('status', 'rejected'))
    const openReports = await countRows(supabase, 'property_reports', (q) => q.eq('status', 'open'))
    const totalInquiries = await countRows(supabase, 'inquiries')

    const trialSubscriptions = await countRows(supabase, 'subscriptions', (q) =>
      q.eq('plan_type', 'free_trial').eq('status', 'active').gte('ends_at', now),
    )
    const activeSubscriptions = await countRows(supabase, 'subscriptions', (q) =>
      q.eq('plan_type', 'standard').eq('status', 'active').gte('ends_at', now),
    )
    const expiredSubscriptions = await countRows(supabase, 'subscriptions', (q) =>
      q.in('status', ['expired', 'cancelled']),
    )
    const pendingPaymentSubscriptions = await countRows(supabase, 'subscriptions', (q) =>
      q.eq('status', 'pending_payment'),
    )

    const { data: revenueRows, error: revenueError } = await supabase
      .from('subscriptions')
      .select('amount_lkr')
      .eq('status', 'active')
      .gte('ends_at', now)
      .neq('plan_type', 'free_trial')

    if (revenueError) throw new ApiError(500, 'Unable to calculate subscription revenue.')

    const revenue = (revenueRows ?? []).reduce(
      (sum, row) => sum + Number(row.amount_lkr),
      0,
    )

    return json({
      total_users: totalUsers,
      total_customers: totalCustomers,
      total_owners: totalOwners,
      total_admins: totalAdmins,
      total_properties: totalProperties,
      pending_properties: pendingProperties,
      approved_properties: approvedProperties,
      rejected_properties: rejectedProperties,
      open_reports: openReports,
      total_inquiries: totalInquiries,
      trial_subscriptions: trialSubscriptions,
      active_subscriptions: activeSubscriptions,
      expired_subscriptions: expiredSubscriptions,
      pending_payment_subscriptions: pendingPaymentSubscriptions,
      total_subscription_revenue_lkr: revenue.toFixed(2),
    })
  }

  if (resource === 'admin' && sub === 'properties' && request.method === 'GET') {
    await requireRole(supabase, request, 'admin')
    const status = request.nextUrl.searchParams.get('status')
    let query = supabase
      .from('properties')
      .select(PROPERTY_SELECT)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })

    if (status) query = query.eq('status', status)
    const { data, error } = await query
    if (error) throw new ApiError(500, 'Unable to load properties.')
    return json(
      await enrichProperties(
        supabase,
        (data ?? []) as unknown as Record<string, unknown>[],
      ),
    )
  }

  if (resource === 'admin' && sub === 'properties' && subId && isUuid(subId) && request.method === 'PATCH' && segments[3] === 'moderate') {
    await requireRole(supabase, request, 'admin')
    const status = body.status as 'approved' | 'rejected' | 'archived'
    if (!['approved', 'rejected', 'archived'].includes(status)) {
      throw new ApiError(422, 'Invalid property status.')
    }
    const property = await getProperty(supabase, subId)
    if (property.status === status) return json(property)
    const { data: updated, error } = await supabase
      .from('properties')
      .update({ status })
      .eq('id', subId)
      .select(PROPERTY_SELECT)
      .single()
    if (error) throw new ApiError(500, 'Unable to update the property.')
    const [enriched] = await enrichProperties(supabase, [
      updated as unknown as Record<string, unknown>,
    ])
    return json(enriched)
  }

  if (resource === 'admin' && sub === 'properties' && subId && isUuid(subId) && request.method === 'PATCH' && segments[3] === 'availability') {
    await requireRole(supabase, request, 'admin')
    const available = body.is_available
    if (typeof available !== 'boolean') throw new ApiError(422, 'is_available must be a boolean.')
    const { data: updated, error } = await supabase
      .from('properties')
      .update({
        availability_status: available ? 'available' : 'not_available',
        is_available: available,
      })
      .eq('id', subId)
      .select(PROPERTY_SELECT)
      .single()
    if (error) throw new ApiError(500, 'Unable to update property availability.')
    const [enriched] = await enrichProperties(supabase, [
      updated as unknown as Record<string, unknown>,
    ])
    return json(enriched)
  }

  if (resource === 'admin' && sub === 'properties' && subId && isUuid(subId) && request.method === 'PATCH' && segments[3] === 'payment') {
    await requireRole(supabase, request, 'admin')
    const status = String(body.status)
    if (status !== 'approved' && status !== 'rejected') {
      throw new ApiError(422, 'Invalid property status.')
    }
    const changes: Record<string, string> = { status }
    // A rejected listing keeps its existing paid period.
    if (status === 'approved') {
      const from = String(body.paid_from ?? '')
      const until = String(body.paid_until ?? '')
      const isDate = (value: string) => {
        const time = Date.parse(`${value}T00:00:00Z`)
        return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
      }
      if (!isDate(from) || !isDate(until)) throw new ApiError(422, 'Please choose valid From and To dates.')
      if (until < from) throw new ApiError(422, 'The To date cannot be before the From date.')
      changes.paid_from = from
      changes.paid_until = until
    }
    const { data: updated, error } = await supabase
      .from('properties')
      .update(changes)
      .eq('id', subId)
      .select(PROPERTY_SELECT)
      .single()
    if (error) {
      console.error('Listing payment update failed:', error.message)
      throw new ApiError(500, 'Unable to save the listing approval.')
    }
    const [enriched] = await enrichProperties(supabase, [
      updated as unknown as Record<string, unknown>,
    ])
    return json(enriched)
  }

  if (resource === 'admin' && sub === 'reports' && request.method === 'GET') {
    await requireRole(supabase, request, 'admin')
    const status = request.nextUrl.searchParams.get('status')
    let query = supabase.from('property_reports')
      .select(
        '*, property:properties(id,title,town,district,monthly_rent), reporter:profiles(' +
          PROFILE_COLUMNS +
          ')',
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
    if (status) query = query.eq('status', status)
    const { data, error } = await query
    if (error) throw new ApiError(500, 'Unable to load reports.')
    return json(((data as unknown as Record<string, unknown>[]) ?? []).map((row) => ({
      ...row,
      property: mapPropertySummary(row.property as Record<string, unknown> | null),
      reporter: row.reporter ? mapProfile(row.reporter as Record<string, unknown>) : null,
    })))
  }

  if (resource === 'admin' && sub === 'reports' && subId && isUuid(subId) && request.method === 'PATCH' && (segments[3] === 'status' || segments.length === 3)) {
    await requireRole(supabase, request, 'admin')
    const status = body.status as 'open' | 'reviewed' | 'resolved' | 'dismissed'
    if (!['open', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
      throw new ApiError(422, 'Invalid report status.')
    }
    const propertyStatus = body.property_status as 'approved' | 'rejected' | 'archived' | undefined
    if (propertyStatus !== undefined && !['approved', 'rejected', 'archived'].includes(propertyStatus)) {
      throw new ApiError(422, 'Invalid property status.')
    }

    const { data: report } = await supabase
      .from('property_reports')
      .select('id,property_id')
      .eq('id', subId)
      .maybeSingle()
    if (!report) throw new ApiError(404, 'Report was not found.')

    const { error: reportError } = await supabase
      .from('property_reports')
      .update({
        status,
        admin_notes: body.admin_notes ?? null,
      })
      .eq('id', subId)
    if (reportError) throw new ApiError(500, 'Unable to update the report.')

    if (propertyStatus) {
      const { error: propertyError } = await supabase
        .from('properties')
        .update({ status: propertyStatus })
        .eq('id', String(report.property_id))
      if (propertyError) throw new ApiError(500, 'Unable to update the property.')
    }

    const [hydrated] = await reportRows(supabase, (query) => query.eq('id', subId))
    return json(hydrated)
  }

  if (resource === 'admin' && sub === 'subscriptions' && request.method === 'GET') {
    await requireRole(supabase, request, 'admin')
    const status = request.nextUrl.searchParams.get('status')
    const rows = await subscriptionRows(supabase, { status: status ?? undefined })
    return json(rows)
  }

  if (resource === 'admin' && sub === 'subscriptions' && subId && isUuid(subId) && request.method === 'PATCH' && segments[3] === 'status') {
    await requireRole(supabase, request, 'admin')
    const status = body.status as 'active' | 'expired' | 'cancelled' | 'pending_payment'
    if (!['active', 'expired', 'cancelled', 'pending_payment'].includes(status)) {
      throw new ApiError(422, 'Invalid subscription status.')
    }
    const { data: before } = await supabase
      .from('subscriptions')
      .select('status,starts_at,ends_at')
      .eq('id', subId)
      .maybeSingle()
    if (!before) throw new ApiError(404, 'Subscription was not found.')

    const changes: Record<string, unknown> = { status, updated_at: new Date().toISOString() }
    // Keep the saved reference unless a new one is sent.
    if (body.payment_reference) changes.payment_reference = String(body.payment_reference)
    // Paid time starts when the payment is approved, not when it was requested.
    if (before.status === 'pending_payment' && status === 'active') {
      const length = Date.parse(before.ends_at) - Date.parse(before.starts_at)
      changes.starts_at = new Date().toISOString()
      changes.ends_at = new Date(Date.now() + length).toISOString()
    }

    const { data: updated, error } = await supabase
      .from('subscriptions')
      .update(changes)
      .eq('id', subId)
      .select('id,owner_id,property_id,plan_type,status,amount_lkr,payment_provider,payment_reference,starts_at,ends_at,created_at,updated_at,property:properties(id,title,town,district,monthly_rent),owner:profiles(' +
        PROFILE_COLUMNS +
        ')')
      .single()
    if (error) throw new ApiError(500, 'Unable to update the subscription.')
    return json(mapSubscription(updated as unknown as Record<string, unknown>))
  }

  if (resource === 'notifications' && sub === 'mine' && request.method === 'GET') {
    const owner = await requireRole(supabase, request, 'owner')
    const { data, error } = await supabase
      .from('owner_notifications')
      .select('id,recipient_id,sender_id,title,message,is_read,read_by,created_at')
      .or(`recipient_id.eq.${owner.id},recipient_id.is.null`)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return json([])
      }
      throw new ApiError(500, 'Unable to load notifications.')
    }

    const mapped = (data ?? []).map((row) => {
      const rec = row as unknown as Record<string, unknown>
      const recipientId = (rec.recipient_id as string | null) ?? null
      const readBy = Array.isArray(rec.read_by) ? (rec.read_by as string[]) : []
      return {
        id: String(rec.id),
        recipient_id: recipientId,
        sender_id: (rec.sender_id as string | null) ?? null,
        title: String(rec.title),
        message: String(rec.message),
        is_broadcast: recipientId === null,
        is_read: recipientId === null ? readBy.includes(owner.id) : Boolean(rec.is_read),
        created_at: String(rec.created_at),
      }
    })
    return json(mapped)
  }

  if (resource === 'notifications' && sub && isUuid(sub) && request.method === 'PATCH' && segments[2] === 'read') {
    const owner = await requireRole(supabase, request, 'owner')
    const { data: existing, error: loadError } = await supabase
      .from('owner_notifications')
      .select('id,recipient_id,sender_id,title,message,is_read,read_by,created_at')
      .eq('id', sub)
      .maybeSingle()

    if (loadError) throw new ApiError(500, 'Unable to load notification.')
    if (!existing) throw new ApiError(404, 'Notification was not found.')

    const rec = existing as unknown as Record<string, unknown>
    const recipientId = (rec.recipient_id as string | null) ?? null
    if (recipientId !== null && recipientId !== owner.id) {
      throw new ApiError(403, 'You cannot update another owner notification.')
    }

    const nextChanges =
      recipientId === null
        ? {
            read_by: Array.from(
              new Set([
                ...(Array.isArray(rec.read_by) ? (rec.read_by as string[]) : []),
                owner.id,
              ]),
            ),
          }
        : { is_read: true }

    const { data: updated, error: updateError } = await supabase
      .from('owner_notifications')
      .update(nextChanges)
      .eq('id', sub)
      .select('id,recipient_id,sender_id,title,message,is_read,read_by,created_at')
      .single()

    if (updateError) throw new ApiError(500, 'Unable to mark notification as read.')
    const upd = updated as unknown as Record<string, unknown>
    const updRecipient = (upd.recipient_id as string | null) ?? null
    const updReadBy = Array.isArray(upd.read_by) ? (upd.read_by as string[]) : []
    return json({
      id: String(upd.id),
      recipient_id: updRecipient,
      sender_id: (upd.sender_id as string | null) ?? null,
      title: String(upd.title),
      message: String(upd.message),
      is_broadcast: updRecipient === null,
      is_read: updRecipient === null ? updReadBy.includes(owner.id) : Boolean(upd.is_read),
      created_at: String(upd.created_at),
    })
  }

  if (resource === 'admin' && sub === 'notifications' && request.method === 'GET') {
    await requireRole(supabase, request, 'admin')
    const { data, error } = await supabase
      .from('owner_notifications')
      .select('id,recipient_id,sender_id,title,message,is_read,read_by,created_at,recipient:profiles!owner_notifications_recipient_id_fkey(full_name)')
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return json([])
      }
      throw new ApiError(500, 'Unable to load notifications.')
    }

    const mapped = (data ?? []).map((row) => {
      const rec = row as unknown as Record<string, unknown>
      const recipientId = (rec.recipient_id as string | null) ?? null
      const recipient = (rec.recipient as { full_name?: string } | null) ?? null
      return {
        id: String(rec.id),
        recipient_id: recipientId,
        recipient_name: recipient?.full_name ?? null,
        sender_id: (rec.sender_id as string | null) ?? null,
        title: String(rec.title),
        message: String(rec.message),
        is_broadcast: recipientId === null,
        is_read: Boolean(rec.is_read),
        created_at: String(rec.created_at),
      }
    })
    return json(mapped)
  }

  if (resource === 'admin' && sub === 'notifications' && request.method === 'POST') {
    const admin = await requireRole(supabase, request, 'admin')
    const title = String(body.title ?? '').trim()
    const message = String(body.message ?? '').trim()
    const recipientIdsRaw = body.recipient_ids

    if (title.length < 2 || title.length > 120) {
      throw new ApiError(422, 'Title must be between 2 and 120 characters.')
    }
    if (message.length < 2 || message.length > 2000) {
      throw new ApiError(422, 'Message must be between 2 and 2000 characters.')
    }

    const rowsToInsert: Array<{
      recipient_id: string | null
      sender_id: string
      title: string
      message: string
    }> = []

    if (recipientIdsRaw === 'all') {
      rowsToInsert.push({
        recipient_id: null,
        sender_id: admin.id,
        title,
        message,
      })
    } else if (Array.isArray(recipientIdsRaw) && recipientIdsRaw.length > 0) {
      const cleanIds = Array.from(
        new Set(recipientIdsRaw.map((id) => String(id).trim()).filter((id) => isUuid(id))),
      )
      if (cleanIds.length === 0) {
        throw new ApiError(422, 'Select at least one valid property owner.')
      }
      for (const recipientId of cleanIds) {
        rowsToInsert.push({
          recipient_id: recipientId,
          sender_id: admin.id,
          title,
          message,
        })
      }
    } else {
      throw new ApiError(422, 'Specify "all" or select at least one property owner.')
    }

    const { data: inserted, error } = await supabase
      .from('owner_notifications')
      .insert(rowsToInsert)
      .select('id,recipient_id,sender_id,title,message,is_read,read_by,created_at')

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        throw new ApiError(503, 'Notifications table is not created yet in Supabase.')
      }
      throw new ApiError(500, 'Unable to send notification.')
    }

    const mapped = (inserted ?? []).map((row) => {
      const rec = row as unknown as Record<string, unknown>
      const recipientId = (rec.recipient_id as string | null) ?? null
      return {
        id: String(rec.id),
        recipient_id: recipientId,
        sender_id: (rec.sender_id as string | null) ?? null,
        title: String(rec.title),
        message: String(rec.message),
        is_broadcast: recipientId === null,
        is_read: Boolean(rec.is_read),
        created_at: String(rec.created_at),
      }
    })
    return json(mapped, 201)
  }

  if (resource === 'locations' && sub === 'landmarks' && request.method === 'GET') {
    return json(await listLandmarks(supabase, request))
  }

  if (resource === 'locations' && sub === 'landmarks' && request.method === 'POST') {
    await requireRole(supabase, request, 'admin')
    const name = String(body.name ?? '').trim()
    const category = String(body.category ?? '')
    const district = String(body.district ?? '').trim()
    const town = body.town === null || body.town === undefined ? null : String(body.town).trim()
    const latitude = Number(body.latitude)
    const longitude = Number(body.longitude)

    if (name.length < 2 || name.length > 160) {
      throw new ApiError(422, 'Landmark name must be between 2 and 160 characters.')
    }
    if (!['university', 'school', 'hospital', 'workplace', 'railway_station', 'bus_terminal', 'transport_hub', 'other'].includes(category)) {
      throw new ApiError(422, 'Invalid landmark category.')
    }
    if (!district || district.length < 2 || district.length > 100) {
      throw new ApiError(422, 'District is required.')
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new ApiError(422, 'Landmark coordinates are outside the valid range.')
    }

    const { data: created, error } = await supabase
      .from('landmarks')
      .insert({
        name,
        category,
        district,
        town,
        latitude,
        longitude,
      })
      .select('id,name,category,district,town,latitude,longitude,created_at,updated_at')
      .single()

    if (error) throw new ApiError(500, 'Unable to create the landmark.')
    return json(created, 201)
  }

  if (resource === 'locations' && sub === 'nearby-properties' && request.method === 'GET') {
    return json(await listProperties(supabase, request, undefined, 50))
  }

  if (resource === 'locations' && sub === 'route' && request.method === 'GET') {
    await enforceRateLimit(request, 'route', 30, 60_000)
    const originLatRaw = request.nextUrl.searchParams.get('origin_lat')
    const originLonRaw = request.nextUrl.searchParams.get('origin_lon')
    const destLatRaw = request.nextUrl.searchParams.get('dest_lat')
    const destLonRaw = request.nextUrl.searchParams.get('dest_lon')

    if (
      originLatRaw === null || originLatRaw.trim() === '' ||
      originLonRaw === null || originLonRaw.trim() === '' ||
      destLatRaw === null || destLatRaw.trim() === '' ||
      destLonRaw === null || destLonRaw.trim() === ''
    ) {
      throw new ApiError(400, 'All coordinates are required and must be numeric.')
    }

    const originLat = Number(originLatRaw)
    const originLon = Number(originLonRaw)
    const destLat = Number(destLatRaw)
    const destLon = Number(destLonRaw)
    const profile = request.nextUrl.searchParams.get('profile') ?? 'driving'

    if (!Number.isFinite(originLat) || !Number.isFinite(originLon) ||
        !Number.isFinite(destLat) || !Number.isFinite(destLon)) {
      throw new ApiError(400, 'All coordinates are required and must be numeric.')
    }
    if (Math.abs(originLat) > 90 || Math.abs(destLat) > 90 ||
        Math.abs(originLon) > 180 || Math.abs(destLon) > 180) {
      throw new ApiError(400, 'Coordinates are outside the valid range.')
    }
    if (!['driving', 'walking', 'cycling'].includes(profile)) {
      throw new ApiError(422, 'Invalid profile. Use driving, walking, or cycling.')
    }

    const straightLine = haversineKm(originLat, originLon, destLat, destLon)
    const message = 'Road route could not be fetched right now.'

    let route: {
      route_available: boolean
      route_distance_km: number | null
      route_duration_minutes: number | null
      route_coordinates: number[][]
      route_provider: string
      message: string | null
    } = {
      route_available: false,
      route_distance_km: null,
      route_duration_minutes: null,
      route_coordinates: [],
      route_provider: 'OSRM',
      message,
    }

    try {
      const response = await fetch(
        `https://router.project-osrm.org/route/v1/${profile}/${originLon},${originLat};${destLon},${destLat}?overview=full&geometries=geojson&steps=false`,
      )
      if (response.ok) {
        const payload = (await response.json()) as {
          code?: string
          routes?: Array<{
            distance: number
            duration: number
            geometry?: { coordinates?: Array<[number, number]> }
          }>
        }
        const routeData = payload.routes?.[0]
        if (payload.code === 'Ok' && routeData) {
          route = {
            route_available: true,
            route_distance_km: routeData.distance / 1000,
            route_duration_minutes: Math.round(routeData.duration / 60),
            route_coordinates: routeData.geometry?.coordinates ?? [],
            route_provider: 'OSRM',
            message: null,
          }
        } else {
          route.message = payload.code ?? 'No route found.'
        }
      } else {
        route.message = 'Routing service unavailable.'
      }
    } catch {
      route.message = 'Routing service unavailable.'
    }

    return json({
      origin_latitude: originLat,
      origin_longitude: originLon,
      destination_latitude: destLat,
      destination_longitude: destLon,
      straight_line_distance_km: straightLine,
      straight_line_method: 'WGS84 haversine (client-side)',
      straight_line_coordinates: [
        [originLat, originLon],
        [destLat, destLon],
      ],
      ...route,
      profile,
    })
  }

  return json({ detail: 'API route not found.' }, 404)
}

export async function handleApi(
  request: NextRequest,
  context: Context,
  supabase: SupabaseClient,
): Promise<Response> {
  try {
    return await handleApiRequest(request, context, supabase)
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ detail: error.message, ...(error.extra ?? {}) }, error.status)
    }
    console.error('API error', error)
    return json({ detail: 'Internal server error.' }, 500)
  }
}