import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { AlertCircle, Compass, MessageSquare } from 'lucide-react'
import { Link } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import type { Inquiry } from '../types/engagement'
import { formatLkr } from '../types/property'

export function CustomerInquiriesPage() {
  const { t } = useLanguage()
  const [inquiries, setInquiries] = useState<Inquiry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .listMyInquiries()
      .then((data) => {
        if (active) {
          setError(null)
          setInquiries(data)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load inquiry history.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [t])

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Customer Inquiries")}</span>
            <h1>{t("My Inquiry History")}</h1>
            <p>{t("Track all messages you have sent to property owners across Nawathena.")}</p>
          </div>
          <Link to="/properties" className="btn btn-primary btn-sm">
            <Compass size={16} />{t("Browse Properties")}</Link>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {isLoading ? (
          <div className="page-loading" role="status">
            <div className="spinner" aria-hidden="true" />
            <p>{t("Loading your inquiries...")}</p>
          </div>
        ) : inquiries.length === 0 ? (
          <section className="empty-state">
            <MessageSquare size={32} aria-hidden="true" />
            <h2>{t("No inquiries sent yet")}</h2>
            <p>{t("Open any property detail page to send an inquiry to the property owner.")}</p>
            <Link to="/properties" className="btn btn-primary btn-sm">{t("Find Accommodation")}</Link>
          </section>
        ) : (
          <div className="space-y-3">
            {inquiries.map((inq) => (
              <article key={inq.id} className="panel-card space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link
                      to={`/properties/${inq.property_id}`}
                      className="text-base font-bold text-slate-900"
                    >
                      {inq.property?.title || `Property #${inq.property_id}`}
                    </Link>
                    {inq.property && (
                      <p className="text-xs text-slate-500 m-0">
                        {inq.property.town}, {inq.property.district} · {formatLkr(inq.property.monthly_rent)}/mo
                      </p>
                    )}
                  </div>
                  <span className="role-pill role-pill--customer">{t(inq.status)}</span>
                </div>
                <p className="text-sm text-slate-700 m-0">{inq.message}</p>
                <div className="text-xs text-slate-500 flex flex-wrap gap-4">
                  <span>Sent: {new Date(inq.created_at).toLocaleString()}</span>
                  <span>Contact phone shared: {inq.sender_phone}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
