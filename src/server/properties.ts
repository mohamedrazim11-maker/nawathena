import type { SupabaseClient } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import { ApiError, requireRole, type UserRecord } from './auth'
import type { Property } from '@/types/property'

export const PROPERTY_COLUMNS = 'id,owner_id,title,description,accommodation_type,monthly_rent,security_deposit,district,town,address,latitude,longitude,facilities,max_occupants,rental_basis,member_count,availability_status,contact_methods,is_available,status,created_at,updated_at'

const PROPERTY_INCLUDE =
  'owner:id,full_name,phone,secondary_phone,whatsapp_phone,images:property_images(id,image_url,public_id,is_primary,display_order)'

export const PROPERTY_SELECT = `${PROPERTY_COLUMNS},${PROPERTY_INCLUDE}`

type PropertyRow = Record<string, any>

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function mapProperty(row: PropertyRow, includeDistance = false): Property {
  const ownerRow = first<PropertyRow>(row.owner)
  const imageRows = Array.isArray(row.images) ? row.images : []
  const owner = ownerRow
    ? {
        id: String(ownerRow.id),
        full_name: String(ownerRow.full_name),
        has_mobile_number: Boolean(ownerRow.phone),
        has_secondary_number: Boolean(ownerRow.secondary_phone),
        has_whatsapp_number: Boolean(ownerRow.whatsapp_phone),
      }
    : null

  const methods: Array<'call' | 'whatsapp'> = (row.contact_methods ?? []).filter(
    (method: string) =>
      (method === 'call' && ownerRow?.phone) ||
      (method === 'whatsapp' && ownerRow?.whatsapp_phone),
  )

  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    title: String(row.title),
    description: (row.description as string | null) ?? null,
    accommodation_type: row.accommodation_type,
    monthly_rent: row.monthly_rent,
    security_deposit: (row.security_deposit as string | number | null) ?? null,
    district: String(row.district),
    town: String(row.town),
    address: String(row.address),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    facilities: Array.isArray(row.facilities) ? row.facilities : [],
    max_occupants: row.max_occupants ?? null,
    rental_basis: row.rental_basis,
    member_count: row.member_count ?? null,
    availability_status: row.availability_status,
    contact_methods: methods,
    is_available: Boolean(row.is_available),
    status: row.status,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    owner,
    images: imageRows.map((image: PropertyRow) => ({
      id: String(image.id),
      image_url: String(image.image_url),
      public_id: (image.public_id as string | null) ?? null,
      is_primary: Boolean(image.is_primary),
      display_order: Number(image.display_order),
    })),
    straight_line_distance_km:
      includeDistance && row.straight_line_distance_km !== null && row.straight_line_distance_km !== undefined
        ? Number(row.straight_line_distance_km)
        : null,
  }
}

function intParam(value: string | null, fallback: number, min: number, max: number) {
  if (value === null || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ApiError(422, `Value must be between ${min} and ${max}.`)
  }
  return parsed
}

function cleanFacilities(values: string[]) {
  return [...new Set(values.flatMap((value) => value.split(','))
    .map((value) => value.trim().replace(/\s+/g, ' '))
    .filter(Boolean))]
}

const accommodationTypes = [
  'student_boarding', 'working_boarding', 'private_room', 'shared_room', 'annex',
  'apartment', 'house', 'hostel', 'guest_house', 'short_term',
]

