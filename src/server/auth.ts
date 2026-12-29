import { compare, hash } from 'bcryptjs'
import { timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import type { JWTPayload } from 'jose'
import type { NextRequest } from 'next/server'
import { pool } from './db'

export interface UserRecord {
  id: number
  full_name: string
  email: string
  phone: string | null
  secondary_phone: string | null
  whatsapp_phone: string | null
  role: 'customer' | 'owner' | 'admin'
  is_active: boolean
  is_verified: boolean
  created_at: Date
  updated_at: Date
  hashed_password?: string
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function signingKey() {
  if (process.env.NODE_ENV === 'production' && !process.env.SECRET_KEY) {
    throw new Error('SECRET_KEY must be configured in production.')
  }
  return new TextEncoder().encode(
    process.env.SECRET_KEY ?? 'change-me-to-a-secure-random-secret-key',
  )
}

export function publicUser(user: UserRecord) {
  const { hashed_password: _hashedPassword, ...result } = user
  return result
}

export async function issueToken(user: UserRecord) {
  const expiresIn = Number(process.env.ACCESS_TOKEN_EXPIRE_MINUTES ?? 60) * 60
  const accessToken = await new SignJWT({ role: user.role, type: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(signingKey())

  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: expiresIn,
    user: publicUser(user),
  }
}

export async function registerUser(payload: Record<string, unknown>) {
  const email = String(payload.email ?? '').trim().toLowerCase()
  const name = String(payload.full_name ?? '').trim().replace(/\s+/g, ' ')
  const password = String(payload.password ?? '')
  const requestedRole = payload.role ?? 'customer'
  if (requestedRole === 'admin') {
    throw new ApiError(403, 'Admin accounts cannot be created via public registration.')
  }
  const role = requestedRole === 'owner' || requestedRole === 'customer' ? requestedRole : ''
  if (!name || name.length < 2 || name.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length > 128 || !role) {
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

  const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email])
  if (existing.rowCount) {
    throw new ApiError(409, 'An account with this email address already exists.')
  }

  const passwordHash = await hash(password, 12)
  const result = await pool.query<UserRecord>(
    `INSERT INTO users
      (full_name, email, phone, secondary_phone, whatsapp_phone, hashed_password, role)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, full_name, email, phone, secondary_phone, whatsapp_phone, role,
       is_active, is_verified, created_at, updated_at`,
    [
      name,
      email,
      phone,
      secondaryPhone,
      whatsappPhone,
      passwordHash,
      role,
    ],
  )
  return result.rows[0]
}

export function secureStringEquals(left: string, right: string) {
  const leftBytes = Buffer.from(left)
  const rightBytes = Buffer.from(right)
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes)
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

export async function authenticateUser(emailValue: unknown, passwordValue: unknown) {
  const email = String(emailValue ?? '').trim().toLowerCase()
  const password = String(passwordValue ?? '')
  const result = await pool.query<UserRecord>(
    'SELECT * FROM users WHERE email = $1',
    [email],
  )
  const user = result.rows[0]
  if (!user || !(await compare(password, user.hashed_password ?? ''))) {
    throw new ApiError(401, 'Invalid email or password.')
  }
  if (!user.is_active) throw new ApiError(403, 'This user account has been deactivated.')
  return user
}

export async function currentUser(request: NextRequest, optional = false) {
  const authorization = request.headers.get('authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) {
    if (optional) return null
    throw new ApiError(401, 'Could not validate authentication credentials.')
  }

  let payload: JWTPayload
  const key = signingKey()
  try {
    payload = (await jwtVerify(token, key, { algorithms: ['HS256'] })).payload
  } catch {
    throw new ApiError(401, 'Could not validate authentication credentials.')
  }
  if (payload.type !== 'access' || !payload.sub || !/^\d+$/.test(payload.sub)) {
    throw new ApiError(401, 'Could not validate authentication credentials.')
  }
  const result = await pool.query<UserRecord>(
    `SELECT id, full_name, email, phone, secondary_phone, whatsapp_phone,
      role, is_active, is_verified, created_at, updated_at
     FROM users WHERE id = $1`,
    [Number(payload.sub)],
  )
  const user = result.rows[0]
  if (!user) throw new ApiError(401, 'Could not validate authentication credentials.')
  if (!user.is_active) throw new ApiError(403, 'This user account has been deactivated.')
  return user
}

export async function requireRole(
  request: NextRequest,
  ...roles: UserRecord['role'][]
) {
  const user = await currentUser(request)
  if (!user) throw new ApiError(401, 'Could not validate authentication credentials.')
  if (!roles.includes(user.role)) {
    throw new ApiError(
      403,
      `Insufficient permissions. Required role: ${roles.join(', ')}.`,
    )
  }
  return user
}
