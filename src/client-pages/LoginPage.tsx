import { useLanguage } from '../i18n/useLanguage'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, Eye, EyeOff, Lock, LogIn, Mail } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'

interface LocationState {
  from?: { pathname: string }
}

export function LoginPage() {
  const { t } = useLanguage()
  const { isAuthenticated, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as LocationState | null
  const redirectTarget = state?.from?.pathname || '/dashboard'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isAuthenticated) {
    return <Navigate to={redirectTarget} replace />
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
      await login({ email: trimmedEmail, password })
      navigate(redirectTarget, { replace: true })
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Unable to sign in. Check your credentials.')))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-shell container">
        <aside className="auth-aside">
          <span className="eyebrow">{t("Welcome back")}</span>
          <h1>{t("Sign in to Nawathena")}</h1>
          <p>{t("Access your saved places or manage your property listings using your registered email and password.")}</p>
          <ul className="auth-benefits">
            <li>{t("Customers: Manage saved favourites and property inquiries")}</li>
            <li>{t("Property Owners: Create listings, upload photos, track leads")}</li>
          </ul>
        </aside>

        <div className="auth-card">
          <div className="auth-card-header">
            <h2>{t("Account Sign In")}</h2>
            <p>{t("Enter your credentials to continue.")}</p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="field-group">
              <label htmlFor="login-email">{t("Email address")}</label>
              <div className="input-wrapper">
                <Mail size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder={t("you@example.com")}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="login-password">{t("Password")}</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder={t("Enter your password")}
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

          <p className="auth-footer">{t("New to Nawathena?")}<Link to="/register">{t('Create an account')}</Link>
          </p>
          <p className="auth-footer">{t("Administrator?")}<Link to="/adminNawathen/login">{t('Sign in to the admin portal')}</Link>
          </p>
        </div>
      </section>
    </main>
  )
}