function normalizePropertyFields(payload: Record<string, unknown>, create: boolean) {
  const normalized: Record<string, unknown> = {}
  const textFields = ['title', 'district', 'town', 'address'] as const
  const limits = { title: [3, 200], district: [2, 100], town: [2, 100], address: [4, 255] } as const
  for (const field of textFields) {
    if (!(field in payload) && !create) continue
    const value = String(payload[field] ?? '').trim().replace(/\s+/g, ' ')
    const [min, max] = limits[field]
    if (value.length < min || value.length > max) {
      throw new ApiError(422, `${field} must be between ${min} and ${max} characters long.`)
    }
    normalized[field] = value
  }

  if ('description' in payload || create) {
    const description = payload.description === null || payload.description === undefined
      ? null
      : String(payload.description).trim() || null
    if (description && description.length > 5000) throw new ApiError(422, 'Description cannot exceed 5000 characters.')
    normalized.description = description
  }
  if ('accommodation_type' in payload || create) {
    const type = String(payload.accommodation_type ?? '')
    if (!accommodationTypes.includes(type)) throw new ApiError(422, 'Invalid accommodation type.')
    normalized.accommodation_type = type
  }
  for (const field of ['monthly_rent', 'security_deposit'] as const) {
    if (!(field in payload) && !create) continue
    const raw = payload[field]
    if (raw === null && field === 'security_deposit') {
      normalized[field] = null
      continue
    }
    const amount = Number(raw)
    const decimalPlaces = String(raw).split('.')[1]?.length ?? 0
    if (!Number.isFinite(amount) || (field === 'monthly_rent' ? amount <= 0 : amount < 0) || amount > 9_999_999_999.99) {
      throw new ApiError(422, `${field} must be a valid non-negative amount.`)
    }
    if (decimalPlaces > 2) throw new ApiError(422, `${field} cannot have more than 2 decimal places.`)
    normalized[field] = amount
  }
  for (const field of ['latitude', 'longitude'] as const) {
    if (!(field in payload) && !create) continue
    const fallback = field === 'latitude' ? 6.9271 : 79.8612
    const value = Number(payload[field] ?? fallback)
    const min = field === 'latitude' ? -90 : -180
    const max = field === 'latitude' ? 90 : 180
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new ApiError(422, `Invalid ${field}.`)
    }
    normalized[field] = value
  }
  if ('facilities' in payload || create) {
    if (!Array.isArray(payload.facilities) && payload.facilities !== undefined) {
      throw new ApiError(422, 'Facilities must be a list of strings.')
    }
    const facilityItems = Array.isArray(payload.facilities) ? payload.facilities : []
    if (facilityItems.some((item) => typeof item !== 'string')) {
      throw new ApiError(422, 'Facilities must be a list of strings.')
    }
    const facilities = facilityItems.map((item) => item.trim().replace(/\s+/g, ' ')).filter(Boolean)
    normalized.facilities = [...new Map(facilities.map((item) => [item.toLowerCase(), item])).values()]
  }
  if ('max_occupants' in payload || create) {
    const value = payload.max_occupants
    if (value === null || value === undefined) {
      normalized.max_occupants = null
    } else {
      const count = Number(value)
      if (!Number.isInteger(count) || count < 1 || count > 100) {
        throw new ApiError(422, 'max_occupants must be between 1 and 100.')
      }
      normalized.max_occupants = count
    }
  }
  if ('rental_basis' in payload || create) {
    const basis = String(payload.rental_basis ?? 'per_person')
    if (!['per_person', 'per_members'].includes(basis)) {
      throw new ApiError(422, 'rental_basis must be per_person or per_members.')
    }
    normalized.rental_basis = basis
  }
  if ('member_count' in payload || create) {
    const value = payload.member_count
    if (value === null || value === undefined) {
      normalized.member_count = null
    } else {
      const count = Number(value)
      if (!Number.isInteger(count) || count < 1 || count > 100) {
        throw new ApiError(422, 'member_count must be between 1 and 100.')
      }
      normalized.member_count = count
    }
  }
  if ('availability_status' in payload || create) {
    const status = String(payload.availability_status ?? 'available')
    if (!['available', 'pre_booked', 'not_available'].includes(status)) {
      throw new ApiError(422, 'Invalid availability_status.')
    }
    normalized.availability_status = status
  }
  if ('contact_methods' in payload || create) {
    const methods = payload.contact_methods ?? ['call']
    if (!Array.isArray(methods) || methods.length === 0 ||
        methods.some((method) => method !== 'call' && method !== 'whatsapp')) {
      throw new ApiError(422, 'Select at least one valid contact method.')
    }
    normalized.contact_methods = [...new Set(methods)]
  }
  if ('is_available' in payload || 'availability_status' in payload || create) {
    let value = payload.is_available
    if ('availability_status' in payload) {
      value = String(payload.availability_status) === 'available'
    } else if (typeof value !== 'boolean') {
      value = String(payload.availability_status ?? 'available') === 'available'
    }
    if (typeof value !== 'boolean') throw new ApiError(422, 'is_available must be a boolean.')
    normalized.is_available = value
    if (!('availability_status' in payload)) {
      normalized.availability_status = value ? 'available' : 'not_available'
    }
  }
  return normalized
}

