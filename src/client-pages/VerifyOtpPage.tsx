import { useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react'
import { AxiosError } from 'axios'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { useLanguage } from '../i18n/useLanguage'
import { extractApiErrorMessage } from '../services/api'
import { authService } from '../services/authService'

function storedEmail() {
  try {
    return sessionStorage.getItem('nw_otp_email') ?? ''
  } catch {
    return ''
  }
}

function clearStoredEmail() {
  try {
    sessionStorage.removeItem('nw_otp_email')
  } catch {
    // Storage can be blocked.
  }
}

export function VerifyOtpPage() {
  const { t } = useLanguage()
  const { refreshUser } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState(storedEmail)
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''))
  const boxes = useRef<Array<HTMLInputElement | null>>([])
  const code = digits.join('')

  // Puts typed, pasted or autofilled numbers into the boxes, starting at `index`.
  const fill = (index: number, value: string) => {
    const typed = value.replace(/\D/g, '')
    const next = [...digits]
    if (!typed) {
      next[index] = ''
    } else {
      // A second number typed into a full box replaces the first.
      const chars = digits[index] && typed.length === 2 ? typed.replace(digits[index], '') || digits[index] : typed
      chars.slice(0, 6 - index).split('').forEach((char, offset) => {
        next[index + offset] = char
      })
      boxes.current[Math.min(index + chars.length, 5)]?.focus()
    }
    setDigits(next)
    setError('')
  }

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      event.preventDefault()
      fill(index - 1, '')
      boxes.current[index - 1]?.focus()
    }
  }

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!pasted) return
    setDigits(Array.from({ length: 6 }, (_, i) => pasted[i] ?? ''))
    setError('')
    boxes.current[Math.min(pasted.length, 5)]?.focus()
  }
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
      clearStoredEmail()
      if (result.requiresRoleSelection || !result.user) {
        navigate('/login', { replace: true })
        return
      }
      navigate(result.user.role === 'owner' ? '/owner/dashboard' : '/', {
        replace: true,
      })
    } catch (err) {
      if (err instanceof AxiosError && err.response?.status === 400) {
        setError(t('OTP is not correct or has expired. Please try again.'))
        setDigits(Array(6).fill(''))
        boxes.current[0]?.focus()
      } else {
        setError(extractApiErrorMessage(err, t('Unable to verify the code.')))
      }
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
              <label>{t('Verification code')}</label>
              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(element) => { boxes.current[index] = element }}
                    aria-label={`${t('Digit')} ${index + 1}`}
                    inputMode="numeric"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    value={digit}
                    onChange={(e) => fill(index, e.target.value)}
                    onKeyDown={(e) => onKeyDown(index, e)}
                    onPaste={onPaste}
                    onFocus={(e) => e.target.select()}
                    style={{
                      width: '100%', maxWidth: '3rem', height: '3.25rem', padding: 0,
                      textAlign: 'center', fontSize: '1.5rem',
                      border: '1px solid #94a3b8', borderRadius: '0.5rem',
                    }}
                  />
                ))}
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={busy || code.length !== 6}>
              {t(busy ? 'Please wait...' : 'Submit')}
            </button>
          </form>

          <button type="button" className="btn btn-secondary btn-full"
            disabled={busy || wait > 0 || !email.trim()} onClick={resend}>
            {wait > 0 ? `${t('Resend code')} (${wait}s)` : t('Resend code')}
          </button>
          <button type="button" className="btn btn-secondary btn-full" onClick={() => { clearStoredEmail(); navigate('/register') }}>
            {t('Back to registration')}
          </button>
        </div>
      </section>
    </main>
  )
}