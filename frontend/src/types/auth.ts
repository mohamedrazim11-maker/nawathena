export type UserRole = 'customer' | 'owner' | 'admin'

export type PublicRegistrationRole = 'customer' | 'owner'

export interface User {
  id: number
  full_name: string
  email: string
  phone: string | null
  secondary_phone: string | null
  whatsapp_phone: string | null
  role: UserRole
  is_active: boolean
  is_verified: boolean
  created_at: string
  updated_at: string
}

export interface AuthTokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  user: User
}

export interface LoginPayload {
  email: string
  password: string
}

export interface AdminLoginPayload {
  username: string
  password: string
}

export interface RegisterPayload {
  full_name: string
  email: string
  phone?: string | null
  secondary_phone?: string | null
  whatsapp_phone?: string | null
  password: string
  role: PublicRegistrationRole
}

export interface AdminCreateUserPayload {
  full_name: string
  email: string
  phone?: string | null
  secondary_phone?: string | null
  whatsapp_phone?: string | null
  password: string
  role: UserRole
  is_verified?: boolean
  is_active?: boolean
}

export interface RolePortalResponse {
  message: string
  role: UserRole
}