async function assertOwnerContactMethods(
  supabase: SupabaseClient,
  ownerId: string,
  methods: unknown,
) {
  if (!Array.isArray(methods)) {
    throw new ApiError(422, 'Select at least one valid contact method.')
  }
  const { data: owner, error } = await supabase
    .from('profiles')
    .select('phone,whatsapp_phone')
    .eq('id', ownerId)
    .maybeSingle()
  if (error) throw new ApiError(500, 'Unable to load owner contact details.')
  if (!owner) throw new ApiError(404, 'Property owner was not found.')
  if (methods.includes('call') && !owner.phone) {
    throw new ApiError(422, 'Add a mobile number to your profile before enabling calls.')
  }
  if (methods.includes('whatsapp') && !owner.whatsapp_phone) {
    throw new ApiError(422, 'Add a WhatsApp number to your profile before enabling WhatsApp.')
  }
}

function haversineKm(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const radius = 6371
  const toRadians = (value: number) => (value * Math.PI) / 180
  const dLat = toRadians(latitudeB - latitudeA)
  const dLon = toRadians(longitudeB - longitudeA)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(dLon / 2) ** 2
  return 2 * radius * Math.asin(Math.sqrt(a))
}

export async function getProperty(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('properties')
    .select(PROPERTY_SELECT)
    .eq('id', id)
    .maybeSingle()

  if (error) throw new ApiError(500, 'Unable to load the property.')
  if (!data) throw new ApiError(404, `Property with ID ${id} was not found.`)
  return mapProperty(data as unknown as PropertyRow)
}

