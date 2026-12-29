import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, CheckCircle2, Flag, XCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import type { PropertyReport, ReportStatus } from '../types/engagement'

export function AdminReportsPage() {
  const { t } = useLanguage()
  const [reports, setReports] = useState<PropertyReport[]>([])
  const [statusFilter, setStatusFilter] = useState<ReportStatus | ''>('')
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .adminListReports(statusFilter)
      .then((data) => {
        if (active) {
          setError(null)
          setReports(data)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load reports.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [statusFilter, t])

  const handleResolve = async (
    reportId: string,
    nextStatus: ReportStatus,
    rejectListing = false,
  ) => {
    setBusyId(reportId)
    setError(null)
    try {
      const updated = await engagementService.adminUpdateReport(reportId, {
        status: nextStatus,
        property_status: rejectListing ? 'rejected' : undefined,
        admin_notes: rejectListing
          ? 'Listing rejected after report review.'
          : undefined,
      })
      setReports((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update report.')))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <Link to="/adminNawathen" className="back-link">
          <ArrowLeft size={16} />{t("Back to Admin Dashboard")}</Link>

        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Administrator Console")}</span>
            <h1>{t("Reported Listings Management")}</h1>
            <p>{t("Review user-submitted reports and take moderation action when needed.")}</p>
          </div>
          <select
            aria-label={t("Filter reports by status")}
            className="form-control sm:w-52"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ReportStatus | '')}
          >
            <option value="">{t("All reports")}</option>
            <option value="open">{t("Open")}</option>
            <option value="reviewed">{t("Reviewed")}</option>
            <option value="resolved">{t("Resolved")}</option>
            <option value="dismissed">{t("Dismissed")}</option>
          </select>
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
            <p>{t("Loading reported listings...")}</p>
          </div>
        ) : reports.length === 0 ? (
          <section className="empty-state">
            <Flag size={32} aria-hidden="true" />
            <h2>{t("No reported listings")}</h2>
            <p>{t("Everything looks clean! There are no reports matching this filter.")}</p>
          </section>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <article key={rep.id} className="panel-card space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link to={`/properties/${rep.property_id}`} className="font-bold text-slate-900">
                      {rep.property?.title || `Property #${rep.property_id}`}
                    </Link>
                    <div className="text-xs text-slate-500">{t("Reason:")}<strong>{rep.reason}</strong> · Reported{' '}
                      {new Date(rep.created_at).toLocaleString()}
                    </div>
                  </div>
                  <span className="role-pill role-pill--admin">{t(rep.status)}</span>
                </div>

                {rep.details && <p className="text-sm text-slate-700 m-0">{rep.details}</p>}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyId === rep.id}
                    onClick={() => handleResolve(rep.id, 'resolved', false)}
                  >
                    <CheckCircle2 size={14} />{t("Mark Resolved")}</button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busyId === rep.id}
                    onClick={() => handleResolve(rep.id, 'resolved', true)}
                  >
                    <XCircle size={14} />{t("Resolve & Reject Listing")}</button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyId === rep.id}
                    onClick={() => handleResolve(rep.id, 'dismissed', false)}
                  >
                    Dismiss
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
