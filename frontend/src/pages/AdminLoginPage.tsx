import { useLanguage } from '../i18n/useLanguage'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, Eye, EyeOff, Lock, LogIn, ShieldCheck, UserRound } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'

interface LocationState {
  from?: { pathname?: string }
}

export function AdminLoginPage() {
  const { t } = useLanguage()
  const { user, isLoading: isAuthLoading, loginAdmin } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as LocationState | null
  const requestedPath = state?.from?.pathname
  const redirectTarget =
    requestedPath === '/adminNawathen' || requestedPath?.startsWith('/admin/')
      ? requestedPath
      : '/adminNawathen'

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isAuthLoading) {
    return (
      <div className="page-loading" role="status">
        <div className="spinner" aria-hidden="true" />
        <p>{t("Checking administrator session...")}</p>
      </div>
    )
  }

  if (user?.role === 'admin') {
    return <Navigate to="/adminNawathen" replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)
    try {
      await loginAdmin({ username: username.trim(), password })
      navigate(redirectTarget, { replace: true })
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Unable to sign in to the admin portal.')))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-shell container">
        <aside className="auth-aside">
          <span className="eyebrow">{t("Nawathena Administration")}</span>
          <h1>{t("Administrator sign in")}</h1>
          <p>{t("Sign in with an administrator account to manage the Nawathena platform.")}</p>
          <ul className="auth-benefits">
            <li>{t("Manage owner and customer profiles")}</li>
            <li>{t("Review property listings and reports")}</li>
            <li>{t("Monitor platform subscriptions")}</li>
          </ul>
        </aside>

        <div className="auth-card">
          <div className="auth-card-header">
            <h2><ShieldCheck size={20} />{' ' }{t("Admin Portal")}</h2>
            <p>{t("This sign-in is restricted to administrator accounts.")}</p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="field-group">
              <label htmlFor="admin-login-username">{t("Username")}</label>
              <div className="input-wrapper">
                <UserRound size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="admin-login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder={t("Enter username")}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="admin-login-password">{t("Password")}</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="admin-login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder={t("Enter administrator password")}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((previous) => !previous)}
                  aria-label={showPassword ? t('Hide password') : t('Show password')}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
              <LogIn size={18} />
              {t(isSubmitting ? 'Signing in...' : 'Sign in to admin portal')}
            </button>
          </form>

          <p className="auth-footer">
            <Link to="/">{t("Return to Nawathena")}</Link>
          </p>
        </div>
      </section>
    </main>
  )
}
