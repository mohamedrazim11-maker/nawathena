import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { AlertCircle, Archive, ArrowLeft, CheckCircle2, Eye, EyeOff, XCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import { ACCOMMODATION_TYPE_LABELS, formatLkr } from '../types/property'
import type { Property, PropertyStatus } from '../types/property'

const VALID_STATUSES = new Set<PropertyStatus>(['pending', 'approved', 'rejected', 'archived'])

export function AdminPropertiesPage() {
  const { t } = useLanguage()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawStatus = searchParams.get('status') ?? ''
  const statusFilter: PropertyStatus | '' = VALID_STATUSES.has(rawStatus as PropertyStatus)
    ? (rawStatus as PropertyStatus)
    : ''
  const [properties, setProperties] = useState<Property[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .adminListProperties(statusFilter)
      .then((data) => {
        if (active) {
          setError(null)
          setProperties(data)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load properties.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [statusFilter, t])

  const handleModerate = async (
    propertyId: string,
    nextStatus: 'approved' | 'rejected' | 'archived',
  ) => {
    setBusyId(propertyId)
    setError(null)
    try {
      const updated = await engagementService.adminModerateProperty(propertyId, {
        status: nextStatus,
      })
      setProperties((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to moderate property.')))
    } finally {
      setBusyId(null)
    }
  }

  const handleAvailability = async (property: Property) => {
    setBusyId(property.id)
    setError(null)
    try {
      const updated = await engagementService.adminSetPropertyAvailability(
        property.id,
        !property.is_available,
      )
      setProperties((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update property availability.')))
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
            <h1>{t("Property Approval & Moderation")}</h1>
            <p>{t("Review listings and approve, reject, or archive properties.")}</p>
          </div>
          <select
            aria-label={t("Filter by moderation status")}
            className="form-control sm:w-56"
            value={statusFilter}
            onChange={(e) => {
              const next = e.target.value as PropertyStatus | ''
              if (next) setSearchParams({ status: next }, { replace: true })
              else setSearchParams({}, { replace: true })
            }}
          >
            <option value="">{t("All statuses")}</option>
            <option value="pending">{t("Pending approval")}</option>
            <option value="approved">{t("Approved")}</option>
            <option value="rejected">{t("Rejected")}</option>
            <option value="archived">{t("Archived")}</option>
          </select>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <section className="panel-card">
          {isLoading ? (
            <div className="page-loading" role="status">
              <div className="spinner" aria-hidden="true" />
              <p>{t("Loading property listings...")}</p>
            </div>
          ) : properties.length === 0 ? (
            <p className="panel-hint m-0">{t("No properties match this moderation filter.")}</p>
          ) : (
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>{t("Listing")}</th>
                    <th>{t("Owner")}</th>
                    <th>{t("Type & Rent")}</th>
                    <th>{t("Status")}</th>
                    <th>{t("Availability")}</th>
                    <th>{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {properties.map((prop) => (
                    <tr key={prop.id}>
                      <td>
                        <Link to={`/properties/${prop.id}`} className="font-semibold">
                          {prop.title}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {prop.town}, {prop.district}
                        </div>
                      </td>
                      <td>{prop.owner?.full_name || `Owner #${prop.owner_id}`}</td>
                      <td>
                        <div>{t(ACCOMMODATION_TYPE_LABELS[prop.accommodation_type])}</div>
                        <div className="text-xs text-slate-500">{formatLkr(prop.monthly_rent)}/mo</div>
                      </td>
                      <td>
                        <span className="role-pill role-pill--owner">{t(prop.status)}</span>
                      </td>
                      <td>{prop.is_available ? t('Available') : t('Unavailable')}</td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === prop.id || prop.status === 'approved'}
                            onClick={() => handleModerate(prop.id, 'approved')}
                          >
                            <CheckCircle2 size={14} />{t("Approve")}</button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busyId === prop.id || prop.status === 'rejected'}
                            onClick={() => handleModerate(prop.id, 'rejected')}
                          >
                            <XCircle size={14} />{t("Reject")}</button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busyId === prop.id || prop.status === 'archived'}
                            onClick={() => handleModerate(prop.id, 'archived')}
                          >
                            <Archive size={14} />{t("Archive")}</button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busyId === prop.id}
                            onClick={() => handleAvailability(prop)}
                          >
                            {prop.is_available ? <EyeOff size={14} /> : <Eye size={14} />}
                            {prop.is_available ? t('Pause listing') : t('Restore listing')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
