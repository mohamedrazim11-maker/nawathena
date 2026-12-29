import { compare, hash } from 'bcryptjs'
import { v2 as cloudinary } from 'cloudinary'
import type { NextRequest } from 'next/server'
import { ApiError, authenticateUser, currentUser, issueToken, normalizePhone, publicUser, registerUser, requireRole, secureStringEquals, validatePassword, type UserRecord } from './auth'
import { pool } from './db'
import { assertPropertyOwner, createProperty, getProperty, listProperties, ownerProperties, propertyProjection, updateProperty } from './properties'

type ApiHandler = (request: NextRequest, context: { params: Promise<{ segments: string[] }> }) => Promise<Response>

function json(data: unknown, status = 200) {
  return Response.json(data, { status })
}

function noContent() {
  return new Response(null, { status: 204 })
}

async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ApiError(422, 'The request body must be a JSON object.')
    }
    return value as Record<string, unknown>
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'The request body must contain valid JSON.')
  }
}

function idFrom(value: string | undefined, label: string) {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(422, `Invalid ${label}.`)
  return id
}

function assertStatus(value: unknown, allowed: readonly string[], name: string) {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new ApiError(422, `Invalid ${name}.`)
  }
  return value
}

function subscriptionDisplayStatus(row: Record<string, unknown>) {
  if (row.status === 'active' && new Date(String(row.ends_at)).getTime() < Date.now()) return 'expired'
  if (row.status === 'active' && row.plan_type === 'free_trial') return 'trial'
  return row.status
}

async function subscriptionRows(where: string, values: unknown[]) {
  await pool.query(
    `UPDATE subscriptions SET status = 'expired', updated_at = NOW()
     WHERE status = 'active' AND ends_at < NOW()`,
  )
  const result = await pool.query(
    `SELECT s.*, row_to_json(p.*) AS property, row_to_json(u.*) AS owner
     FROM subscriptions s
     JOIN properties p ON p.id = s.property_id
     JOIN users u ON u.id = s.owner_id
     ${where}
     ORDER BY s.created_at DESC, s.id DESC`,
    values,
  )
  return result.rows.map((row) => ({
    ...row,
    owner: row.owner ? publicUser(row.owner as UserRecord) : null,
    property: row.property ? {
      id: row.property.id,
      title: row.property.title,
      town: row.property.town,
      district: row.property.district,
      monthly_rent: row.property.monthly_rent,
    } : null,
    display_status: subscriptionDisplayStatus(row),
  }))
}

async function propertySummary(id: number) {
  const result = await pool.query(
    `SELECT id, title, town, district, monthly_rent FROM properties WHERE id = $1`,
    [id],
  )
  return result.rows[0] ?? null
}

async function inquiryRows(where: string, values: unknown[]) {
  const result = await pool.query(
    `SELECT i.* FROM inquiries i ${where} ORDER BY i.created_at DESC, i.id DESC`,
    values,
  )
  return Promise.all(result.rows.map(async (row) => ({
    ...row,
    property: await propertySummary(row.property_id),
  })))
}

async function reportRows(where: string, values: unknown[]) {
  const result = await pool.query(
    `SELECT r.*,
      (SELECT row_to_json(p) FROM (
        SELECT id, title, town, district, monthly_rent FROM properties WHERE id = r.property_id
      ) p) AS property,
      (SELECT row_to_json(u) FROM (
        SELECT id, full_name, email, phone, secondary_phone, whatsapp_phone, role,
          is_active, is_verified, created_at, updated_at
        FROM users WHERE id = r.reporter_id
      ) u) AS reporter
     FROM property_reports r ${where}
     ORDER BY r.created_at DESC, r.id DESC`,
    values,
  )
  return result.rows
}

async function favouriteRows(userId: number) {
  const result = await pool.query(
    `SELECT f.id, f.user_id, f.property_id, f.created_at,
      ${propertyJsonProjection}
     FROM favourites f JOIN properties p ON p.id = f.property_id
     JOIN users u ON u.id = p.owner_id
     WHERE f.user_id = $1 ORDER BY f.created_at DESC, f.id DESC`,
    [userId],
  )
  return result.rows
}

const propertyJsonProjection = `jsonb_build_object(
  'id', p.id, 'owner_id', p.owner_id, 'title', p.title, 'description', p.description,
  'accommodation_type', p.accommodation_type, 'monthly_rent', p.monthly_rent,
  'security_deposit', p.security_deposit, 'district', p.district, 'town', p.town,
  'address', p.address, 'latitude', p.latitude, 'longitude', p.longitude,
  'facilities', p.facilities, 'max_occupants', p.max_occupants,
  'rental_basis', p.rental_basis, 'member_count', p.member_count,
  'availability_status', p.availability_status,
  'contact_methods', COALESCE((
    SELECT jsonb_agg(method)
    FROM jsonb_array_elements_text(p.contact_methods) AS method
    WHERE (method = 'call' AND u.phone IS NOT NULL)
      OR (method = 'whatsapp' AND u.whatsapp_phone IS NOT NULL)
  ), '[]'::jsonb),
  'is_available', p.is_available, 'status', p.status,
  'created_at', p.created_at, 'updated_at', p.updated_at,
  'owner', jsonb_build_object(
    'id', u.id, 'full_name', u.full_name, 'has_mobile_number', u.phone IS NOT NULL,
    'has_secondary_number', u.secondary_phone IS NOT NULL,
    'has_whatsapp_number', u.whatsapp_phone IS NOT NULL
  ),
  'images', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', im.id, 'image_url', im.image_url, 'public_id', im.public_id,
      'is_primary', im.is_primary, 'display_order', im.display_order
    ) ORDER BY im.is_primary DESC, im.display_order, im.id)
    FROM property_images im WHERE im.property_id = p.id
  ), '[]'::jsonb)
) AS property`

async function adminCreateUser(payload: Record<string, unknown>) {
  const email = String(payload.email ?? '').trim().toLowerCase()
  const fullName = String(payload.full_name ?? '').trim()
  const role = assertStatus(payload.role, ['customer', 'owner', 'admin'], 'role')
  const password = String(payload.password ?? '')
  if (fullName.length < 2 || fullName.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length > 128) {
    throw new ApiError(422, 'Please provide valid user details.')
  }
  validatePassword(password)
  const phone = normalizePhone(payload.phone)
  const secondaryPhone = normalizePhone(payload.secondary_phone)
  const whatsappPhone = normalizePhone(payload.whatsapp_phone)
  if (role === 'owner' && !phone) throw new ApiError(422, 'Property owners must provide a mobile number.')
  if (whatsappPhone && !phone) throw new ApiError(422, 'A WhatsApp number can only be provided with a mobile number.')
  const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email])
  if (existing.rowCount) throw new ApiError(409, 'An account with this email address already exists.')
  const result = await pool.query<UserRecord>(
    `INSERT INTO users (full_name, email, phone, secondary_phone, whatsapp_phone,
      hashed_password, role, is_active, is_verified)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, full_name, email, phone, secondary_phone, whatsapp_phone,
       role, is_active, is_verified, created_at, updated_at`,
    [fullName.replace(/\s+/g, ' '), email, phone, secondaryPhone,
      whatsappPhone, await hash(password, 12), role,
      payload.is_active !== false, payload.is_verified !== false],
  )
  return result.rows[0]
}

