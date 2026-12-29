import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { TOKEN_STORAGE_KEY } from '../services/api'
import { authService } from '../services/authService'
import type {
  AdminLoginPayload,
  LoginPayload,
  RegisterPayload,
  User,
} from '../types/auth'
import { AuthContext } from './authContextValue'

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY),
  )
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)),
  )

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setToken(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (!storedToken) {
      setUser(null)
      setToken(null)
      setIsLoading(false)
      return null
    }

    try {
      const currentUser = await authService.getCurrentUser()
      setUser(currentUser)
      setToken(storedToken)
      return currentUser
    } catch {
      clearSession()
      return null
    } finally {
      setIsLoading(false)
    }
  }, [clearSession])

  useEffect(() => {
    const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (!storedToken) {
      return
    }

    let active = true
    authService
      .getCurrentUser()
      .then((currentUser) => {
        if (active) {
          setUser(currentUser)
          setToken(storedToken)
        }
      })
      .catch(() => {
        if (active) {
          localStorage.removeItem(TOKEN_STORAGE_KEY)
          setToken(null)
          setUser(null)
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const result = await authService.login(payload)
    localStorage.setItem(TOKEN_STORAGE_KEY, result.access_token)
    setToken(result.access_token)
    setUser(result.user)
    return result.user
  }, [])

  const loginAdmin = useCallback(async (payload: AdminLoginPayload): Promise<User> => {
    const result = await authService.adminLogin(payload)
    if (result.user.role !== 'admin') {
      throw new Error('Administrator access is required.')
    }
    localStorage.setItem(TOKEN_STORAGE_KEY, result.access_token)
    setToken(result.access_token)
    setUser(result.user)
    return result.user
  }, [])

  const register = useCallback(
    async (payload: RegisterPayload): Promise<User> => {
      const result = await authService.register(payload)
      localStorage.setItem(TOKEN_STORAGE_KEY, result.access_token)
      setToken(result.access_token)
      setUser(result.user)
      return result.user
    },
    [],
  )

  const logout = useCallback(async (): Promise<void> => {
    try {
      if (localStorage.getItem(TOKEN_STORAGE_KEY)) {
        await authService.logout()
      }
    } catch {
      // Clear local credentials even if server session already expired.
    } finally {
      clearSession()
    }
  }, [clearSession])

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(user && token),
      isLoading,
      login,
      loginAdmin,
      register,
      logout,
      refreshUser,
    }),
    [user, token, isLoading, login, loginAdmin, register, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
