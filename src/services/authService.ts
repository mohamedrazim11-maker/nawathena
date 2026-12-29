import { supabaseBrowser } from '@/lib/supabase/client'
import { mapProfile, PROFILE_COLUMNS } from '@/lib/supabase/profile'
import { apiClient } from './api'
import type {
  AdminCreateUserPayload,
  AdminLoginPayload,
  AuthSessionResponse,
  LoginPayload,
  RegisterPayload,
  RolePortalResponse,
  User,
  UserRole,
} from '../types/auth'

async function requireProfile(userId: string): Promise<User> {
  const { data, error } = await supabaseBrowser()
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle()

  if (error) throw new Error('Unable to load your profile.')
  if (!data) throw new Error('Profile not found. Please sign in again.')
  return mapProfile(data as Record<string, unknown>)
}

function authErrorMessage(error: { message: string }, fallback: string): string {
  const message = error.message
  if (/already (registered|exists)/i.test(message)) {
    return 'An account with this email address already exists.'
  }
  return message || fallback
}

export const authService = {
  async register(payload: RegisterPayload): Promise<AuthSessionResponse> {
    const { data, error } = await supabaseBrowser().auth.signUp({
      email: payload.email,
      password: payload.password,
      options: {
        data: {
          full_name: payload.full_name,
          phone: payload.phone ?? '',
          secondary_phone: payload.secondary_phone ?? '',
          whatsapp_phone: payload.whatsapp_phone ?? '',
          role: payload.role,
        },
      },
    })

    if (error) throw new Error(authErrorMessage(error, 'Unable to create your account.'))

    if (!data.session || !data.user) {
      return {
        user: null,
        session: null,
        needsEmailConfirmation: true,
        message: 'Please check your email and follow the confirmation link before signing in.',
      }
    }

    return {
      user: await requireProfile(data.user.id),
      session: data.session,
      needsEmailConfirmation: false,
    }
  },

  async login(payload: LoginPayload): Promise<AuthSessionResponse> {
    const { data, error } = await supabaseBrowser().auth.signInWithPassword({
      email: payload.email,
      password: payload.password,
    })

    if (error) throw new Error(error.message || 'Invalid email or password.')
    if (!data.session || !data.user) throw new Error('Unable to sign in.')

    const user = await requireProfile(data.user.id)
    if (!user.is_active) {
      await supabaseBrowser().auth.signOut()
      throw new Error('This user account has been deactivated.')
    }

    return { user, session: data.session, needsEmailConfirmation: false }
  },

  async adminLogin(payload: AdminLoginPayload): Promise<AuthSessionResponse> {
    const { data, error } = await supabaseBrowser().auth.signInWithPassword({
      email: payload.email,
      password: payload.password,
    })

    if (error) throw new Error('Invalid administrator credentials.')
    if (!data.session || !data.user) throw new Error('Invalid administrator credentials.')

    const user = await requireProfile(data.user.id)
    if (user.role !== 'admin') {
      await supabaseBrowser().auth.signOut()
      throw new Error('Invalid administrator credentials.')
    }
    if (!user.is_active) {
      await supabaseBrowser().auth.signOut()
      throw new Error('This administrator account has been deactivated.')
    }

    return { user, session: data.session, needsEmailConfirmation: false }
  },

  async getCurrentUser(): Promise<User> {
    const {
      data: { user },
      error,
    } = await supabaseBrowser().auth.getUser()

    if (error || !user) throw new Error('Not authenticated.')
    return requireProfile(user.id)
  },

  async logout(): Promise<void> {
    await supabaseBrowser().auth.signOut()
  },

  async verifyRolePortal(role: UserRole): Promise<RolePortalResponse> {
    const endpointMap: Record<UserRole, string> = {
      customer: '/api/v1/users/customer-portal',
      owner: '/api/v1/users/owner-portal',
      admin: '/api/v1/admin/overview',
    }
    const response = await apiClient.get<RolePortalResponse>(endpointMap[role])
    return response.data
  },

  async listUsers(): Promise<User[]> {
    const response = await apiClient.get<User[]>('/api/v1/admin/users')
    return response.data
  },

  async createUserAsAdmin(payload: AdminCreateUserPayload): Promise<User> {
    const response = await apiClient.post<User>('/api/v1/admin/users', payload)
    return response.data
  },
}