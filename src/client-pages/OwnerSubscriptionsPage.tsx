import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, CheckCircle2, CreditCard, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import { propertyService } from '../services/propertyService'
import type {
  Subscription,
  SubscriptionDisplayStatus,
  SubscriptionSummary,
} from '../types/engagement'
import { formatLkr } from '../types/property'
import type { Property } from '../types/property'

const STATUS_BADGE: Record<SubscriptionDisplayStatus, string> = {
  trial: 'bg-[#e6f4f1] text-[#0f766e]',
  active: 'bg-[#ecfdf5] text-[#047857]',
  expired: 'bg-[#fef2f2] text-[#b91c1c]',
  pending_payment: 'bg-[#fef3c7] text-[#b45309]',
  cancelled: 'bg-slate-100 text-slate-600',
}

export function OwnerSubscriptionsPage() {
  const { t } = useLanguage()
  const [summary, setSummary] = useState<SubscriptionSummary | null>(null)
  const [history, setHistory] = useState<Subscription[]>([])
  const [properties, setProperties] = useState<Property[]>([])
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('')
  const [months, setMonths] = useState<number>(1)

  const [isLoading, setIsLoading] = useState(true)
  const [isRenewing, setIsRenewing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const loadData = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [sumRes, histRes, propsRes] = await Promise.all([
        engagementService.getMySubscriptionSummary(),
        engagementService.getMySubscriptionHistory(),
        propertyService.listMyProperties({ limit: 100, offset: 0 }),
      ])
      setSummary(sumRes)
      setHistory(histRes)
      setProperties(propsRes.items)
      if (!selectedPropertyId && propsRes.items.length > 0) {
        setSelectedPropertyId(String(propsRes.items[0].id))
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Unable to load subscription details.')))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([
      engagementService.getMySubscriptionSummary(),
      engagementService.getMySubscriptionHistory(),
      propertyService.listMyProperties({ limit: 100, offset: 0 }),
    ])
      .then(([sumRes, histRes, propsRes]) => {
        if (!active) return
        setSummary(sumRes)
        setHistory(histRes)
        setProperties(propsRes.items)
        if (propsRes.items.length > 0) {
          setSelectedPropertyId(String(propsRes.items[0].id))
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load subscription details.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [t])

  const handleRenew = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedPropertyId) return
    setIsRenewing(true)
    setError(null)
    setInfoMessage(null)

    try {
      const intent = await engagementService.renewSubscription(
        Number(selectedPropertyId),
        months,
      )
      setInfoMessage(intent.message)
      await loadData()
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to initiate subscription renewal.')))
    } finally {
      setIsRenewing(false)
    }
  }

  const handleCancel = async (subId: number) => {
    setError(null)
    try {
      await engagementService.cancelSubscription(subId)
      await loadData()
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to cancel subscription.')))
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <Link to="/owner/dashboard" className="back-link">
          <ArrowLeft size={16} />{t("Back to Owner Dashboard")}</Link>

        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Business Model & Billing")}</span>
            <h1>{t("Subscription Management & History")}</h1>
            <p>{t("First")} <strong>{t('3 months free')}</strong> {t('for every property listing. Standard listing rate:')}
              <strong> LKR 200 / {t('month')}</strong> {t('per independently advertised property. Expired listings are automatically hidden from public search.')}
            </p>
          </div>
        </section>

        <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="stat-box">
            <span>{t("Free Trial")}</span>
            <strong className="text-[#0f766e]">{summary?.trial ?? 0}</strong>
          </div>
          <div className="stat-box">
            <span>{t("Active Paid")}</span>
            <strong className="text-[#047857]">{summary?.active ?? 0}</strong>
          </div>
          <div className="stat-box">
            <span>{t("Pending Payment")}</span>
            <strong className="text-[#b45309]">{summary?.pending_payment ?? 0}</strong>
          </div>
          <div className="stat-box">
            <span>{t("Expired")}</span>
            <strong className="text-[#b91c1c]">{summary?.expired ?? 0}</strong>
          </div>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}
        {infoMessage && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={18} />
            <span>{infoMessage}</span>
          </div>
        )}

        {/* Renewal Form */}
        <section className="panel-card space-y-3">
          <h2>
            <CreditCard size={18} />{t("Renew or Extend Property Listing (LKR 200 / month)")}</h2>
          {properties.length === 0 ? (
            <p className="panel-hint m-0">{t("Publish a property first to manage its subscription.")}</p>
          ) : (
            <form
              className="grid grid-cols-1 md:grid-cols-[1.6fr_0.8fr_auto] gap-3 items-end"
              onSubmit={handleRenew}
            >
              <div className="field-group">
                <label htmlFor="sub-prop">{t("Property listing")}</label>
                <select
                  id="sub-prop"
                  className="form-control"
                  value={selectedPropertyId}
                  onChange={(e) => setSelectedPropertyId(e.target.value)}
                >
                  {properties.map((prop) => (
                    <option key={prop.id} value={prop.id}>
                      {prop.title} ({prop.town})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="sub-months">{t("Duration")}</label>
                <select
                  id="sub-months"
                  className="form-control"
                  value={months}
                  onChange={(e) => setMonths(Number(e.target.value))}
                >
                  <option value={1}>{t("1 month — LKR 200")}</option>
                  <option value={3}>{t("3 months — LKR 600")}</option>
                  <option value={6}>{t("6 months — LKR 1,200")}</option>
                  <option value={12}>{t("12 months — LKR 2,400")}</option>
                </select>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={isRenewing}
              >
                <RefreshCw size={16} />
                {t(isRenewing ? 'Initiating...' : 'Request Renewal')}
              </button>
            </form>
          )}
        </section>

        {/* Subscription History */}
        <section className="panel-card">
          <div className="panel-header">
            <h2>{t("Subscription History")}</h2>
            <span className="count-badge">{history.length} records</span>
          </div>

          {isLoading ? (
            <div className="page-loading" role="status">
              <div className="spinner" aria-hidden="true" />
              <p>{t("Loading subscription history...")}</p>
            </div>
          ) : history.length === 0 ? (
            <p className="panel-hint m-0">{t("No subscription records found yet.")}</p>
          ) : (
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>{t("Property")}</th>
                    <th>{t("Plan")}</th>
                    <th>{t("Status")}</th>
                    <th>{t("Amount")}</th>
                    <th>{t("Start Date")}</th>
                    <th>{t("Expiry Date")}</th>
                    <th>{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((sub) => (
                    <tr key={sub.id}>
                      <td>
                        <Link to={`/properties/${sub.property_id}`} className="font-semibold">
                          {sub.property?.title || `Property #${sub.property_id}`}
                        </Link>
                      </td>
                      <td className="capitalize">{sub.plan_type.replace('_', ' ')}</td>
                      <td>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE[sub.display_status]}`}
                        >
                          {t(sub.display_status.replace('_', ' '))}
                        </span>
                      </td>
                      <td>{formatLkr(sub.amount_lkr)}</td>
                      <td>{new Date(sub.starts_at).toLocaleDateString()}</td>
                      <td>{new Date(sub.ends_at).toLocaleDateString()}</td>
                      <td>
                        {sub.display_status === 'pending_payment' && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleCancel(sub.id)}
                          >
                            Cancel
                          </button>
                        )}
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