async function listLandmarks(request: NextRequest) {
  await ensureDefaultLandmarks()
  const params = request.nextUrl.searchParams
  const values: string[] = []
  const filters: string[] = []
  const categories = params.getAll('category')
  if (categories.length) {
    values.push(categories.join(','))
    filters.push(`category = ANY(string_to_array($${values.length}, ',')::landmark_category[])`)
  }
  for (const [key, column] of [['district', 'district'], ['q', 'name']] as const) {
    const value = params.get(key)?.trim()
    if (value) {
      values.push(`%${value}%`)
      filters.push(key === 'q'
        ? `(name ILIKE $${values.length} OR town ILIKE $${values.length} OR district ILIKE $${values.length})`
        : `${column} ILIKE $${values.length}`)
    }
  }
  const result = await pool.query(
    `SELECT id, name, category, district, town, latitude, longitude, created_at, updated_at
     FROM landmarks ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
     ORDER BY category, name`,
    values,
  )
  return { items: result.rows, total: result.rowCount }
}

const defaultLandmarks = [
  ['University of Colombo', 'university', 'Colombo', 'Colombo 07', 6.9, 79.8588],
  ['University of Moratuwa', 'university', 'Colombo', 'Moratuwa', 6.7951, 79.9009],
  ['University of Sri Jayewardenepura', 'university', 'Colombo', 'Nugegoda', 6.8528, 79.9036],
  ['University of Kelaniya', 'university', 'Gampaha', 'Kelaniya', 6.9739, 79.9154],
  ['University of Peradeniya', 'university', 'Kandy', 'Peradeniya', 7.2546, 80.5973],
  ['University of Ruhuna', 'university', 'Matara', 'Matara', 5.9381, 80.5761],
  ['University of Jaffna', 'university', 'Jaffna', 'Jaffna', 9.6849, 80.0216],
  ['SLIIT Malabe Campus', 'university', 'Colombo', 'Malabe', 6.9147, 79.9729],
  ['National Hospital of Sri Lanka', 'hospital', 'Colombo', 'Colombo 10', 6.9188, 79.8687],
  ['Colombo South Teaching Hospital (Kalubowila)', 'hospital', 'Colombo', 'Dehiwala', 6.8669, 79.8772],
  ['Teaching Hospital Peradeniya', 'hospital', 'Kandy', 'Peradeniya', 7.2606, 80.5994],
  ['Teaching Hospital Karapitiya', 'hospital', 'Galle', 'Galle', 6.0668, 80.2266],
  ['World Trade Center Colombo', 'workplace', 'Colombo', 'Colombo 01', 6.9327, 79.8438],
  ['Orion City IT Park', 'workplace', 'Colombo', 'Colombo 09', 6.9403, 79.8805],
  ['Trace Expert City', 'workplace', 'Colombo', 'Colombo 10', 6.9296, 79.8645],
  ['Katunayake Export Processing Zone', 'workplace', 'Gampaha', 'Katunayake', 7.1695, 79.8842],
  ['Colombo Fort Railway Station', 'railway_station', 'Colombo', 'Colombo 01', 6.9337, 79.8501],
  ['Maradana Railway Station', 'railway_station', 'Colombo', 'Colombo 10', 6.9293, 79.866],
  ['Mount Lavinia Railway Station', 'railway_station', 'Colombo', 'Mount Lavinia', 6.8322, 79.8622],
  ['Kandy Railway Station', 'railway_station', 'Kandy', 'Kandy', 7.2896, 80.6321],
  ['Galle Railway Station', 'railway_station', 'Galle', 'Galle', 6.0338, 80.2149],
  ['Pettah Central Bus Stand', 'bus_terminal', 'Colombo', 'Colombo 11', 6.9355, 79.8539],
  ['Maharagama Central Bus Stand', 'bus_terminal', 'Colombo', 'Maharagama', 6.8473, 79.9265],
  ['Kandy Goods Shed Bus Terminal', 'bus_terminal', 'Kandy', 'Kandy', 7.2889, 80.6329],
  ['Galle Central Bus Stand', 'bus_terminal', 'Galle', 'Galle', 6.0354, 80.2163],
  ['Galle Face Green', 'other', 'Colombo', 'Colombo 03', 6.9242, 79.8449],
  ['Independence Square', 'other', 'Colombo', 'Colombo 07', 6.9036, 79.8673],
  ['Temple of the Sacred Tooth Relic', 'other', 'Kandy', 'Kandy', 7.2936, 80.6413],
] as const

async function ensureDefaultLandmarks() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [61_001])
    const existing = await client.query('SELECT 1 FROM landmarks LIMIT 1')
    if (!existing.rowCount) {
      for (const [name, category, district, town, latitude, longitude] of defaultLandmarks) {
        await client.query(
          `INSERT INTO landmarks (name, category, district, town, latitude, longitude, location)
           VALUES ($1,$2,$3,$4,$5,$6,ST_SetSRID(ST_MakePoint($6,$5),4326))`,
          [name, category, district, town, latitude, longitude],
        )
      }
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

function validImageFile(file: File, bytes: Buffer) {
  const extension = file.name.toLowerCase().slice(file.name.lastIndexOf('.'))
  const validTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
  const validExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp'])
  if (!validTypes.has(file.type.toLowerCase()) || !validExtensions.has(extension)) return false
  if (file.type === 'image/png') {
    return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  }
  if (file.type === 'image/webp') {
    return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  }
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

async function uploadImages(request: NextRequest, propertyId: number) {
  await assertPropertyOwner(request, propertyId)
  const form = await request.formData()
  const files = form.getAll('files').filter((item): item is File => item instanceof File)
  if (!files.length) throw new ApiError(400, 'Please select at least one image file to upload.')
  const maxImages = Number(process.env.MAX_IMAGES_PER_PROPERTY ?? 10)
  const maxBytes = Number(process.env.MAX_IMAGE_SIZE_MB ?? 5) * 1024 * 1024
  const existing = await pool.query(
    'SELECT id, is_primary, display_order FROM property_images WHERE property_id = $1',
    [propertyId],
  )
  if ((existing.rowCount ?? 0) + files.length > maxImages) {
    throw new ApiError(400, `A property can have at most ${maxImages} images (currently ${existing.rowCount}).`)
  }
  const validTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
  const fileBytes = new Map<File, Buffer>()
  for (const file of files) {
    const bytes = Buffer.from(await file.arrayBuffer())
    fileBytes.set(file, bytes)
    if (!validTypes.has(file.type.toLowerCase()) || file.size === 0 || !validImageFile(file, bytes)) {
      throw new ApiError(400, `"${file.name}" is not a supported image (allowed: JPG, JPEG, PNG, WEBP).`)
    }
    if (file.size > maxBytes) throw new ApiError(413, `"${file.name}" exceeds the ${maxBytes / 1024 / 1024} MB file size limit.`)
  }
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim()
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim()
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim()
  if (!cloudName || !apiKey || !apiSecret) {
    throw new ApiError(503, 'Cloudinary image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.')
  }
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true })
  const nextOrder = Math.max(-1, ...existing.rows.map((image) => image.display_order)) + 1
  const uploaded: Array<{ secure_url: string; public_id: string }> = []
  try {
    for (const file of files) {
      const bytes = fileBytes.get(file)
      if (!bytes) throw new Error(`Uploaded image bytes were not available for ${file.name}.`)
      const dataUri = `data:${file.type};base64,${bytes.toString('base64')}`
      const result = await cloudinary.uploader.upload(dataUri, {
        folder: `${(process.env.CLOUDINARY_UPLOAD_FOLDER ?? 'nawathena/properties').replace(/^\/|\/$/g, '')}/${propertyId}`,
        resource_type: 'image',
        unique_filename: true,
        overwrite: false,
      })
      if (!result.secure_url || !result.public_id) throw new Error('Cloudinary response did not include image identifiers.')
      uploaded.push({ secure_url: result.secure_url, public_id: result.public_id })
    }
  } catch (error) {
    await Promise.allSettled(uploaded.map((image) =>
      cloudinary.uploader.destroy(image.public_id, { resource_type: 'image', invalidate: true }),
    ))
    throw new ApiError(502, `Failed to upload image(s) to Cloudinary: ${error instanceof Error ? error.message : 'Unknown upload error.'}`)
  }
  for (let index = 0; index < uploaded.length; index += 1) {
    const image = uploaded[index]
    await pool.query(
      `INSERT INTO property_images (property_id, image_url, public_id, is_primary, display_order)
       VALUES ($1,$2,$3,$4,$5)`,
      [propertyId, image.secure_url, image.public_id, (existing.rowCount ?? 0) === 0 && index === 0, nextOrder + index],
    )
  }
  const result = await pool.query(
    `SELECT id, image_url, public_id, is_primary, display_order
     FROM property_images WHERE property_id = $1
     ORDER BY is_primary DESC, display_order, id`,
    [propertyId],
  )
  return { property_id: propertyId, images: result.rows }
}

