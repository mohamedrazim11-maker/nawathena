import { useLanguage } from '../i18n/useLanguage'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  User as UserIcon,
  UserPlus,
} from 'lucide-react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import type { PublicRegistrationRole } from '../types/auth'

export function RegisterPage() {
  const { t } = useLanguage()
  const { user, availableRoles, isAuthenticated, register } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const roleParam = searchParams.get('role')
  const initialRole: PublicRegistrationRole =
    roleParam === 'owner' ? 'owner' : 'customer'
  const isAddingSecondRole = Boolean(
    isAuthenticated &&
      user &&
      (roleParam === 'owner' || roleParam === 'customer') &&
      !availableRoles.includes(roleParam),
  )

  const [role, setRole] = useState<PublicRegistrationRole>(initialRole)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [secondaryPhone, setSecondaryPhone] = useState('')
  const [whatsappPhone, setWhatsappPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const passwordChecks = useMemo(
    () => ({
      length: password.length >= 8,
      upper: /[A-Z]/.test(password),
      lower: /[a-z]/.test(password),
      digit: /[0-9]/.test(password),
    }),
    [password],
  )

  const isPasswordStrong = Object.values(passwordChecks).every(Boolean)

  if (isAuthenticated && user && !isAddingSecondRole) {
    const dest =
      user.role === 'owner'
        ? '/owner/dashboard'
        : user.role === 'admin'
          ? '/adminNawathen'
          : '/customer/dashboard'
    return <Navigate to={dest} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setNotice(null)

    const trimmedName = fullName.trim()
    const trimmedEmail = email.trim().toLowerCase()
    const trimmedPhone = phone.trim()

    if (trimmedName.length < 2) {
      setError(t('Full name must be at least 2 characters long.'))
      return
    }
    if (!trimmedEmail) {
      setError(t('Please enter a valid email address.'))
      return
    }
    if (role === 'owner' && !trimmedPhone) {
      setError(t('Property owners must provide a mobile number.'))
      return
    }
    if (role === 'owner' && whatsappPhone.trim() && !trimmedPhone) {
      setError(t('A mobile number is required when providing a WhatsApp number.'))
      return
    }
    if (!isPasswordStrong) {
      setError(
        t('Password must be at least 8 characters and include uppercase, lowercase, and a number.'),
      )
      return
    }
    if (password !== confirmPassword) {
      setError(t('Passwords do not match.'))
      return
    }

    setIsSubmitting(true)
    try {
      const result = await register({
        full_name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone || null,
        secondary_phone: role === 'owner' ? secondaryPhone.trim() || null : null,
        whatsapp_phone: role === 'owner' ? whatsappPhone.trim() || null : null,
        password,
        role,
      })

      if (result.needsEmailConfirmation) {
        setNotice(result.message ?? 'Please check your email to confirm your account.')
        return
      }

      const nextRoute =
        (result.user?.role ?? role) === 'owner'
          ? '/owner/dashboard'
          : '/customer/dashboard'
      navigate(nextRoute, { replace: true })
    } catch (err) {
      setError(
        extractApiErrorMessage(err, t('Unable to create your account. Please try again.')),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-shell container">
        <aside className="auth-aside">
          <span className="eyebrow">{t("Join Nawathena")}</span>
          <h1>{t("Create your account")}</h1>
          <p>{t("Choose whether you are looking for accommodation across Sri Lanka or advertising a property listing.")}</p>

          <div className="aside-note">
            <strong>{t("Role-based security")}</strong>
            <p>{t("Public sign-up supports")} <strong>{t('Customer')}</strong> {t('and')}{' '}
              <strong>{t("Property Owner")}</strong> {t('accounts. Each email and mobile number can only be registered once per role, and the same email can hold both Customer and Property Owner accounts using the same password.')}
            </p>
          </div>
        </aside>

        <div className="auth-card">
          <div className="auth-card-header">
            <h2>{t("Register")}</h2>
            <p>{t("Select your account type and fill in your details.")}</p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} />
              <span>{notice}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <fieldset className="role-selector">
              <legend>{t("I want to register as")}</legend>
              <div className="role-grid">
                <label
                  className={`role-option ${role === 'customer' ? 'is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="role"
                    value="customer"
                    checked={role === 'customer'}
                    onChange={() => setRole('customer')}
                  />
                  <UserIcon size={20} />
                  <div>
                    <strong>{t("Customer")}</strong>
                    <span>{t("Find boarding, rooms & homes")}</span>
                  </div>
                </label>

                <label
                  className={`role-option ${role === 'owner' ? 'is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="role"
                    value="owner"
                    checked={role === 'owner'}
                    onChange={() => setRole('owner')}
                  />
                  <Building2 size={20} />
                  <div>
                    <strong>{t("Property Owner")}</strong>
                    <span>{t("List & manage properties")}</span>
                  </div>
                </label>
              </div>
            </fieldset>

            <div className="field-group">
              <label htmlFor="register-name">{t("Full name")}</label>
              <div className="input-wrapper">
                <UserIcon size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="register-name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  placeholder={t("Kasun Perera")}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="register-email">{t("Email address")}</label>
                <div className="input-wrapper">
                  <Mail size={18} className="input-icon" aria-hidden="true" />
                  <input
                    id="register-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder={t("kasun@example.com")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="register-phone">
                  {role === 'owner' ? t('Mobile number') : t('Phone (optional)')}
                </label>
                <div className="input-wrapper">
                  <Phone size={18} className="input-icon" aria-hidden="true" />
                  <input
                    id="register-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder={t("+94 77 123 4567")}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required={role === 'owner'}
                  />
                </div>
              </div>
            </div>

            {role === 'owner' && (
              <div className="owner-contact-row">
                <div className="field-group">
                  <label htmlFor="register-secondary-phone">{t("Secondary number (optional)")}</label>
                  <div className="input-wrapper">
                    <Phone size={18} className="input-icon" aria-hidden="true" />
                    <input
                      id="register-secondary-phone"
                      name="secondary_phone"
                      type="tel"
                      placeholder={t("+94 77 987 6543")}
                      value={secondaryPhone}
                      onChange={(e) => setSecondaryPhone(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-group">
                  <label htmlFor="register-whatsapp-phone">{t("WhatsApp number (optional)")}</label>
                  <div className="input-wrapper">
                    <Phone size={18} className="input-icon" aria-hidden="true" />
                    <input
                      id="register-whatsapp-phone"
                      name="whatsapp_phone"
                      type="tel"
                      placeholder={t("+94 77 123 4567")}
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      disabled={!phone.trim()}
                    />
                  </div>
                  {!phone.trim() && (
                    <span className="field-hint">{t("Enter a mobile number first to add WhatsApp.")}</span>
                  )}
                </div>
              </div>
            )}

            <div className="field-group">
              <label htmlFor="register-password">{t("Password")}</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="register-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t("Create a strong password")}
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
              <ul className="password-checklist" aria-label={t("Password requirements")}>
                <li className={passwordChecks.length ? 'is-met' : ''}>
                  <CheckCircle2 size={14} />{t("At least 8 characters")}</li>
                <li className={passwordChecks.upper ? 'is-met' : ''}>
                  <CheckCircle2 size={14} />{t("One uppercase letter")}</li>
                <li className={passwordChecks.lower ? 'is-met' : ''}>
                  <CheckCircle2 size={14} />{t("One lowercase letter")}</li>
                <li className={passwordChecks.digit ? 'is-met' : ''}>
                  <CheckCircle2 size={14} />{t("One number")}</li>
              </ul>
            </div>

            <div className="field-group">
              <label htmlFor="register-confirm-password">{t("Confirm password")}</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="register-confirm-password"
                  name="confirm_password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t("Re-enter your password")}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={isSubmitting}
            >
              <UserPlus size={18} />
              {t(isSubmitting ? 'Creating account...' : 'Create account')}
            </button>
          </form>

          <p className="auth-footer">{t("Already have an account?")}<Link to="/login">{t('Sign in')}</Link>
          </p>
        </div>
      </section>
    </main>
  )
}