export async function listProperties(
  supabase: SupabaseClient,
  request: NextRequest,
  owner?: UserRecord,
  defaultLimit = 24,
) {
  const params = request.nextUrl.searchParams
  const limit = intParam(params.get('limit'), defaultLimit, 1, 100)
  const offset = intParam(params.get('offset'), 0, 0, 1_000_000)

  const types = params.getAll('accommodation_type').filter(Boolean)
  if (types.some((type) => !accommodationTypes.includes(type))) {
    throw new ApiError(422, 'Invalid accommodation type.')
  }

  const district = params.get('district')?.trim() || ''
  const town = params.get('town')?.trim() || ''
  const availability = params.get('is_available')
  const availableOnly = params.get('available_only') === 'true'
  const minRent = params.get('min_rent')
  const maxRent = params.get('max_rent')
  const facilities = cleanFacilities(params.getAll('facilities'))
  const queryText = params.get('q')?.trim() || ''

  let minRentValue: number | null = null
  let maxRentValue: number | null = null
  if (minRent !== null && minRent !== '') {
    minRentValue = Number(minRent)
    if (!Number.isFinite(minRentValue) || minRentValue < 0) {
      throw new ApiError(422, 'min_rent must be a non-negative number.')
    }
  }
  if (maxRent !== null && maxRent !== '') {
    maxRentValue = Number(maxRent)
    if (!Number.isFinite(maxRentValue) || maxRentValue < 0) {
      throw new ApiError(422, 'max_rent must be a non-negative number.')
    }
  }
  if (minRentValue !== null && maxRentValue !== null && minRentValue > maxRentValue) {
    throw new ApiError(400, 'Minimum rent cannot exceed maximum rent.')
  }

  let searchCenter: {
    id: string
    name: string
    category: string
    district: string
    town: string | null
    latitude: number
    longitude: number
    created_at: string
    updated_at: string
  } | null = null
  let latitude: number | null = null
  let longitude: number | null = null

  if (params.has('landmark_id')) {
    const landmarkId = params.get('landmark_id')?.trim()
    if (!landmarkId) throw new ApiError(422, 'Invalid landmark_id.')
    const { data: landmark, error } = await supabase
      .from('landmarks')
      .select('id,name,category,district,town,latitude,longitude,created_at,updated_at')
      .eq('id', landmarkId)
      .maybeSingle()
    if (error) throw new ApiError(500, 'Unable to load landmarks.')
    if (!landmark) throw new ApiError(404, `Landmark with ID ${landmarkId} was not found.`)
    searchCenter = {
      id: String(landmark.id),
      name: String(landmark.name),
      category: landmark.category,
      district: String(landmark.district),
      town: (landmark.town as string | null) ?? null,
      latitude: Number(landmark.latitude),
      longitude: Number(landmark.longitude),
      created_at: String(landmark.created_at),
      updated_at: String(landmark.updated_at),
    }
    latitude = searchCenter.latitude
    longitude = searchCenter.longitude
  } else {
    const lat = params.get('near_lat') ?? params.get('latitude')
    const lng = params.get('near_lng') ?? params.get('longitude')
    if ((lat === null) !== (lng === null)) {
      throw new ApiError(400, 'Both near_lat and near_lng must be provided together.')
    }
    if (lat !== null && lng !== null) {
      latitude = Number(lat)
      longitude = Number(lng)
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
          !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new ApiError(422, 'Coordinates are outside the valid range.')
      }
    }
  }

  let effectiveRadius = radiusValue(params.get('radius_km'))
  const usesProximitySearch =
    request.nextUrl.pathname.endsWith('/search/properties') ||
    request.nextUrl.pathname.endsWith('/locations/nearby-properties')
  if (latitude !== null && effectiveRadius === null && usesProximitySearch) effectiveRadius = 5
  if (effectiveRadius !== null && latitude === null) {
    throw new ApiError(400, 'Provide a landmark_id or coordinates when specifying radius_km.')
  }

  const select = owner
    ? PROPERTY_SELECT
    : `${PROPERTY_SELECT},subscriptions(id,status,ends_at)`

  let query = supabase.from('properties').select(select)
  if (owner) {
    query = query.eq('owner_id', owner.id)
  } else {
    query = query.in('status', ['approved', 'pending'])
  }

  const { data: rows, error } = await query
  if (error) throw new ApiError(500, 'Unable to load properties.')

  let items = ((rows as unknown as PropertyRow[]) ?? [])
    .filter((row) => {
      if (!owner) {
        const subscriptions = row.subscriptions ?? []
        const hasActive = subscriptions.some(
          (subscription: any) =>
            subscription.status === 'active' &&
            new Date(subscription.ends_at).getTime() >= Date.now(),
        )
        if (subscriptions.length > 0 && !hasActive) return false
      }

      if (types.length > 0 && !types.includes(row.accommodation_type)) return false
      if (district && !String(row.district).toLowerCase().includes(district.toLowerCase())) return false
      if (town && !String(row.town).toLowerCase().includes(town.toLowerCase())) return false

      if (availability === 'true' || availability === 'false') {
        if (Boolean(row.is_available) !== (availability === 'true')) return false
      } else if (availableOnly && !row.is_available) {
        return false
      }

      if (minRentValue !== null && Number(row.monthly_rent) < minRentValue) return false
      if (maxRentValue !== null && Number(row.monthly_rent) > maxRentValue) return false

      if (facilities.length > 0) {
        const propertyFacilities = (row.facilities ?? []).map((facility: string) =>
          String(facility).toLowerCase(),
        )
        if (!facilities.every((facility) => propertyFacilities.includes(facility.toLowerCase()))) {
          return false
        }
      }

      if (queryText) {
        const haystack = [
          row.title,
          row.description,
          row.address,
          row.town,
          row.district,
        ].filter(Boolean).join(' ').toLowerCase()
        if (!haystack.includes(queryText.toLowerCase())) return false
      }

      if (latitude !== null && longitude !== null && effectiveRadius !== null) {
        const distance = haversineKm(
          latitude,
          longitude,
          Number(row.latitude),
          Number(row.longitude),
        )
        if (distance > effectiveRadius) return false
      }

      return true
    })
    .map((row) => mapProperty(row, latitude !== null && longitude !== null))

  const sortBy = params.get('sort_by') ?? (latitude !== null ? 'distance' : 'newest')
  if (!['newest', 'rent_asc', 'rent_desc', 'distance'].includes(sortBy)) {
    throw new ApiError(422, 'Invalid sort_by value.')
  }

  if (sortBy === 'rent_asc') {
    items.sort((a, b) => Number(a.monthly_rent) - Number(b.monthly_rent) || b.id.localeCompare(a.id))
  } else if (sortBy === 'rent_desc') {
    items.sort((a, b) => Number(b.monthly_rent) - Number(a.monthly_rent) || b.id.localeCompare(a.id))
  } else if (sortBy === 'distance' && latitude !== null && longitude !== null) {
    items.sort((a, b) =>
      (a.straight_line_distance_km ?? Infinity) -
        (b.straight_line_distance_km ?? Infinity) || b.id.localeCompare(a.id),
    )
  } else {
    items.sort((a, b) =>
      b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
    )
  }

  const total = items.length
  const paged = items.slice(offset, offset + limit)

  return {
    items: paged,
    total,
    limit,
    offset,
    ...(searchCenter ? { search_center: searchCenter } : {}),
    ...(effectiveRadius !== null ? { radius_km: effectiveRadius } : {}),
  }
}