export const handleApi: ApiHandler = async (request, context) => {
  try {
    const { segments } = await context.params
    const path = segments.join('/')
    const method = request.method
    const parts = path.split('/').filter(Boolean)
    const contentType = request.headers.get('content-type') ?? ''
    const body = request.body && (method === 'POST' || method === 'PATCH' || method === 'PUT') &&
      (!contentType || contentType.includes('application/json'))
      ? await readBody(request)
      : {}

    if (path === 'health' && method === 'GET') {
      return json({ status: 'ok', app: 'Nawathena', environment: process.env.NODE_ENV ?? 'development' })
    }
    if (path === 'health/db' && method === 'GET') {
      try {
        const result = await pool.query('SELECT PostGIS_Version() AS postgis_version')
        return json({ status: 'connected', postgis_version: result.rows[0].postgis_version })
      } catch (error) {
        console.error('PostgreSQL/PostGIS health check failed.', error)
        return json(
          { detail: `Database connection failed: ${error instanceof Error ? error.message : 'Unknown database error.'}` },
          503,
        )
      }
    }

    if (path === 'auth/register' && method === 'POST') {
      const user = await registerUser(body)
      return json(await issueToken(user), 201)
    }
    if (path === 'auth/login' && method === 'POST') {
      const user = await authenticateUser(body.email, body.password)
      if (user.role === 'admin') throw new ApiError(401, 'Invalid credentials.')
      return json(await issueToken(user))
    }
    if (path === 'auth/token' && method === 'POST') {
      const form = await request.formData()
      const user = await authenticateUser(form.get('username'), form.get('password'))
      if (user.role === 'admin') throw new ApiError(401, 'Invalid credentials.')
      return json(await issueToken(user))
    }
    if (path === 'auth/admin/login' && method === 'POST') {
      const username = process.env.ADMIN_USERNAME?.trim()
      const passwordHash = process.env.ADMIN_PASSWORD_HASH?.trim()
      if (!username || !passwordHash) throw new ApiError(503, 'Administrator login is not configured on the server.')
      const usernameMatches = secureStringEquals(String(body.username ?? '').trim(), username)
      const passwordMatches = await compare(String(body.password ?? ''), passwordHash)
      if (!usernameMatches || !passwordMatches) throw new ApiError(401, 'Invalid administrator credentials.')
      const result = await pool.query<UserRecord>(
        `SELECT id, full_name, email, phone, secondary_phone, whatsapp_phone, role,
         is_active, is_verified, created_at, updated_at
         FROM users WHERE role = 'admin' AND is_active IS TRUE ORDER BY id LIMIT 1`,
      )
      if (!result.rows[0]) throw new ApiError(503, 'No active administrator account is available.')
      return json(await issueToken(result.rows[0]))
    }
    if (path === 'auth/me' && method === 'GET') return json(publicUser(await requireRole(request, 'customer', 'owner', 'admin')))
    if (path === 'auth/logout' && method === 'POST') {
      const user = await currentUser(request)
      return json({ message: 'Logged out successfully.', email: user?.email })
    }

    if (path === 'users/me' && method === 'GET') return json(publicUser(await requireRole(request, 'customer', 'owner', 'admin')))
    if (path === 'users/me' && method === 'PATCH') {
      const user = await requireRole(request, 'customer', 'owner', 'admin')
      const allowed = ['full_name', 'phone', 'secondary_phone', 'whatsapp_phone']
      const updates = Object.keys(body).filter((key) => allowed.includes(key))
      const values: unknown[] = []
      const assignments = updates.map((key) => {
        const value = key === 'full_name'
          ? String(body[key] ?? '').trim().replace(/\s+/g, ' ')
          : ['phone', 'secondary_phone', 'whatsapp_phone'].includes(key)
            ? normalizePhone(body[key])
            : body[key] ?? null
        if (key === 'full_name' && (String(value).length < 2 || String(value).length > 120)) {
          throw new ApiError(422, 'Full name must be between 2 and 120 characters long.')
        }
        values.push(value)
        return `${key} = $${values.length}`
      })
      const phoneValue = updates.includes('phone')
        ? normalizePhone(body.phone)
        : user.phone
      if (user.role === 'owner' && !phoneValue) throw new ApiError(422, 'Property owners must provide a mobile number.')
      const whatsappValue = updates.includes('whatsapp_phone')
        ? normalizePhone(body.whatsapp_phone)
        : user.whatsapp_phone
      if (whatsappValue && !phoneValue) throw new ApiError(422, 'A WhatsApp number can only be provided with a mobile number.')
      if (!assignments.length) return json(publicUser(user))
      values.push(user.id)
      const result = await pool.query<UserRecord>(
        `UPDATE users SET ${assignments.join(', ')}, updated_at = NOW() WHERE id = $${values.length}
         RETURNING id, full_name, email, phone, secondary_phone, whatsapp_phone,
           role, is_active, is_verified, created_at, updated_at`,
        values,
      )
      return json(result.rows[0])
    }
    if (path === 'users/customer-portal' && method === 'GET') {
      const user = await requireRole(request, 'customer')
      return json({ message: `Welcome to the customer portal, ${user.full_name}.`, role: user.role })
    }
    if (path === 'users/owner-portal' && method === 'GET') {
      const user = await requireRole(request, 'owner', 'admin')
      return json({ message: `Welcome to the property owner portal, ${user.full_name}.`, role: user.role })
    }

    if (path === 'properties' && method === 'GET') {
      return json(await listProperties(request, undefined, 50))
    }
    if (path === 'search/properties' && method === 'GET') return json(await listProperties(request))
    if (path === 'search/filters' && method === 'GET') {
      const result = await pool.query(
        `SELECT
          COALESCE((SELECT json_agg(town ORDER BY town) FROM (SELECT DISTINCT town FROM properties WHERE status IN ('approved','pending')) t), '[]') AS towns,
          COALESCE((SELECT json_agg(district ORDER BY district) FROM (SELECT DISTINCT district FROM properties WHERE status IN ('approved','pending')) d), '[]') AS districts,
          COALESCE((SELECT json_object_agg(district, towns) FROM (
            SELECT district, json_agg(town ORDER BY town) AS towns
            FROM (SELECT DISTINCT district, town FROM properties WHERE status IN ('approved','pending')) x
            GROUP BY district
          ) grouped), '{}') AS towns_by_district,
          COALESCE((SELECT json_agg(facility ORDER BY LOWER(facility)) FROM (
            SELECT DISTINCT trim(facility) AS facility
            FROM properties, jsonb_array_elements_text(facilities) facility
            WHERE status IN ('approved','pending') AND trim(facility) <> ''
          ) f), '[]') AS facilities,
          (SELECT MIN(monthly_rent) FROM properties WHERE status IN ('approved','pending')) AS min_rent,
          (SELECT MAX(monthly_rent) FROM properties WHERE status IN ('approved','pending')) AS max_rent`,
      )
      return json(result.rows[0])
    }
    if (path === 'properties/mine' && method === 'GET') return json(await ownerProperties(request))
    if (path === 'properties/owner/summary' && method === 'GET') {
      const owner = await requireRole(request, 'owner')
      const result = await pool.query(
        `SELECT
          COUNT(*)::int AS total_properties,
          COUNT(*) FILTER (WHERE availability_status = 'available' AND status = 'approved')::int AS active_properties,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_approval_properties,
          COUNT(*) FILTER (WHERE NOT is_available)::int AS unavailable_properties
         FROM properties WHERE owner_id = $1`,
        [owner.id],
      )
      const counts = await pool.query(
        `SELECT COUNT(i.id)::int AS total_inquiries,
          COUNT(i.id) FILTER (WHERE i.status = 'new')::int AS unread_inquiries
         FROM inquiries i JOIN properties p ON p.id = i.property_id
         WHERE p.owner_id = $1`,
        [owner.id],
      )
      const subscriptions = await subscriptionRows('WHERE s.owner_id = $1', [owner.id])
      const latest = new Map<number, string>()
      for (const sub of subscriptions) if (!latest.has(Number(sub.property_id))) latest.set(Number(sub.property_id), String(sub.display_status))
      const summary = { trial: 0, active: 0, expired: 0, pending_payment: 0, cancelled: 0, standard_monthly_price_lkr: '200.00', free_trial_months: 3 }
      for (const status of latest.values()) {
        if (status === 'trial') summary.trial += 1
        else if (status === 'active') summary.active += 1
        else if (status === 'expired') summary.expired += 1
        else if (status === 'pending_payment') summary.pending_payment += 1
        else if (status === 'cancelled') summary.cancelled += 1
      }
      return json({ ...result.rows[0], ...counts.rows[0], subscription_summary: summary })
    }
    if (path === 'properties' && method === 'POST') return json(await createProperty(request, body), 201)

    if (parts[0] === 'properties' && /^\d+$/.test(parts[1] ?? '')) {
      const propertyId = idFrom(parts[1], 'property_id')
      if (parts.length === 2 && method === 'GET') return json(await getProperty(propertyId))
      if (parts.length === 2 && (method === 'PATCH' || method === 'PUT')) return json(await updateProperty(request, propertyId, body))
      if (parts.length === 2 && method === 'DELETE') {
        const { property } = await assertPropertyOwner(request, propertyId)
        const assets = await pool.query('SELECT public_id FROM property_images WHERE property_id = $1 AND public_id IS NOT NULL', [property.id])
        await pool.query('DELETE FROM properties WHERE id = $1', [propertyId])
        const configured = process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET
        if (configured) {
          cloudinary.config({
            cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
            api_key: process.env.CLOUDINARY_API_KEY,
            api_secret: process.env.CLOUDINARY_API_SECRET,
          })
          await Promise.all(assets.rows.map(async (asset) => {
            try {
              await cloudinary.uploader.destroy(asset.public_id, { resource_type: 'image', invalidate: true })
            } catch (error) {
              console.error('Cloudinary asset cleanup failed after property deletion.', error)
            }
          }))
        }
        return noContent()
      }
      if (parts.length === 3 && parts[2] === 'availability' && method === 'PATCH') {
        const available = body.is_available
        const availabilityStatus =
          typeof body.availability_status === 'string'
            ? body.availability_status
            : null
        if (typeof available !== 'boolean' && !['available', 'pre_booked', 'not_available'].includes(availabilityStatus || '')) {
          throw new ApiError(422, 'Provide is_available or a valid availability_status.')
        }
        const { property } = await assertPropertyOwner(request, propertyId)
        const status = ['available', 'pre_booked', 'not_available'].includes(availabilityStatus || '')
          ? availabilityStatus
          : (available ? 'available' : 'not_available')
        await pool.query(
          `UPDATE properties SET availability_status = $1,
           is_available = $2, updated_at = NOW() WHERE id = $3`,
          [status, status === 'available', property.id],
        )
        return json(await getProperty(property.id))
      }
      if (parts.length === 3 && parts[2] === 'report' && method === 'POST') {
        const user = await requireRole(request, 'customer', 'owner', 'admin')
        await getProperty(propertyId)
        const reason = String(body.reason ?? '').trim().replace(/\s+/g, ' ')
        if (reason.length < 3 || reason.length > 150) throw new ApiError(422, 'Reason must be at least 3 characters long.')
        if (body.details !== undefined && body.details !== null && String(body.details).length > 2000) {
          throw new ApiError(422, 'Report details cannot exceed 2000 characters.')
        }
        const result = await pool.query(
          `INSERT INTO property_reports (property_id, reporter_id, reason, details)
           VALUES ($1,$2,$3,$4) RETURNING id`,
          [propertyId, user.id, reason, body.details ?? null],
        )
        return json((await reportRows('WHERE r.id = $1', [result.rows[0].id]))[0], 201)
      }
      if (parts[2] === 'contact' && parts.length === 3 && method === 'POST') {
        const user = await requireRole(request, 'customer', 'owner', 'admin')
        const prop = await pool.query(
          `SELECT p.id, p.title, p.owner_id, p.contact_methods,
             u.phone, u.whatsapp_phone
           FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = $1`,
          [propertyId],
        )
        if (!prop.rows[0]) throw new ApiError(404, `Property with ID ${propertyId} was not found.`)
        if (user?.id === prop.rows[0].owner_id) throw new ApiError(400, 'You cannot contact yourself through your own listing.')
        const contactMethod = assertStatus(body.method, ['call', 'whatsapp'], 'contact method')
        const ownerPhone = contactMethod === 'call'
          ? prop.rows[0].phone
          : prop.rows[0].whatsapp_phone
        if (!prop.rows[0].contact_methods.includes(contactMethod) || !ownerPhone) {
          throw new ApiError(422, 'The owner has not enabled that contact method.')
        }
        if (!user.phone) {
          throw new ApiError(422, 'Add a phone number to your profile so the owner can respond to your request.')
        }
        const message = `Please contact me via ${contactMethod === 'call' ? 'phone call' : 'WhatsApp'} about "${prop.rows[0].title}".`
        const inquiry = await pool.query(
          `INSERT INTO inquiries (
             property_id, sender_id, sender_name, sender_email, sender_phone,
             message, contact_method
           ) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [
            propertyId, user.id, user.full_name, user.email, user.phone,
            message, contactMethod,
          ],
        )
        return json((await inquiryRows('WHERE i.id = $1', [inquiry.rows[0].id]))[0], 201)
      }
      if (parts.length === 3 && parts[2] === 'images') {
        if (method === 'GET') {
          await getProperty(propertyId)
          const result = await pool.query(
            `SELECT id, image_url, public_id, is_primary, display_order FROM property_images
             WHERE property_id = $1 ORDER BY is_primary DESC, display_order, id`,
            [propertyId],
          )
          return json({ property_id: propertyId, images: result.rows })
        }
        if (method === 'POST') return json(await uploadImages(request, propertyId), 201)
      }
      if (parts.length === 4 && parts[2] === 'images' && parts[3] === 'reorder' && method === 'PUT') {
        await assertPropertyOwner(request, propertyId)
        const imageIds = Array.isArray(body.image_ids) ? body.image_ids.map(Number) : []
        const current = await pool.query('SELECT id FROM property_images WHERE property_id = $1', [propertyId])
        if (!imageIds.length || imageIds.length !== current.rowCount ||
            new Set(imageIds).size !== imageIds.length ||
            imageIds.some((id) => !current.rows.some((row) => row.id === id))) {
          throw new ApiError(400, 'image_ids must include every image belonging to this property exactly once.')
        }
        for (const [index, imageId] of imageIds.entries()) {
          await pool.query('UPDATE property_images SET display_order = $1, updated_at = NOW() WHERE id = $2 AND property_id = $3', [index, imageId, propertyId])
        }
        const images = await pool.query('SELECT id, image_url, public_id, is_primary, display_order FROM property_images WHERE property_id = $1 ORDER BY is_primary DESC, display_order, id', [propertyId])
        return json({ property_id: propertyId, images: images.rows })
      }
      if (parts.length === 5 && parts[2] === 'images' && /^\d+$/.test(parts[3]) && method === 'PATCH' && parts[4] === 'primary') {
        await assertPropertyOwner(request, propertyId)
        const imageId = idFrom(parts[3], 'image_id')
        const found = await pool.query('SELECT id FROM property_images WHERE id = $1 AND property_id = $2', [imageId, propertyId])
        if (!found.rowCount) throw new ApiError(404, `Image ${imageId} was not found for property ${propertyId}.`)
        await pool.query('UPDATE property_images SET is_primary = (id = $1), updated_at = NOW() WHERE property_id = $2', [imageId, propertyId])
        const images = await pool.query('SELECT id, image_url, public_id, is_primary, display_order FROM property_images WHERE property_id = $1 ORDER BY is_primary DESC, display_order, id', [propertyId])
        return json({ property_id: propertyId, images: images.rows })
      }
      if (parts.length === 4 && parts[2] === 'images' && /^\d+$/.test(parts[3]) && method === 'DELETE') {
        await assertPropertyOwner(request, propertyId)
        const imageId = idFrom(parts[3], 'image_id')
        const found = await pool.query('SELECT id, public_id, is_primary FROM property_images WHERE id = $1 AND property_id = $2', [imageId, propertyId])
        if (!found.rows[0]) throw new ApiError(404, `Image ${imageId} was not found for property ${propertyId}.`)
        if (found.rows[0].public_id && process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
          cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET })
          try {
            await cloudinary.uploader.destroy(found.rows[0].public_id, { resource_type: 'image', invalidate: true })
          } catch (error) {
            throw new ApiError(502, `Failed to delete image from Cloudinary: ${error instanceof Error ? error.message : 'Unknown error.'}`)
          }
        }
        await pool.query('DELETE FROM property_images WHERE id = $1', [imageId])
        const images = await pool.query('SELECT id, image_url, public_id, is_primary, display_order FROM property_images WHERE property_id = $1 ORDER BY is_primary DESC, display_order, id', [propertyId])
        if (found.rows[0].is_primary && images.rowCount) {
          await pool.query('UPDATE property_images SET is_primary = (id = $1) WHERE property_id = $2', [images.rows[0].id, propertyId])
        }
        for (const [index, image] of images.rows.entries()) {
          await pool.query('UPDATE property_images SET display_order = $1 WHERE id = $2', [index, image.id])
        }
        const refreshed = await pool.query('SELECT id, image_url, public_id, is_primary, display_order FROM property_images WHERE property_id = $1 ORDER BY is_primary DESC, display_order, id', [propertyId])
        return json({ property_id: propertyId, images: refreshed.rows })
      }
    }

    if (path === 'favourites' && method === 'GET') {
      const user = await requireRole(request, 'customer', 'owner', 'admin')
      return json(await favouriteRows(user.id))
    }
    if (path === 'favourites/ids' && method === 'GET') {
      const user = await requireRole(request, 'customer', 'owner', 'admin')
      const result = await pool.query('SELECT property_id FROM favourites WHERE user_id = $1', [user.id])
      return json({ property_ids: result.rows.map((row) => row.property_id) })
    }
    if (parts[0] === 'favourites' && /^\d+$/.test(parts[1] ?? '')) {
      const user = await requireRole(request, 'customer', 'owner', 'admin')
      const propertyId = idFrom(parts[1], 'property_id')
      if (method === 'POST') {
        await getProperty(propertyId)
        await pool.query('INSERT INTO favourites (user_id, property_id) VALUES ($1,$2) ON CONFLICT (user_id, property_id) DO NOTHING', [user.id, propertyId])
        const rows = await favouriteRows(user.id)
        return json(rows.find((row) => row.property_id === propertyId), 201)
      }
      if (method === 'DELETE') {
        await pool.query('DELETE FROM favourites WHERE user_id = $1 AND property_id = $2', [user.id, propertyId])
        return noContent()
      }
    }

    if (path === 'inquiries' && method === 'POST') {
      const user = await requireRole(request, 'customer', 'owner', 'admin')
      const propertyId = idFrom(String(body.property_id ?? ''), 'property_id')
      const prop = await getProperty(propertyId)
      if (prop.owner_id === user.id) throw new ApiError(400, 'You cannot send an inquiry to your own property listing.')
      const phone = normalizePhone(body.sender_phone) ?? user.phone
      const message = String(body.message ?? '').trim()
      if (!phone) throw new ApiError(422, 'Please provide a contact phone number so the owner can reach you.')
      if (message.length < 5 || message.length > 2000) throw new ApiError(422, 'Inquiry message must be at least 5 characters long.')
      const senderName = String(body.sender_name ?? user.full_name).trim()
      const senderEmail = String(body.sender_email ?? user.email).trim().toLowerCase()
      if (senderName.length < 2 || senderName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
        throw new ApiError(422, 'Please provide a valid sender name and email address.')
      }
      const result = await pool.query(
        `INSERT INTO inquiries (property_id, sender_id, sender_name, sender_email, sender_phone, message)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [propertyId, user.id, senderName, senderEmail, phone, message],
      )
      return json((await inquiryRows('WHERE i.id = $1', [result.rows[0].id]))[0], 201)
    }
    if (path === 'inquiries/mine' && method === 'GET') {
      const user = await requireRole(request, 'customer', 'owner', 'admin')
      return json(await inquiryRows('WHERE i.sender_id = $1', [user.id]))
    }
    if (path === 'inquiries/received' && method === 'GET') {
      const owner = await requireRole(request, 'owner')
      return json(await inquiryRows('JOIN properties p ON p.id = i.property_id WHERE p.owner_id = $1', [owner.id]))
    }
    if (parts[0] === 'inquiries' && /^\d+$/.test(parts[1] ?? '') && parts[2] === 'status' && method === 'PATCH') {
      const owner = await requireRole(request, 'owner')
      const inquiryId = idFrom(parts[1], 'inquiry_id')
      const nextStatus = assertStatus(body.status, ['new', 'read', 'replied', 'archived'], 'inquiry status')
      const existing = await pool.query(
        `SELECT i.property_id, p.owner_id FROM inquiries i JOIN properties p ON p.id = i.property_id
         WHERE i.id = $1`,
        [inquiryId],
      )
      if (!existing.rows[0]) throw new ApiError(404, `Inquiry ${inquiryId} was not found.`)
      if (existing.rows[0].owner_id !== owner.id) throw new ApiError(403, 'You can only manage inquiries for your own property listings.')
      await pool.query('UPDATE inquiries SET status = $1, updated_at = NOW() WHERE id = $2', [nextStatus, inquiryId])
      return json((await inquiryRows('WHERE i.id = $1', [inquiryId]))[0])
    }

    if (path === 'subscriptions/mine' && method === 'GET') {
      const owner = await requireRole(request, 'owner')
      const rows = await subscriptionRows('WHERE s.owner_id = $1', [owner.id])
      const latest = new Map<number, string>()
      for (const row of rows) if (!latest.has(Number(row.property_id))) latest.set(Number(row.property_id), String(row.display_status))
      const summary = { trial: 0, active: 0, expired: 0, pending_payment: 0, cancelled: 0, standard_monthly_price_lkr: '200.00', free_trial_months: 3 }
      for (const status of latest.values()) {
        if (status === 'trial') summary.trial += 1
        else if (status === 'active') summary.active += 1
        else if (status === 'expired') summary.expired += 1
        else if (status === 'pending_payment') summary.pending_payment += 1
        else if (status === 'cancelled') summary.cancelled += 1
      }
      return json(summary)
    }
    if (path === 'subscriptions/history' && method === 'GET') {
      const owner = await requireRole(request, 'owner')
      return json(await subscriptionRows('WHERE s.owner_id = $1', [owner.id]))
    }
    if (path === 'subscriptions/renew' && method === 'POST') {
      const owner = await requireRole(request, 'owner')
      const propertyId = idFrom(String(body.property_id ?? ''), 'property_id')
      const months = Number(body.months ?? 1)
      if (!Number.isInteger(months) || months < 1 || months > 24) throw new ApiError(422, 'months must be between 1 and 24.')
      const paymentProvider = String(body.payment_provider ?? 'manual_pending')
      if (paymentProvider.length > 60) throw new ApiError(422, 'payment_provider cannot exceed 60 characters.')
      await assertPropertyOwner(request, propertyId)
      const active = await pool.query(
        `SELECT ends_at FROM subscriptions WHERE property_id = $1 AND status = 'active'
         AND ends_at >= NOW() ORDER BY ends_at DESC LIMIT 1`,
        [propertyId],
      )
      const startsAt = active.rows[0]?.ends_at ?? new Date()
      const endsAt = new Date(new Date(startsAt).getTime() + months * 30 * 24 * 60 * 60 * 1000)
      const total = 200 * months
      const inserted = await pool.query(
        `INSERT INTO subscriptions (owner_id, property_id, plan_type, status, amount_lkr,
          payment_provider, starts_at, ends_at)
         VALUES ($1,$2,'standard','pending_payment',$3,$4,$5,$6) RETURNING id`,
        [owner.id, propertyId, total, paymentProvider, startsAt, endsAt],
      )
      const subscription = (await subscriptionRows('WHERE s.id = $1', [inserted.rows[0].id]))[0]
      return json({
        subscription,
        monthly_price_lkr: '200.00',
        total_amount_lkr: total.toFixed(2),
        currency: 'LKR',
        payment_gateway_ready: false,
        checkout_url: null,
        message: `Renewal recorded as pending payment (LKR ${total.toFixed(2)}) for ${owner.email}. Payment gateway integration is deferred until provider credentials are configured; an administrator can confirm activation once payment is received.`,
      }, 201)
    }
    if (parts[0] === 'subscriptions' && /^\d+$/.test(parts[1] ?? '') && parts[2] === 'cancel' && method === 'POST') {
      const owner = await requireRole(request, 'owner')
      const subscriptionId = idFrom(parts[1], 'subscription_id')
      const existing = await pool.query('SELECT * FROM subscriptions WHERE id = $1', [subscriptionId])
      if (!existing.rows[0]) throw new ApiError(404, `Subscription ${subscriptionId} was not found.`)
      if (existing.rows[0].owner_id !== owner.id) throw new ApiError(403, 'You can only manage subscriptions for your own properties.')
      if (existing.rows[0].status === 'expired') throw new ApiError(400, 'Expired subscriptions cannot be cancelled.')
      await pool.query("UPDATE subscriptions SET status = 'cancelled', updated_at = NOW() WHERE id = $1", [subscriptionId])
      return json((await subscriptionRows('WHERE s.id = $1', [subscriptionId]))[0])
    }

    if (path === 'admin/overview' && method === 'GET') {
      const admin = await requireRole(request, 'admin')
      return json({ message: `Admin console ready for ${admin.full_name}.`, role: admin.role })
    }
    if (path === 'admin/users' && method === 'GET') {
      await requireRole(request, 'admin')
      const result = await pool.query(
        `SELECT id, full_name, email, phone, secondary_phone, whatsapp_phone, role,
          is_active, is_verified, created_at, updated_at FROM users ORDER BY id DESC`,
      )
      return json(result.rows)
    }
    if (path === 'admin/users' && method === 'POST') {
      await requireRole(request, 'admin')
      return json(await adminCreateUser(body), 201)
    }
    if (parts[0] === 'admin' && parts[1] === 'users' && /^\d+$/.test(parts[2] ?? '') && method === 'PATCH') {
      const admin = await requireRole(request, 'admin')
      const userId = idFrom(parts[2], 'user_id')
      const current = await pool.query<UserRecord>('SELECT * FROM users WHERE id = $1', [userId])
      const target = current.rows[0]
      if (!target) throw new ApiError(404, `User ${userId} was not found.`)
      if (target.id === admin.id && body.is_active === false) throw new ApiError(400, 'You cannot deactivate your own administrator account.')
      if (Object.hasOwn(body, 'role')) assertStatus(body.role, ['customer', 'owner', 'admin'], 'role')
      if (Object.hasOwn(body, 'is_active') && typeof body.is_active !== 'boolean') throw new ApiError(422, 'is_active must be a boolean.')
      if (Object.hasOwn(body, 'is_verified') && typeof body.is_verified !== 'boolean') throw new ApiError(422, 'is_verified must be a boolean.')
      if (target.id === admin.id && body.role !== undefined && body.role !== 'admin') throw new ApiError(400, 'You cannot change your own administrator role.')
      const nextRole = body.role ?? target.role
      const nextPhone = Object.hasOwn(body, 'phone') ? normalizePhone(body.phone) : target.phone
      const nextWhatsapp = Object.hasOwn(body, 'whatsapp_phone') ? normalizePhone(body.whatsapp_phone) : target.whatsapp_phone
      if (nextRole === 'owner' && !nextPhone) throw new ApiError(422, 'Property owners must provide a mobile number.')
      if (nextWhatsapp && !nextPhone) throw new ApiError(422, 'A WhatsApp number can only be provided with a mobile number.')
      const updates = ['full_name', 'email', 'phone', 'secondary_phone', 'whatsapp_phone', 'role', 'is_active', 'is_verified']
        .filter((key) => Object.hasOwn(body, key))
      if (!updates.length) return json(publicUser(target))
      if (Object.hasOwn(body, 'email')) {
        const duplicate = await pool.query('SELECT id FROM users WHERE email = $1 AND id <> $2', [String(body.email).toLowerCase(), userId])
        if (duplicate.rowCount) throw new ApiError(409, 'An account with this email address already exists.')
      }
      const nextActive = body.is_active ?? target.is_active
      if (target.role === 'admin' && (nextRole !== 'admin' || !nextActive)) {
        const activeAdmins = await pool.query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'admin' AND is_active")
        if (activeAdmins.rows[0].count <= 1) throw new ApiError(400, 'The last active administrator cannot be deactivated or demoted.')
      }
      const values = updates.map((key) => {
        if (key === 'email') {
          const email = String(body[key]).trim().toLowerCase()
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(422, 'Please provide a valid email address.')
          return email
        }
        if (key === 'full_name') {
          const name = String(body[key] ?? '').trim().replace(/\s+/g, ' ')
          if (name.length < 2 || name.length > 120) throw new ApiError(422, 'Full name must be between 2 and 120 characters long.')
          return name
        }
        if (['phone', 'secondary_phone', 'whatsapp_phone'].includes(key)) return normalizePhone(body[key])
        return body[key]
      })
      values.push(userId)
      const result = await pool.query<UserRecord>(
        `UPDATE users SET ${updates.map((key, index) => `${key} = $${index + 1}`).join(', ')},
         updated_at = NOW() WHERE id = $${values.length}
         RETURNING id, full_name, email, phone, secondary_phone, whatsapp_phone,
           role, is_active, is_verified, created_at, updated_at`,
        values,
      )
      return json(result.rows[0])
    }
    if (path === 'admin/stats' && method === 'GET') {
      await requireRole(request, 'admin')
      const result = await pool.query(
        `SELECT
          (SELECT COUNT(*)::int FROM users) AS total_users,
          (SELECT COUNT(*)::int FROM users WHERE role = 'customer') AS total_customers,
          (SELECT COUNT(*)::int FROM users WHERE role = 'owner') AS total_owners,
          (SELECT COUNT(*)::int FROM users WHERE role = 'admin') AS total_admins,
          (SELECT COUNT(*)::int FROM properties) AS total_properties,
          (SELECT COUNT(*)::int FROM properties WHERE status = 'pending') AS pending_properties,
          (SELECT COUNT(*)::int FROM properties WHERE status = 'approved') AS approved_properties,
          (SELECT COUNT(*)::int FROM properties WHERE status = 'rejected') AS rejected_properties,
          (SELECT COUNT(*)::int FROM property_reports WHERE status = 'open') AS open_reports,
          (SELECT COUNT(*)::int FROM inquiries) AS total_inquiries,
          (SELECT COUNT(*)::int FROM subscriptions WHERE plan_type = 'free_trial' AND status = 'active' AND ends_at >= NOW()) AS trial_subscriptions,
          (SELECT COUNT(*)::int FROM subscriptions WHERE plan_type <> 'free_trial' AND status = 'active' AND ends_at >= NOW()) AS active_subscriptions,
          (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'expired' OR (status = 'active' AND ends_at < NOW())) AS expired_subscriptions,
          (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'pending_payment') AS pending_payment_subscriptions,
          (SELECT COALESCE(SUM(amount_lkr), 0) FROM subscriptions WHERE status = 'active' AND ends_at >= NOW() AND plan_type <> 'free_trial') AS total_subscription_revenue_lkr`,
      )
      return json(result.rows[0])
    }
    if (path === 'admin/properties' && method === 'GET') {
      await requireRole(request, 'admin')
      const status = request.nextUrl.searchParams.get('status')
      if (status) assertStatus(status, ['pending', 'approved', 'rejected', 'archived'], 'property status')
      const values = status ? [status] : []
      const result = await pool.query(
        `${propertyProjection} FROM properties p JOIN users u ON u.id = p.owner_id
         ${status ? 'WHERE p.status = $1' : ''}
         ORDER BY p.created_at DESC, p.id DESC`,
        values,
      )
      return json(result.rows)
    }
    if (parts[0] === 'admin' && parts[1] === 'properties' && /^\d+$/.test(parts[2] ?? '') && parts[3] === 'moderate' && method === 'PATCH') {
      await requireRole(request, 'admin')
      const propertyId = idFrom(parts[2], 'property_id')
      const status = assertStatus(body.status, ['pending', 'approved', 'rejected', 'archived'], 'property status')
      await getProperty(propertyId)
      await pool.query('UPDATE properties SET status = $1, updated_at = NOW() WHERE id = $2', [status, propertyId])
      return json(await getProperty(propertyId))
    }
    if (parts[0] === 'admin' && parts[1] === 'properties' && /^\d+$/.test(parts[2] ?? '') && parts[3] === 'availability' && method === 'PATCH') {
      await requireRole(request, 'admin')
      const propertyId = idFrom(parts[2], 'property_id')
      const availabilityStatus =
        typeof body.availability_status === 'string'
          ? body.availability_status
          : null
      if (typeof body.is_available !== 'boolean' && !['available', 'pre_booked', 'not_available'].includes(availabilityStatus || '')) {
        throw new ApiError(422, 'Provide is_available or a valid availability_status.')
      }
      const status = ['available', 'pre_booked', 'not_available'].includes(availabilityStatus || '')
        ? availabilityStatus
        : (body.is_available ? 'available' : 'not_available')
      await getProperty(propertyId)
      await pool.query(
        `UPDATE properties SET availability_status = $1,
         is_available = $2, updated_at = NOW() WHERE id = $3`,
        [status, status === 'available', propertyId],
      )
      return json(await getProperty(propertyId))
    }
    if (path === 'admin/reports' && method === 'GET') {
      await requireRole(request, 'admin')
      const status = request.nextUrl.searchParams.get('status')
      if (status) assertStatus(status, ['open', 'reviewed', 'resolved', 'dismissed'], 'report status')
      return json(await reportRows(status ? 'WHERE r.status = $1' : '', status ? [status] : []))
    }
    if (parts[0] === 'admin' && parts[1] === 'reports' && /^\d+$/.test(parts[2] ?? '') && method === 'PATCH') {
      await requireRole(request, 'admin')
      const reportId = idFrom(parts[2], 'report_id')
      const status = assertStatus(body.status, ['open', 'reviewed', 'resolved', 'dismissed'], 'report status')
      const existing = await pool.query('SELECT id FROM property_reports WHERE id = $1', [reportId])
      if (!existing.rowCount) throw new ApiError(404, `Report ${reportId} was not found.`)
      if (body.admin_notes !== undefined && body.admin_notes !== null && String(body.admin_notes).length > 2000) {
        throw new ApiError(422, 'Admin notes cannot exceed 2000 characters.')
      }
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query('UPDATE property_reports SET status = $1, admin_notes = COALESCE($2, admin_notes), updated_at = NOW() WHERE id = $3', [status, body.admin_notes === undefined ? null : String(body.admin_notes).trim() || null, reportId])
        if (body.property_status !== undefined) {
          const propertyStatus = assertStatus(body.property_status, ['pending', 'approved', 'rejected', 'archived'], 'property status')
          await client.query('UPDATE properties SET status = $1, updated_at = NOW() WHERE id = (SELECT property_id FROM property_reports WHERE id = $2)', [propertyStatus, reportId])
        }
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
      return json((await reportRows('WHERE r.id = $1', [reportId]))[0])
    }
    if (path === 'admin/subscriptions' && method === 'GET') {
      await requireRole(request, 'admin')
      const status = request.nextUrl.searchParams.get('status')
      if (status) assertStatus(status, ['active', 'expired', 'cancelled', 'pending_payment'], 'subscription status')
      return json(await subscriptionRows(status ? 'WHERE s.status = $1' : '', status ? [status] : []))
    }
    if (parts[0] === 'admin' && parts[1] === 'subscriptions' && /^\d+$/.test(parts[2] ?? '') && parts[3] === 'status' && method === 'PATCH') {
      await requireRole(request, 'admin')
      const subscriptionId = idFrom(parts[2], 'subscription_id')
      const status = assertStatus(body.status, ['active', 'expired', 'cancelled', 'pending_payment'], 'subscription status')
      const existing = await pool.query('SELECT id FROM subscriptions WHERE id = $1', [subscriptionId])
      if (!existing.rowCount) throw new ApiError(404, `Subscription ${subscriptionId} was not found.`)
      if (body.payment_reference !== undefined && body.payment_reference !== null && String(body.payment_reference).length > 120) {
        throw new ApiError(422, 'payment_reference cannot exceed 120 characters.')
      }
      await pool.query(
        'UPDATE subscriptions SET status = $1, payment_reference = COALESCE($2, payment_reference), updated_at = NOW() WHERE id = $3',
        [status, body.payment_reference === undefined ? null : String(body.payment_reference).trim() || null, subscriptionId],
      )
      return json((await subscriptionRows('WHERE s.id = $1', [subscriptionId]))[0])
    }

    if (path === 'locations/landmarks' && method === 'GET') return json(await listLandmarks(request))
    if (path === 'locations/landmarks' && method === 'POST') {
      await requireRole(request, 'admin')
      const name = String(body.name ?? '').trim()
      const district = String(body.district ?? '').trim()
      const town = body.town === undefined || body.town === null ? null : String(body.town).trim().replace(/\s+/g, ' ')
      const latitude = Number(body.latitude)
      const longitude = Number(body.longitude)
      const category = assertStatus(body.category, ['university', 'school', 'hospital', 'workplace', 'railway_station', 'bus_terminal', 'transport_hub', 'other'], 'landmark category')
      if (name.length < 2 || name.length > 200 || district.length < 2 ||
          district.length > 100 || (town !== null && town.length > 100) ||
          !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
          !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new ApiError(422, 'Please provide valid landmark details.')
      }
      const result = await pool.query(
        `INSERT INTO landmarks (name, category, district, town, latitude, longitude, location)
         VALUES ($1,$2,$3,$4,$5,$6,ST_SetSRID(ST_MakePoint($6,$5),4326))
         RETURNING id, name, category, district, town, latitude, longitude, created_at, updated_at`,
        [name.replace(/\s+/g, ' '), category, district.replace(/\s+/g, ' '), town || null, latitude, longitude],
      )
      return json(result.rows[0], 201)
    }
    if (path === 'locations/nearby-properties' && method === 'GET') {
      return json(await listProperties(request, undefined, 50))
    }
    if (path === 'locations/route' && method === 'GET') {
      const params = request.nextUrl.searchParams
      const originLat = Number(params.get('origin_lat'))
      const originLon = Number(params.get('origin_lon'))
      const destLat = Number(params.get('dest_lat'))
      const destLon = Number(params.get('dest_lon'))
      const profile = params.get('profile') ?? 'driving'
      if (![originLat, originLon, destLat, destLon].every(Number.isFinite)) throw new ApiError(422, 'Valid route coordinates are required.')
      if (originLat < -90 || originLat > 90 || destLat < -90 || destLat > 90 ||
          originLon < -180 || originLon > 180 || destLon < -180 || destLon > 180) {
        throw new ApiError(422, 'Route coordinates are outside the valid range.')
      }
      if (!['driving', 'walking', 'cycling'].includes(profile)) throw new ApiError(422, 'Invalid route profile.')
      const distance = await pool.query(
        `SELECT ST_Distance(
          ST_SetSRID(ST_MakePoint($1,$2),4326)::geography,
          ST_SetSRID(ST_MakePoint($3,$4),4326)::geography
        ) / 1000 AS distance_km`,
        [originLon, originLat, destLon, destLat],
      )
      const routeProfile = profile === 'driving' ? 'driving' : profile === 'walking' ? 'foot' : 'bike'
      const url = `https://router.project-osrm.org/route/v1/${routeProfile}/${originLon},${originLat};${destLon},${destLat}?overview=full&geometries=geojson`
      let route: {
        distance: number
        duration: number
        geometry: { coordinates: Array<[number, number]> }
      } | undefined
      let routeMessage: string | null = null
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
        if (!response.ok) throw new Error(`Routing service returned HTTP ${response.status}.`)
        const routeData = await response.json() as {
          code?: string
          message?: string
          routes?: Array<{ distance: number; duration: number; geometry: { coordinates: Array<[number, number]> } }>
        }
        route = routeData.routes?.[0]
        if (!route) routeMessage = 'No drivable/walkable route found between these coordinates.'
      } catch (error) {
        routeMessage = `Actual road routing unavailable right now (${error instanceof Error ? error.message : 'unknown error'}).`
      }
      return json({
        origin_latitude: originLat,
        origin_longitude: originLon,
        destination_latitude: destLat,
        destination_longitude: destLon,
        straight_line_distance_km: Math.round(Number(distance.rows[0].distance_km) * 1000) / 1000,
        straight_line_method: 'PostGIS WGS84 geodesic (ST_Distance)',
        straight_line_coordinates: [[originLat, originLon], [destLat, destLon]],
        route_available: Boolean(route),
        route_distance_km: route ? Math.round(route.distance) / 1000 : null,
        route_duration_minutes: route ? Math.round(route.duration / 6) / 10 : null,
        route_coordinates: route?.geometry.coordinates.map(([lon, lat]) => [lat, lon]) ?? [],
        route_provider: 'osrm',
        profile: routeProfile,
        message: routeMessage,
      })
    }

    throw new ApiError(404, 'API endpoint was not found.')
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ detail: error.message }, error.status)
    }
    console.error('Unhandled Nawathena API error.', error)
    return json({ detail: 'The server could not complete this request.' }, 500)
  }
}
