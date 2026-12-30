import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AxiosError } from 'axios'
import { authService } from '../services/authService'
import type {
  AdminLoginPayload,
  AuthSessionResponse,
  LoginPayload,
  PublicRegistrationRole,
  RegisterPayload,
  User,
  UserRole,
} from '../types/auth'
import { AuthContext } from './authContextValue'

interface AuthProviderProps {
  children: ReactNode
}

function toPublicRoles(roles?: UserRole[]): PublicRegistrationRole[] {
  if (!roles) return []
  return roles.filter(
    (role): role is PublicRegistrationRole =>
      role === 'customer' || role === 'owner',
  )
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null)
  const [pendingRoleSelection, setPendingRoleSelection] = useState<
    PublicRegistrationRole[]
  >([])
  const [isLoading, setIsLoading] = useState(true)

  const syncFromMe = useCallback(async (): Promise<User | null> => {
    try {
      const nextUser = await authService.getCurrentUser()
      setUser(nextUser)
      setPendingRoleSelection([])
      return nextUser
    } catch (error) {
      if (error instanceof AxiosError && error.response?.status === 409) {
        const data = error.response.data as
          | { requires_role_selection?: boolean; available_roles?: UserRole[] }
          | undefined
        if (data?.requires_role_selection) {
          setUser(null)
          setPendingRoleSelection(toPublicRoles(data.available_roles))
          return null
        }
      }
      setUser(null)
      setPendingRoleSelection([])
      return null
    }
  }, [])

  useEffect(() => {
    let active = true
    authService
      .getCurrentUser()
      .then((nextUser) => {
        if (!active) return
        setUser(nextUser)
        setPendingRoleSelection([])
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof AxiosError && error.response?.status === 409) {
          const data = error.response.data as
            | { requires_role_selection?: boolean; available_roles?: UserRole[] }
            | undefined
          if (data?.requires_role_selection) {
            setUser(null)
            setPendingRoleSelection(toPublicRoles(data.available_roles))
            return
          }
        }
        setUser(null)
        setPendingRoleSelection([])
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(
    async (payload: LoginPayload): Promise<AuthSessionResponse> => {
      try {
        const result = await authService.login(payload)
        if (result.requiresRoleSelection) {
          setUser(null)
          setPendingRoleSelection(toPublicRoles(result.availableRoles))
          return result
        }
        setPendingRoleSelection([])
        setUser(result.user)
        return result
      } catch (err) {
        if (err instanceof AxiosError && err.response?.status === 409) {
          const data = err.response.data as {
            requires_role_selection?: boolean
            available_roles?: UserRole[]
            detail?: string
          }
          if (data?.requires_role_selection) {
            const roles = toPublicRoles(data.available_roles)
            setUser(null)
            setPendingRoleSelection(roles)
            return {
              user: null,
              session: null,
              needsEmailConfirmation: false,
              requiresRoleSelection: true,
              availableRoles: roles,
              message: data.detail,
            }
          }
        }
        throw err
      }
    },
    [],
  )

  const selectRole = useCallback(
    async (role: PublicRegistrationRole): Promise<User> => {
      const result = await authService.selectRole(role)
      if (!result.user) {
        throw new Error('Unable to activate the selected role.')
      }
      setPendingRoleSelection([])
      setUser(result.user)
      return result.user
    },
    [],
  )

  const loginAdmin = useCallback(
    async (payload: AdminLoginPayload): Promise<User> => {
      const result = await authService.adminLogin(payload)
      if (!result.user) {
        throw new Error('Invalid administrator credentials.')
      }
      setPendingRoleSelection([])
      setUser(result.user)
      return result.user
    },
    [],
  )

  const register = useCallback(
    async (payload: RegisterPayload): Promise<AuthSessionResponse> => {
      const result = await authService.register(payload)
      if (result.user) {
        setPendingRoleSelection([])
        setUser(result.user)
      }
      return result
    },
    [],
  )

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout()
    } catch {
      // Clear the local session even if the server call fails.
    } finally {
      setUser(null)
      setPendingRoleSelection([])
    }
  }, [])

  const refreshUser = useCallback(async (): Promise<User | null> => {
    return syncFromMe()
  }, [syncFromMe])

  const availableRoles = useMemo(
    () => toPublicRoles(user?.available_roles),
    [user],
  )

  const value = useMemo(
    () => ({
      user,
      availableRoles,
      pendingRoleSelection,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      selectRole,
      loginAdmin,
      register,
      logout,
      refreshUser,
    }),
    [
      user,
      availableRoles,
      pendingRoleSelection,
      isLoading,
      login,
      selectRole,
      loginAdmin,
      register,
      logout,
      refreshUser,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
