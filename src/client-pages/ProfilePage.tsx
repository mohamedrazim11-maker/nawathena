import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Save, UserCircle2 } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'

export function ProfilePage() {
  const { t } = useLanguage()
  const { user, refreshUser } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [secondaryPhone, setSecondaryPhone] = useState(user?.secondary_phone || '')
  const [whatsappPhone, setWhatsappPhone] = useState(user?.whatsapp_phone || '')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    setFullName(user.full_name || '')
    setPhone(user.phone || '')
    setSecondaryPhone(user.secondary_phone || '')
    setWhatsappPhone(user.whatsapp_phone || '')
  }, [user?.id, user?.role])

  if (!user) return null

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    setIsSaving(true)
    try {
      await engagementService.updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        secondary_phone: secondaryPhone.trim() || null,
        whatsapp_phone: phone.trim() ? whatsappPhone.trim() || null : null,
      })
      await refreshUser()
      if (returnTo) {
        navigate(returnTo, { replace: true })
        return
      }
      setSuccess(t('Your profile has been updated.'))
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update profile.')))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container max-w-2xl space-y-5">
        <section className="space-y-1">
          <span className="eyebrow">{t("Account Settings")}</span>
          <h1 className="text-3xl font-bold text-slate-900 m-0">{t("Profile Management")}</h1>
          <p className="text-slate-600 m-0">{t("Update your display name and contact phone numbers.")}</p>
        </section>

        <section className="panel-card space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[#f1efe7]">
            <UserCircle2 size={36} className="text-[#0f766e]" />
            <div>
              <div className="font-bold text-slate-900">{user.full_name}</div>
              <div className="text-xs text-slate-500">{user.email} · {t('Role')}: {t(user.role)}</div>
            </div>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} />
              <span>{success}</span>
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="field-group">
              <label htmlFor="prof-name">{t("Full name")}</label>
              <input
                id="prof-name"
                type="text"
                className="form-control"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                minLength={2}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="prof-email">{t("Email address (read-only)")}</label>
              <input
                id="prof-email"
                type="email"
                className="form-control bg-slate-50 text-slate-500"
                value={user.email}
                disabled
              />
            </div>

            <div className="field-group">
              <label htmlFor="prof-phone">
                {user.role === 'owner' ? t('Mobile number') : t('Phone number')}
              </label>
              <input
                id="prof-phone"
                type="tel"
                className="form-control"
                placeholder={t("+94 77 123 4567")}
                value={phone}
                onChange={(e) => {
                  const nextPhone = e.target.value
                  setPhone(nextPhone)
                  if (!nextPhone.trim()) setWhatsappPhone('')
                }}
                required={user.role === 'owner'}
              />
            </div>

            {user.role === 'owner' && (
              <>
                <div className="field-group">
                  <label htmlFor="prof-secondary-phone">{t("Secondary number (optional)")}</label>
                  <input
                    id="prof-secondary-phone"
                    type="tel"
                    className="form-control"
                    placeholder={t("+94 77 987 6543")}
                    value={secondaryPhone}
                    onChange={(e) => setSecondaryPhone(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="prof-whatsapp-phone">{t("WhatsApp number (optional)")}</label>
                  <input
                    id="prof-whatsapp-phone"
                    type="tel"
                    className="form-control"
                    placeholder={t("+94 77 123 4567")}
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    disabled={!phone.trim()}
                  />
                  {!phone.trim() && (
                    <span className="field-hint">{t("Enter a mobile number first to add WhatsApp.")}</span>
                  )}
                </div>
              </>
            )}

            <div className="flex justify-end">
              <button type="submit" className="btn btn-primary btn-sm" disabled={isSaving}>
                <Save size={15} />
                {t(isSaving ? 'Saving...' : 'Save Changes')}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  )
}
