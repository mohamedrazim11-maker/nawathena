import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, Mail, MessageSquare, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import type { Inquiry, InquiryStatus } from '../types/engagement'

const STATUS_OPTIONS: InquiryStatus[] = ['new', 'read', 'replied', 'archived']

export function OwnerInquiriesPage() {
  const { t } = useLanguage()
  const [inquiries, setInquiries] = useState<Inquiry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .listReceivedInquiries()
      .then((data) => {
        if (active) {
          setError(null)
          setInquiries(data)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load received inquiries.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [t])

  const handleStatusChange = async (inquiryId: string, status: InquiryStatus) => {
    setBusyId(inquiryId)
    setError(null)
    try {
      const updated = await engagementService.updateInquiryStatus(inquiryId, status)
      setInquiries((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update inquiry status.')))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <Link to="/owner/dashboard" className="back-link">
          <ArrowLeft size={16} />{t("Back to Owner Dashboard")}</Link>

        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Owner Portal")}</span>
            <h1>{t("Customer Inquiries")}</h1>
            <p>{t("Review inquiries submitted for your property listings and update their status.")}</p>
          </div>
          <span className="count-badge">{inquiries.length} inquiries</span>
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
            <p>{t("Loading received inquiries...")}</p>
          </div>
        ) : inquiries.length === 0 ? (
          <section className="empty-state">
            <MessageSquare size={32} aria-hidden="true" />
            <h2>{t("No customer inquiries yet")}</h2>
            <p>{t("When seekers contact you from your property pages, their inquiries will appear here.")}</p>
          </section>
        ) : (
          <div className="space-y-3">
            {inquiries.map((inq) => (
              <article key={inq.id} className="panel-card space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <Link
                      to={`/properties/${inq.property_id}`}
                      className="text-base font-bold text-slate-900"
                    >
                      {inq.property?.title || `Property #${inq.property_id}`}
                    </Link>
                    <div className="text-xs text-slate-500">{t("From")}<strong>{inq.sender_name}</strong> ·{' '}
                      {new Date(inq.created_at).toLocaleString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor={`inq-status-${inq.id}`} className="text-xs font-semibold text-slate-600">{t("Status:")}</label>
                    <select
                      id={`inq-status-${inq.id}`}
                      className="form-control h-9 text-sm w-36"
                      value={inq.status}
                      disabled={busyId === inq.id}
                      onChange={(e) =>
                        handleStatusChange(inq.id, e.target.value as InquiryStatus)
                      }
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {t(opt)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {inq.contact_method && (
                  <span className="inline-flex rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
                    {inq.contact_method === 'call'
                      ? t('Phone call requested through Nawathena')
                      : t('WhatsApp contact requested through Nawathena')}
                  </span>
                )}
                <p className="text-sm text-slate-700 m-0">{inq.message}</p>

                <div className="flex flex-wrap gap-4 text-xs text-slate-600 pt-1 border-t border-[#f1efe7]">
                  <span className="inline-flex items-center gap-1.5">
                    <Phone size={14} className="text-[#0f766e]" /> {inq.sender_phone}
                  </span>
                  {inq.sender_email && (
                    <span className="inline-flex items-center gap-1.5">
                      <Mail size={14} className="text-[#0f766e]" /> {inq.sender_email}
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
