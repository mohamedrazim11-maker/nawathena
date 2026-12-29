export const PROFILE_COLUMNS = 'id,auth_user_id,full_name,email,phone,secondary_phone,whatsapp_phone,role,is_active,is_verified,created_at,updated_at' as const

import type { UserRole } from '@/types/auth'
export type { UserRole }

export interface UserRecord {
  id: string
  auth_user_id: string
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

export function mapProfile(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    auth_user_id: String(row.auth_user_id ?? row.id),
    full_name: String(row.full_name),
    email: String(row.email),
    phone: (row.phone as string | null) ?? null,
    secondary_phone: (row.secondary_phone as string | null) ?? null,
    whatsapp_phone: (row.whatsapp_phone as string | null) ?? null,
    role: row.role as UserRole,
    is_active: Boolean(row.is_active),
    is_verified: Boolean(row.is_verified),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}