import { apiClient } from './api'
import type {
  AdminCreateUserPayload,
  AdminLoginPayload,
  AuthSessionResponse,
  LoginPayload,
  PublicRegistrationRole,
  RegisterPayload,
  RolePortalResponse,
  User,
  UserRole,
} from '../types/auth'

interface ApiAuthPayload {
  user: User | null
  needs_email_confirmation?: boolean
  requires_role_selection?: boolean
  available_roles?: UserRole[]
  message?: string
}

function mapAuthResponse(data: ApiAuthPayload): AuthSessionResponse {
  return {
    user: data.user ?? null,
    session: null,
    needsEmailConfirmation: Boolean(data.needs_email_confirmation),
    requiresRoleSelection: Boolean(data.requires_role_selection),
    availableRoles: data.available_roles ?? (data.user ? [data.user.role] : []),
    message: data.message,
  }
}

export const authService = {
  async register(payload: RegisterPayload): Promise<AuthSessionResponse> {
    const response = await apiClient.post<ApiAuthPayload>(
      '/api/v1/auth/register',
      payload,
    )
    return mapAuthResponse(response.data)
  },

  async verifyOtp(email: string, token: string): Promise<AuthSessionResponse> {
    const response = await apiClient.post<ApiAuthPayload>(
      '/api/v1/auth/verify-otp',
      { email, token },
    )
    return mapAuthResponse(response.data)
  },

  async resendOtp(email: string): Promise<string> {
    const response = await apiClient.post<{ message: string }>(
      '/api/v1/auth/resend-otp',
      { email },
    )
    return response.data.message
  },

  async login(payload: LoginPayload): Promise<AuthSessionResponse> {
    const response = await apiClient.post<ApiAuthPayload>(
      '/api/v1/auth/login',
      payload,
    )
    return mapAuthResponse(response.data)
  },

  async selectRole(role: PublicRegistrationRole): Promise<AuthSessionResponse> {
    const response = await apiClient.post<ApiAuthPayload>(
      '/api/v1/auth/select-role',
      { role },
    )
    return mapAuthResponse(response.data)
  },

  async adminLogin(payload: AdminLoginPayload): Promise<AuthSessionResponse> {
    const response = await apiClient.post<ApiAuthPayload>(
      '/api/v1/auth/admin/login',
      payload,
    )
    return mapAuthResponse(response.data)
  },

  async getCurrentUser(): Promise<User> {
    const response = await apiClient.get<User>('/api/v1/auth/me')
    return response.data
  },

  async logout(): Promise<void> {
    await apiClient.post('/api/v1/auth/logout')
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