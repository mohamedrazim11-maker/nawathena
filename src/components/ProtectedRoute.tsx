import { useLanguage } from '../i18n/useLanguage'
import { Navigate, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../context/authContextValue'
import type { UserRole } from '../types/auth'

interface ProtectedRouteProps {
  children: ReactNode
  allowedRoles?: UserRole[]
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: ProtectedRouteProps) {
  const { t } = useLanguage()
  const { user, isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="page-loading" role="status" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <p>{t("Verifying your session...")}</p>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    const loginPath = allowedRoles?.includes('admin')
      ? '/adminNawathen/login'
      : '/login'
    return <Navigate to={loginPath} state={{ from: location }} replace />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />
  }

  return <>{children}</>
}
