import type { NextRequest } from 'next/server'
import { ApiError, requireRole, type UserRecord } from './auth'
import { pool } from './db'

export const propertyProjection = `
  SELECT p.id, p.owner_id, p.title, p.description, p.accommodation_type,
    p.monthly_rent, p.security_deposit, p.district, p.town, p.address,
    p.latitude, p.longitude, p.facilities, p.max_occupants,
    COALESCE((
      SELECT jsonb_agg(method)
      FROM jsonb_array_elements_text(p.contact_methods) AS method
      WHERE (method = 'call' AND u.phone IS NOT NULL)
        OR (method = 'whatsapp' AND u.whatsapp_phone IS NOT NULL)
    ), '[]'::jsonb) AS contact_methods,
    p.is_available,
    p.rental_basis, p.member_count, p.availability_status,
    p.status, p.created_at, p.updated_at,
    jsonb_build_object(
      'id', u.id, 'full_name', u.full_name,
      'has_mobile_number', u.phone IS NOT NULL,
      'has_secondary_number', u.secondary_phone IS NOT NULL,
      'has_whatsapp_number', u.whatsapp_phone IS NOT NULL
    ) AS owner,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', i.id, 'image_url', i.image_url, 'public_id', i.public_id,
        'is_primary', i.is_primary, 'display_order', i.display_order
      ) ORDER BY i.is_primary DESC, i.display_order, i.id)
      FROM property_images i WHERE i.property_id = p.id
    ), '[]'::jsonb) AS images`

