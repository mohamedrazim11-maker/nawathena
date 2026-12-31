import { useLanguage } from '../i18n/useLanguage'
import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  User as UserIcon,
} from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import type { PublicRegistrationRole, UserRole } from '../types/auth'

interface LocationState {
  from?: { pathname: string }
}

function getDefaultRouteForRole(role: UserRole): string {
  if (role === 'owner') return '/owner/dashboard'
  if (role === 'admin') return '/adminNawathen'
  return '/'
}

function resolvePostLoginRoute(role: UserRole, fromPath?: string): string {
  if (!fromPath || fromPath === '/dashboard' || fromPath === '/login' || fromPath === '/register') {
    return getDefaultRouteForRole(role)
  }
  const isOwnerOnly =
    fromPath.startsWith('/owner/') ||
    fromPath === '/my-properties' ||
    fromPath === '/properties/new' ||
    /^\/properties\/[^/]+\/edit$/.test(fromPath)
  const isCustomerOnly = fromPath.startsWith('/customer/')
  const isAdminOnly =
    fromPath.startsWith('/admin/') || fromPath === '/adminNawathen'

  if (role === 'owner' && (isCustomerOnly || isAdminOnly)) {
    return '/owner/dashboard'
  }
  if (role === 'customer' && (isOwnerOnly || isAdminOnly)) {
    return '/'
  }
  if (role === 'admin' && !isAdminOnly) {
    return '/adminNawathen'
  }
  return fromPath
}

export function LoginPage() {
  const { t } = useLanguage()
  const {
    user,
    isAuthenticated,
    pendingRoleSelection,
    login,
    selectRole,
    logout,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as LocationState | null
  const requestedPath = state?.from?.pathname

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSelectingRole, setIsSelectingRole] = useState<PublicRegistrationRole | null>(null)

  if (isAuthenticated && user) {
    return <Navigate to={resolvePostLoginRoute(user.role, requestedPath)} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedEmail || !password) {
      setError(t('Please enter both your email address and password.'))
      return
    }

    setIsSubmitting(true)
    try {
      const result = await login({ email: trimmedEmail, password })
      if (result.requiresRoleSelection) {
        return
      }
      if (result.user) {
        navigate(resolvePostLoginRoute(result.user.role, requestedPath), { replace: true })
      }
    } catch (err) {
      /* OTP redirect kept for later use:
      // An unverified account goes to the code page, where a new code can be requested.
      if (/email not confirmed/i.test(extractApiErrorMessage(err))) {
        try {
          sessionStorage.setItem('nw_otp_email', trimmedEmail)
        } catch {
          // The code page then asks for the email.
        }
        navigate('/verify-otp')
        return
      }
      */
      setError(extractApiErrorMessage(err, t('Unable to sign in. Check your credentials.')))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRoleSelect = async (role: PublicRegistrationRole) => {
    setError(null)
    setIsSelectingRole(role)
    try {
      const activeUser = await selectRole(role)
      navigate(resolvePostLoginRoute(activeUser.role, requestedPath), { replace: true })
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Unable to continue with the selected role.')))
    } finally {
      setIsSelectingRole(null)
    }
  }

  const showRoleChooser = pendingRoleSelection.length > 0

  return (
    <main className="auth-page">
      <section className="auth-shell container">
        <aside className="auth-aside">
          <span className="eyebrow">{t('Welcome back')}</span>
          <h1>{t('Sign in to Nawathena')}</h1>
          <p>
            {t(
              'Access your saved places or manage your property listings using your registered email and password.',
            )}
          </p>
          <ul className="auth-benefits">
            <li>{t('Customers: Manage saved favourites and property inquiries')}</li>
            <li>{t('Property Owners: Create listings, upload photos, track leads')}</li>
          </ul>
        </aside>

        <div className="auth-card">
          <div className="auth-card-header">
            <h2>{showRoleChooser ? t('Choose your account role') : t('Account Sign In')}</h2>
            <p>
              {showRoleChooser
                ? t('This email is registered for both roles. Select where you want to go.')
                : t('Enter your credentials to continue.')}
            </p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {showRoleChooser ? (
            <div className="auth-form">
              <div className="role-grid">
                {pendingRoleSelection.includes('customer') && (
                  <button
                    type="button"
                    className="role-option is-selected text-left"
                    disabled={isSelectingRole !== null}
                    onClick={() => handleRoleSelect('customer')}
                  >
                    <UserIcon size={20} />
                    <div>
                      <strong>{t('Customer')}</strong>
                      <span>
                        {isSelectingRole === 'customer'
                          ? t('Signing in...')
                          : t('Find boarding, rooms & homes')}
                      </span>
                    </div>
                  </button>
                )}

                {pendingRoleSelection.includes('owner') && (
                  <button
                    type="button"
                    className="role-option is-selected text-left"
                    disabled={isSelectingRole !== null}
                    onClick={() => handleRoleSelect('owner')}
                  >
                    <Building2 size={20} />
                    <div>
                      <strong>{t('Property Owner')}</strong>
                      <span>
                        {isSelectingRole === 'owner'
                          ? t('Signing in...')
                          : t('Open Owner Dashboard')}
                      </span>
                    </div>
                  </button>
                )}
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-full"
                disabled={isSelectingRole !== null}
                onClick={() => void logout()}
              >
                {t('Use a different email')}
              </button>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="field-group">
                <label htmlFor="login-email">{t('Email address')}</label>
                <div className="input-wrapper">
                  <Mail size={18} className="input-icon" aria-hidden="true" />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder={t('you@example.com')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="login-password">{t('Password')}</label>
                <div className="input-wrapper">
                  <Lock size={18} className="input-icon" aria-hidden="true" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder={t('Enter your password')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t('Hide password') : t('Show password')}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={isSubmitting}
              >
                <LogIn size={18} />
                {t(isSubmitting ? 'Signing in...' : 'Sign in')}
              </button>
            </form>
          )}

          <p className="auth-footer">
            {t('New to Nawathena?')} <Link to="/register">{t('Create an account')}</Link>
          </p>
        </div>
      </section>
    </main>
  )
}