function radiusValue(value: string | null): number | null {
  if (value === null || value === '') return null
  const radius = Number(value)
  if (![1, 3, 5, 10].includes(radius)) {
    throw new ApiError(400, 'Radius must be one of 1, 3, 5, 10 km.')
  }
  return radius
}

export async function createProperty(
  supabase: SupabaseClient,
  request: NextRequest,
  payload: Record<string, unknown>,
) {
  const owner = await requireRole(supabase, request, 'owner')
  const data = normalizePropertyFields(payload, true)
  await assertOwnerContactMethods(supabase, owner.id, data.contact_methods)

  const { data: inserted, error } = await supabase
    .from('properties')
    .insert({
      owner_id: owner.id,
      title: data.title,
      description: data.description,
      accommodation_type: data.accommodation_type,
      monthly_rent: data.monthly_rent,
      security_deposit: data.security_deposit,
      district: data.district,
      town: data.town,
      address: data.address,
      latitude: data.latitude,
      longitude: data.longitude,
      facilities: data.facilities,
      max_occupants: data.max_occupants,
      rental_basis: data.rental_basis,
      member_count: data.member_count,
      availability_status: data.availability_status,
      contact_methods: data.contact_methods,
      is_available: data.is_available,
      status: 'approved',
    })
    .select(PROPERTY_SELECT)
    .single()

  if (error) throw new ApiError(500, 'Unable to create the property listing.')

  const now = new Date()
  const endsAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)
  const { error: subscriptionError } = await supabase.from('subscriptions').insert({
    owner_id: owner.id,
    property_id: inserted.id,
    plan_type: 'free_trial',
    status: 'active',
    amount_lkr: 0,
    payment_provider: 'nawathena_free_trial',
    starts_at: now.toISOString(),
    ends_at: endsAt.toISOString(),
  })

  if (subscriptionError) {
    await supabase.from('properties').delete().eq('id', inserted.id)
    throw new ApiError(500, 'Unable to create the free trial subscription.')
  }

  return mapProperty(inserted as unknown as PropertyRow)
}

export async function updateProperty(
  supabase: SupabaseClient,
  request: NextRequest,
  propertyId: string,
  payload: Record<string, unknown>,
) {
  const owner = await requireRole(supabase, request, 'owner')
  const current = await getProperty(supabase, propertyId)
  if (current.owner_id !== owner.id) {
    throw new ApiError(403, 'You do not have permission to modify another owner\'s property.')
  }

  const allowed = new Set([
    'title', 'description', 'accommodation_type', 'monthly_rent', 'security_deposit',
    'district', 'town', 'address', 'latitude', 'longitude', 'facilities',
    'max_occupants', 'rental_basis', 'member_count', 'availability_status',
    'contact_methods', 'is_available',
  ])
  const data = normalizePropertyFields(payload, false)
  if (data.contact_methods) {
    await assertOwnerContactMethods(supabase, owner.id, data.contact_methods)
  }

  const keys = Object.keys(data).filter((key) => allowed.has(key))
  if (!keys.length) return current

  const update: Record<string, unknown> = {}
  for (const key of keys) update[key] = data[key]

  const { data: updated, error } = await supabase
    .from('properties')
    .update(update)
    .eq('id', propertyId)
    .select(PROPERTY_SELECT)
    .single()

  if (error) throw new ApiError(500, 'Unable to update the property.')
  return mapProperty(updated as unknown as PropertyRow)
}

export async function ownerProperties(
  supabase: SupabaseClient,
  request: NextRequest,
) {
  const owner = await requireRole(supabase, request, 'owner')
  return listProperties(supabase, request, owner, 50)
}

export async function assertPropertyOwner(
  supabase: SupabaseClient,
  request: NextRequest,
  propertyId: string,
) {
  const owner = await requireRole(supabase, request, 'owner')
  const property = await getProperty(supabase, propertyId)
  if (property.owner_id !== owner.id) {
    throw new ApiError(403, 'You do not have permission to modify another owner\'s property.')
  }
  return { owner, property }
}