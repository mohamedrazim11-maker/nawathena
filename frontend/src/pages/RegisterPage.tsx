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
  const { isAuthenticated, register } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const initialRole: PublicRegistrationRole =
    searchParams.get('role') === 'owner' ? 'owner' : 'customer'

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

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    const trimmedName = fullName.trim()
    const trimmedEmail = email.trim().toLowerCase()
    const trimmedPhone = phone.trim()

    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters long.')
      return
    }
    if (!trimmedEmail) {
      setError('Please enter a valid email address.')
      return
    }
    if (role === 'owner' && !trimmedPhone) {
      setError('Property owners must provide a mobile number.')
      return
    }
    if (role === 'owner' && whatsappPhone.trim() && !trimmedPhone) {
      setError('A mobile number is required when providing a WhatsApp number.')
      return
    }
    if (!isPasswordStrong) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
      )
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      await register({
        full_name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone || null,
        secondary_phone: role === 'owner' ? secondaryPhone.trim() || null : null,
        whatsapp_phone: role === 'owner' ? whatsappPhone.trim() || null : null,
        password,
        role,
      })
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(
        extractApiErrorMessage(err, 'Unable to create your account. Please try again.'),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-shell container">
        <aside className="auth-aside">
          <span className="eyebrow">Join Nawathena</span>
          <h1>Create your account</h1>
          <p>
            Choose whether you are looking for accommodation across Sri Lanka or
            advertising a property listing.
          </p>

          <div className="aside-note">
            <strong>Role-based security</strong>
            <p>
              Public sign-up supports <strong>Customer</strong> and{' '}
              <strong>Property Owner</strong> accounts. Administrator accounts are
              provisioned separately by an existing platform admin.
            </p>
          </div>
        </aside>

        <div className="auth-card">
          <div className="auth-card-header">
            <h2>Register</h2>
            <p>Select your account type and fill in your details.</p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <fieldset className="role-selector">
              <legend>I want to register as</legend>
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
                    <strong>Customer</strong>
                    <span>Find boarding, rooms &amp; homes</span>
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
                    <strong>Property Owner</strong>
                    <span>List &amp; manage properties</span>
                  </div>
                </label>
              </div>
            </fieldset>

            <div className="field-group">
              <label htmlFor="register-name">Full name</label>
              <div className="input-wrapper">
                <UserIcon size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="register-name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  placeholder="Kasun Perera"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="register-email">Email address</label>
                <div className="input-wrapper">
                  <Mail size={18} className="input-icon" aria-hidden="true" />
                  <input
                    id="register-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="kasun@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="register-phone">
                  {role === 'owner' ? 'Mobile number' : 'Phone (optional)'}
                </label>
                <div className="input-wrapper">
                  <Phone size={18} className="input-icon" aria-hidden="true" />
                  <input
                    id="register-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+94 77 123 4567"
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
                  <label htmlFor="register-secondary-phone">
                    Secondary number (optional)
                  </label>
                  <div className="input-wrapper">
                    <Phone size={18} className="input-icon" aria-hidden="true" />
                    <input
                      id="register-secondary-phone"
                      name="secondary_phone"
                      type="tel"
                      placeholder="+94 77 987 6543"
                      value={secondaryPhone}
                      onChange={(e) => setSecondaryPhone(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-group">
                  <label htmlFor="register-whatsapp-phone">
                    WhatsApp number (optional)
                  </label>
                  <div className="input-wrapper">
                    <Phone size={18} className="input-icon" aria-hidden="true" />
                    <input
                      id="register-whatsapp-phone"
                      name="whatsapp_phone"
                      type="tel"
                      placeholder="+94 77 123 4567"
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      disabled={!phone.trim()}
                    />
                  </div>
                  {!phone.trim() && (
                    <span className="field-hint">
                      Enter a mobile number first to add WhatsApp.
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="field-group">
              <label htmlFor="register-password">Password</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="register-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <ul className="password-checklist" aria-label="Password requirements">
                <li className={passwordChecks.length ? 'is-met' : ''}>
                  <CheckCircle2 size={14} /> At least 8 characters
                </li>
                <li className={passwordChecks.upper ? 'is-met' : ''}>
                  <CheckCircle2 size={14} /> One uppercase letter
                </li>
                <li className={passwordChecks.lower ? 'is-met' : ''}>
                  <CheckCircle2 size={14} /> One lowercase letter
                </li>
                <li className={passwordChecks.digit ? 'is-met' : ''}>
                  <CheckCircle2 size={14} /> One number
                </li>
              </ul>
            </div>

            <div className="field-group">
              <label htmlFor="register-confirm-password">Confirm password</label>
              <div className="input-wrapper">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  id="register-confirm-password"
                  name="confirm_password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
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
              {isSubmitting ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          <p className="auth-footer">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </section>
    </main>
  )
}
