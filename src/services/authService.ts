import { apiClient } from './api'
import type {
  AdminCreateUserPayload,
  AdminLoginPayload,
  AuthTokenResponse,
  LoginPayload,
  RegisterPayload,
  RolePortalResponse,
  User,
  UserRole,
} from '../types/auth'

export const authService = {
  async register(payload: RegisterPayload): Promise<AuthTokenResponse> {
    const response = await apiClient.post<AuthTokenResponse>(
      '/api/v1/auth/register',
      payload,
    )
    return response.data
  },

  async login(payload: LoginPayload): Promise<AuthTokenResponse> {
    const response = await apiClient.post<AuthTokenResponse>(
      '/api/v1/auth/login',
      payload,
    )
    return response.data
  },

  async adminLogin(payload: AdminLoginPayload): Promise<AuthTokenResponse> {
    const response = await apiClient.post<AuthTokenResponse>(
      '/api/v1/auth/admin/login',
      payload,
    )
    return response.data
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
