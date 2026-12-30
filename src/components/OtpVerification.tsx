import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { useLanguage } from '../i18n/useLanguage'
import { extractApiErrorMessage } from '../services/api'
import { authService } from '../services/authService'

interface Props {
  initialEmail: string
  onDone: () => void
}

export function OtpVerification({ initialEmail, onDone }: Props) {
  const { t } = useLanguage()
  const { refreshUser } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState(initialEmail)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  const verify = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const result = await authService.verifyOtp(email.trim().toLowerCase(), code)
      await refreshUser()
      onDone()
      navigate(result.user?.role === 'owner' ? '/owner/dashboard' : '/customer/dashboard', {
        replace: true,
      })
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Unable to verify the code.')))
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      setNotice(await authService.resendOtp(email.trim().toLowerCase()))
      setWait(60)
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Unable to send a new code.')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="container max-w-lg py-16">
        <div className="auth-card space-y-4">
          <div className="auth-card-header">
            <h2>{t('Verify your email')}</h2>
            <p>{t('Enter the 6-digit code we sent to your email.')}</p>
          </div>

          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {notice && <div className="alert alert-success" role="status">{notice}</div>}

          <form className="auth-form" onSubmit={verify}>
            <div className="field-group">
              <label htmlFor="otp-email">{t('Email address')}</label>
              <div className="input-wrapper">
                <input id="otp-email" type="email" autoComplete="email" required
                  value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="otp-code">{t('Verification code')}</label>
              <div className="input-wrapper">
                <input id="otp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                  placeholder="123456" value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={busy || code.length !== 6}>
              {t('Verify')}
            </button>
          </form>

          <button type="button" className="btn btn-secondary btn-full"
            disabled={busy || wait > 0 || !email.trim()} onClick={resend}>
            {wait > 0 ? `${t('Resend code')} (${wait}s)` : t('Resend code')}
          </button>
          <button type="button" className="btn btn-secondary btn-full" onClick={onDone}>
            {t('Back to registration')}
          </button>
        </div>
      </section>
    </main>
  )
}
