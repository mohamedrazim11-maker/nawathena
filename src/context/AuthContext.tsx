import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabaseBrowser } from '../lib/supabase/client'
import { authService } from '../services/authService'
import type {
  AdminLoginPayload,
  AuthSessionResponse,
  LoginPayload,
  RegisterPayload,
  User,
} from '../types/auth'
import { AuthContext } from './authContextValue'

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const supabase = supabaseBrowser()

  const loadUser = useCallback(async () => {
    try {
      setUser(await authService.getCurrentUser())
    } catch {
      setUser(null)
    }
  }, [])

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      if (data.session) {
        try {
          setUser(await authService.getCurrentUser())
        } catch {
          setUser(null)
        }
      } else {
        setUser(null)
      }
      setIsLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      if (session) {
        void authService.getCurrentUser().then(setUser).catch(() => setUser(null))
      } else {
        setUser(null)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [supabase])

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const result = await authService.login(payload)
    setUser(result.user)
    return result.user!
  }, [])

  const loginAdmin = useCallback(async (payload: AdminLoginPayload): Promise<User> => {
    const result = await authService.adminLogin(payload)
    setUser(result.user)
    return result.user!
  }, [])

  const register = useCallback(
    async (payload: RegisterPayload): Promise<AuthSessionResponse> => {
      const result = await authService.register(payload)
      if (result.user) setUser(result.user)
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
    }
  }, [])

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const nextUser = await authService.getCurrentUser()
      setUser(nextUser)
      return nextUser
    } catch {
      setUser(null)
      return null
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      loginAdmin,
      register,
      logout,
      refreshUser,
    }),
    [user, isLoading, login, loginAdmin, register, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}