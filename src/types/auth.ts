export type UserRole = 'customer' | 'owner' | 'admin'

export type PublicRegistrationRole = 'customer' | 'owner'

export interface User {
  id: string
  auth_user_id?: string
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
  available_roles?: UserRole[]
}

export interface AuthSessionResponse {
  user: User | null
  session?: {
    access_token?: string
    refresh_token?: string
    expires_at?: number
  } | null
  needsEmailConfirmation: boolean
  requiresRoleSelection?: boolean
  availableRoles?: UserRole[]
  message?: string
}

export interface LoginPayload {
  email: string
  password: string
  role?: PublicRegistrationRole
}

export interface AdminLoginPayload {
  email: string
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