export async function getProperty(id: number) {
  const result = await pool.query(
    `${propertyProjection} FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = $1`,
    [id],
  )
  if (!result.rows[0]) throw new ApiError(404, `Property with ID ${id} was not found.`)
  return result.rows[0]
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

async function assertOwnerContactMethods(ownerId: number, methods: unknown) {
  if (!Array.isArray(methods)) {
    throw new ApiError(422, 'Select at least one valid contact method.')
  }
  const owner = await pool.query<{ phone: string | null; whatsapp_phone: string | null }>(
    'SELECT phone, whatsapp_phone FROM users WHERE id = $1',
    [ownerId],
  )
  const contacts = owner.rows[0]
  if (methods.includes('call') && !contacts?.phone) {
    throw new ApiError(422, 'Add a mobile number to your profile before enabling calls.')
  }
  if (methods.includes('whatsapp') && !contacts?.whatsapp_phone) {
    throw new ApiError(422, 'Add a WhatsApp number to your profile before enabling WhatsApp.')
  }
}

export async function listProperties(
  request: NextRequest,
  owner?: UserRecord,
  defaultLimit = 24,
) {
  const params = request.nextUrl.searchParams
  const limit = intParam(params.get('limit'), defaultLimit, 1, 100)
  const offset = intParam(params.get('offset'), 0, 0, 1_000_000)
  const values: Array<string | number | boolean | string[]> = []
  const filters: string[] = []
  const add = (value: string | number | boolean | string[]) => {
    values.push(value)
    return `$${values.length}`
  }

  if (owner) {
    filters.push(`p.owner_id = ${add(owner.id)}`)
  } else {
    filters.push(`p.status IN ('approved', 'pending')`)
    filters.push(`(
      EXISTS (SELECT 1 FROM subscriptions s WHERE s.property_id = p.id
        AND s.status = 'active' AND s.ends_at >= NOW())
      OR NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.property_id = p.id)
    )`)
  }

  const types = params.getAll('accommodation_type').filter(Boolean)
  if (types.some((type) => !accommodationTypes.includes(type))) {
    throw new ApiError(422, 'Invalid accommodation type.')
  }
  if (types.length) filters.push(`p.accommodation_type = ANY(${add(types)}::accommodation_type[])`)
  for (const [key, column] of [['district', 'p.district'], ['town', 'p.town']] as const) {
    const value = params.get(key)?.trim()
    if (value) filters.push(`${column} ILIKE ${add(`%${value}%`)}`)
  }

  const availability = params.get('is_available')
  if (availability === 'true' || availability === 'false') {
    filters.push(`p.is_available = ${add(availability === 'true')}`)
  } else if (params.get('available_only') === 'true') {
    filters.push('p.is_available IS TRUE')
  }

  for (const [key, operator] of [['min_rent', '>='], ['max_rent', '<=']] as const) {
    const raw = params.get(key)
    if (raw !== null && raw !== '') {
      const amount = Number(raw)
      if (!Number.isFinite(amount) || amount < 0) {
        throw new ApiError(422, `${key} must be a non-negative number.`)
      }
      filters.push(`p.monthly_rent ${operator} ${add(amount)}`)
    }
  }
  if (
    params.has('min_rent') &&
    params.has('max_rent') &&
    Number(params.get('min_rent')) > Number(params.get('max_rent'))
  ) {
    throw new ApiError(400, 'Minimum rent cannot exceed maximum rent.')
  }

  for (const facility of cleanFacilities(params.getAll('facilities'))) {
    filters.push(`EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(p.facilities) facility
      WHERE LOWER(facility) = LOWER(${add(facility)})
    )`)
  }
  const queryText = params.get('q')?.trim()
  if (queryText) {
    const pattern = add(`%${queryText}%`)
    filters.push(`(p.title ILIKE ${pattern} OR p.description ILIKE ${pattern}
      OR p.address ILIKE ${pattern} OR p.town ILIKE ${pattern} OR p.district ILIKE ${pattern})`)
  }

  const radius = params.get('radius_km')
  let latitude: number | null = null
  let longitude: number | null = null
  let searchCenter: Record<string, unknown> | null = null
  if (params.has('landmark_id')) {
    const landmarkId = Number(params.get('landmark_id'))
    if (!Number.isInteger(landmarkId)) throw new ApiError(422, 'Invalid landmark_id.')
    const landmark = await pool.query(
      `SELECT id, name, category, district, town, latitude, longitude, created_at, updated_at
       FROM landmarks WHERE id = $1`,
      [landmarkId],
    )
    if (!landmark.rows[0]) throw new ApiError(404, `Landmark with ID ${landmarkId} was not found.`)
    const landmarkData = landmark.rows[0] as Record<string, unknown>
    searchCenter = landmarkData
    latitude = Number(landmarkData.latitude)
    longitude = Number(landmarkData.longitude)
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

  let effectiveRadius = radius === null || radius === '' ? null : Number(radius)
  if (effectiveRadius !== null && ![1, 3, 5, 10].includes(effectiveRadius)) {
    throw new ApiError(400, 'Radius must be one of 1, 3, 5, 10 km.')
  }
  const usesProximitySearch =
    request.nextUrl.pathname.endsWith('/search/properties') ||
    request.nextUrl.pathname.endsWith('/locations/nearby-properties')
  if (latitude !== null && effectiveRadius === null && usesProximitySearch) effectiveRadius = 5
  if (effectiveRadius !== null && latitude === null) {
    throw new ApiError(400, 'Provide a landmark_id or coordinates when specifying radius_km.')
  }
  if (latitude !== null && longitude !== null && effectiveRadius !== null) {
    const point = `ST_SetSRID(ST_MakePoint(${add(longitude)}, ${add(latitude)}), 4326)::geography`
    filters.push(`ST_DWithin(p.location::geography, ${point}, ${add(effectiveRadius * 1000)})`)
  }

  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  const sortBy = params.get('sort_by') ?? (latitude !== null ? 'distance' : 'newest')
  if (!['newest', 'rent_asc', 'rent_desc', 'distance'].includes(sortBy)) {
    throw new ApiError(422, 'Invalid sort_by value.')
  }
  const orderBy =
    sortBy === 'rent_asc' ? 'p.monthly_rent ASC, p.id DESC' :
    sortBy === 'rent_desc' ? 'p.monthly_rent DESC, p.id DESC' :
    sortBy === 'distance' && latitude !== null && longitude !== null
      ? `ST_Distance(p.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography), p.id DESC`
      : 'p.created_at DESC, p.id DESC'

  const count = await pool.query(
    `SELECT COUNT(*)::int AS total FROM properties p ${where}`,
    values,
  )
  const pageValues = [...values, limit, offset]
  const page = await pool.query(
    `${propertyProjection}${latitude !== null && longitude !== null
      ? `, ROUND((ST_Distance(p.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography) / 1000)::numeric, 3) AS straight_line_distance_km`
      : ''}
     FROM properties p JOIN users u ON u.id = p.owner_id ${where}
     ORDER BY ${orderBy} LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues,
  )
  const items = page.rows.map((row) => ({
    ...row,
    straight_line_distance_km: row.straight_line_distance_km ?? null,
  }))
  return {
    items,
    total: count.rows[0].total,
    limit,
    offset,
    ...(searchCenter ? { search_center: searchCenter } : {}),
    ...(effectiveRadius !== null ? { radius_km: effectiveRadius } : {}),
  }
}

export async function createProperty(request: NextRequest, payload: Record<string, unknown>) {
  const owner = await requireRole(request, 'owner')
  const data = normalizePropertyFields(payload, true)
  await assertOwnerContactMethods(owner.id, data.contact_methods)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const inserted = await client.query<{ id: number }>(
      `INSERT INTO properties (
        owner_id, title, description, accommodation_type, monthly_rent,
        security_deposit, district, town, address, latitude, longitude,
        location, facilities, max_occupants, rental_basis, member_count,
        availability_status, contact_methods, is_available, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
        ST_SetSRID(ST_MakePoint($12, $10), 4326), $13::jsonb, $14, $15, $16,
        $17, $18::jsonb, $19, 'approved')
       RETURNING id`,
      [
        owner.id, data.title, data.description, data.accommodation_type, data.monthly_rent,
        data.security_deposit, data.district, data.town, data.address,
        data.latitude, data.longitude, data.longitude, JSON.stringify(data.facilities),
        data.max_occupants, data.rental_basis, data.member_count,
        data.availability_status, JSON.stringify(data.contact_methods), data.is_available,
      ],
    )
    const propertyId = inserted.rows[0].id
    const now = new Date()
    const endsAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)
    await client.query(
      `INSERT INTO subscriptions
       (owner_id, property_id, plan_type, status, amount_lkr, payment_provider, starts_at, ends_at)
       VALUES ($1, $2, 'free_trial', 'active', 0, 'nawathena_free_trial', $3, $4)`,
      [owner.id, propertyId, now, endsAt],
    )
    await client.query('COMMIT')
    return await getProperty(propertyId)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function updateProperty(
  request: NextRequest,
  propertyId: number,
  payload: Record<string, unknown>,
) {
  const owner = await requireRole(request, 'owner')
  const current = await getProperty(propertyId)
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
    await assertOwnerContactMethods(owner.id, data.contact_methods)
  }
  const keys = Object.keys(data).filter((key) => allowed.has(key))
  if (!keys.length) return current
  const columns: Record<string, string> = { ...Object.fromEntries([...allowed].map((key) => [key, key])) }
  const values: unknown[] = []
  const updates = keys.map((key) => {
    values.push(key === 'facilities' || key === 'contact_methods' ? JSON.stringify(data[key]) : data[key])
    return `${columns[key]} = $${values.length}${key === 'facilities' || key === 'contact_methods' ? '::jsonb' : ''}`
  })
  if (keys.includes('latitude') || keys.includes('longitude')) {
    const latIndex = keys.indexOf('latitude')
    const lngIndex = keys.indexOf('longitude')
    const lat = latIndex >= 0 ? `$${latIndex + 1}` : String(current.latitude)
    const lng = lngIndex >= 0 ? `$${lngIndex + 1}` : String(current.longitude)
    updates.push(`location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`)
  }
  values.push(propertyId)
  await pool.query(
    `UPDATE properties SET ${updates.join(', ')}, updated_at = NOW()
     WHERE id = $${values.length}`,
    values,
  )
  return getProperty(propertyId)
}

export async function ownerProperties(request: NextRequest) {
  const owner = await requireRole(request, 'owner')
  return listProperties(request, owner, 50)
}

export async function assertPropertyOwner(request: NextRequest, propertyId: number) {
  const owner = await requireRole(request, 'owner')
  const property = await getProperty(propertyId)
  if (property.owner_id !== owner.id) {
    throw new ApiError(403, 'You do not have permission to modify another owner\'s property.')
  }
  return { owner, property }
}
