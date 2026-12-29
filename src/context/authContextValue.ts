import { createContext, useContext } from 'react'
import type {
  AdminLoginPayload,
  AuthSessionResponse,
  LoginPayload,
  PublicRegistrationRole,
  RegisterPayload,
  User,
} from '../types/auth'

export interface AuthContextValue {
  user: User | null
  availableRoles: PublicRegistrationRole[]
  pendingRoleSelection: PublicRegistrationRole[]
  isAuthenticated: boolean
  isLoading: boolean
  login: (payload: LoginPayload) => Promise<AuthSessionResponse>
  selectRole: (role: PublicRegistrationRole) => Promise<User>
  loginAdmin: (payload: AdminLoginPayload) => Promise<User>
  register: (payload: RegisterPayload) => Promise<AuthSessionResponse>
  logout: () => Promise<void>
  refreshUser: () => Promise<User | null>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
