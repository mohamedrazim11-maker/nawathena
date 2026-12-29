import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, CheckCircle2, CreditCard } from 'lucide-react'
import { Link } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import type { Subscription, SubscriptionStatus } from '../types/engagement'
import { formatLkr } from '../types/property'

export function AdminSubscriptionsPage() {
  const { t } = useLanguage()
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | ''>('')
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .adminListSubscriptions(statusFilter)
      .then((data) => {
        if (active) {
          setError(null)
          setSubscriptions(data)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load subscriptions.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [statusFilter, t])

  const handleStatusChange = async (
    subId: string,
    nextStatus: SubscriptionStatus,
  ) => {
    setBusyId(subId)
    setError(null)
    try {
      const updated = await engagementService.adminUpdateSubscriptionStatus(
        subId,
        nextStatus,
        nextStatus === 'active' ? `ADMIN-CONFIRMED-${Date.now()}` : undefined,
      )
      setSubscriptions((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update subscription status.')))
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
            <h1>{t("Subscription Monitoring")}</h1>
            <p>{t("Monitor free trials, LKR 200/month standard plans, pending payments, and expired listings.")}</p>
          </div>
          <select
            aria-label={t("Filter subscriptions by status")}
            className="form-control sm:w-56"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SubscriptionStatus | '')}
          >
            <option value="">{t("All statuses")}</option>
            <option value="active">{t("Active / Trial")}</option>
            <option value="pending_payment">{t("Pending Payment")}</option>
            <option value="expired">{t("Expired")}</option>
            <option value="cancelled">{t("Cancelled")}</option>
          </select>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <section className="panel-card">
          <div className="panel-header">
            <h2><CreditCard size={18} />{' ' }{t("All Property Subscriptions")}</h2>
            <span className="count-badge">{subscriptions.length} records</span>
          </div>

          {isLoading ? (
            <div className="page-loading" role="status">
              <div className="spinner" aria-hidden="true" />
              <p>{t("Loading subscriptions...")}</p>
            </div>
          ) : (
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>{t("Property")}</th>
                    <th>{t("Owner")}</th>
                    <th>{t("Plan")}</th>
                    <th>{t("Status")}</th>
                    <th>{t("Amount")}</th>
                    <th>{t("Start / Expiry")}</th>
                    <th>{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.map((sub) => (
                    <tr key={sub.id}>
                      <td>
                        <Link to={`/properties/${sub.property_id}`} className="font-semibold">
                          {sub.property?.title || `Property #${sub.property_id}`}
                        </Link>
                      </td>
                      <td>{sub.owner?.full_name || `Owner #${sub.owner_id}`}</td>
                      <td className="capitalize">{sub.plan_type.replace('_', ' ')}</td>
                      <td>
                        <span className="role-pill role-pill--owner">
                          {t(sub.display_status.replace('_', ' '))}
                        </span>
                      </td>
                      <td>{formatLkr(sub.amount_lkr)}</td>
                      <td className="text-xs text-slate-600">
                        {new Date(sub.starts_at).toLocaleDateString()} →{' '}
                        {new Date(sub.ends_at).toLocaleDateString()}
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          {sub.display_status === 'pending_payment' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={busyId === sub.id}
                              onClick={() => handleStatusChange(sub.id, 'active')}
                            >
                              <CheckCircle2 size={14} />{t("Confirm Paid")}</button>
                          )}
                          {sub.status !== 'expired' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busyId === sub.id}
                              onClick={() => handleStatusChange(sub.id, 'expired')}
                            >
                              Mark Expired
                            </button>
                          )}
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
