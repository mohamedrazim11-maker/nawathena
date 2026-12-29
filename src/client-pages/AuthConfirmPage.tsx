import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { useLanguage } from '../i18n/useLanguage'
import { supabaseBrowser } from '../lib/supabase/client'

type ConfirmStatus = 'verifying' | 'success' | 'error'

export function AuthConfirmPage() {
  const { t } = useLanguage()
  const { refreshUser } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<ConfirmStatus>('verifying')
  const [message, setMessage] = useState<string>(t('Confirming your email address...'))

  useEffect(() => {
    let active = true
    const run = async () => {
      const supabase = supabaseBrowser()
      const tokenHash = searchParams.get('token_hash')
      const type = searchParams.get('type')
      const code = searchParams.get('code')

      try {
        if (tokenHash && type) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: type as 'signup' | 'email' | 'recovery' | 'invite' | 'email_change',
          })
          if (error) throw error
        } else if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) throw error
        }

        const user = await refreshUser()
        if (!active) return

        setStatus('success')
        setMessage(t('Your email has been confirmed.'))

        if (user) {
          const target =
            user.role === 'owner'
              ? '/owner/dashboard'
              : user.role === 'admin'
                ? '/adminNawathen'
                : '/customer/dashboard'
          window.setTimeout(() => {
            if (active) navigate(target, { replace: true })
          }, 900)
        }
      } catch (err) {
        if (!active) return
        setStatus('error')
        setMessage(
          err instanceof Error && err.message
            ? err.message
            : t('This confirmation link is invalid or has expired.'),
        )
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [navigate, refreshUser, searchParams, t])

  return (
    <main className="auth-page">
      <section className="container max-w-lg py-16">
        <div className="auth-card text-center space-y-4">
          {status === 'verifying' && (
            <>
              <div className="spinner mx-auto" aria-hidden="true" />
              <h1>{t('Confirming email')}</h1>
              <p className="text-slate-600">{message}</p>
            </>
          )}
          {status === 'success' && (
            <>
              <CheckCircle2 size={36} className="mx-auto text-[#047857]" />
              <h1>{t('Email confirmed')}</h1>
              <p className="text-slate-600">{message}</p>
              <Link to="/login" className="btn btn-primary btn-sm">
                {t('Continue to sign in')}
              </Link>
            </>
          )}
          {status === 'error' && (
            <>
              <AlertCircle size={36} className="mx-auto text-[#b91c1c]" />
              <h1>{t('Confirmation failed')}</h1>
              <p className="text-slate-600">{message}</p>
              <Link to="/login" className="btn btn-secondary btn-sm">
                {t('Go to sign in')}
              </Link>
            </>
          )}
        </div>
      </section>
    </main>
  )
}
