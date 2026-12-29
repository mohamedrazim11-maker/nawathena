import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Flag,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import type { AdminDashboardStats } from '../types/engagement'
import { formatLkr } from '../types/property'

export function AdminDashboardPage() {
  const { t } = useLanguage()
  const [stats, setStats] = useState<AdminDashboardStats | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .getAdminStats()
      .then((res) => {
        if (active) {
          setError(null)
          setStats(res)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load admin statistics.')))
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
        <section className="dashboard-banner">
          <div>
            <span className="eyebrow">{t("Administrator Console")}</span>
            <h1>{t("Platform Overview & Statistics")}</h1>
            <p>{t("Monitor registered users, property approvals, reported listings, and per-property subscriptions across Nawathena.")}</p>
          </div>
          <span className="role-pill role-pill--admin">
            <ShieldCheck size={15} />{t('Admin')}</span>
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
            <p>{t("Loading platform statistics...")}</p>
          </div>
        ) : stats && (
          <>
            <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Link to="/admin/users" className="stat-box no-underline hover:border-[#0f766e]">
                <span>{t("Total registered users")}</span>
                <strong>{stats.total_users}</strong>
                <small className="text-xs text-slate-500">
                  {stats.total_owners} owners · {stats.total_customers} customers
                </small>
              </Link>
              <Link to="/admin/users" className="stat-box no-underline hover:border-[#0f766e]">
                <span>{t("Total property owners")}</span>
                <strong className="text-[#0f766e]">{stats.total_owners}</strong>
              </Link>
              <Link to="/admin/properties" className="stat-box no-underline hover:border-[#0f766e]">
                <span>{t("Total properties")}</span>
                <strong>{stats.total_properties}</strong>
                <small className="text-xs text-slate-500">
                  {stats.approved_properties} approved · {stats.rejected_properties} rejected
                </small>
              </Link>
              <Link to="/admin/properties?status=pending" className="stat-box no-underline hover:border-[#0f766e]">
                <span>{t("Pending approvals")}</span>
                <strong className="text-[#b45309]">{stats.pending_properties}</strong>
              </Link>
            </section>

            <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Link to="/admin/reports" className="stat-box no-underline hover:border-[#0f766e]">
                <span>{t("Open reported listings")}</span>
                <strong className="text-[#b91c1c]">{stats.open_reports}</strong>
              </Link>
              <Link to="/admin/subscriptions" className="stat-box no-underline hover:border-[#0f766e]">
                <span>{t("Trial / Active subs")}</span>
                <strong className="text-[#047857]">
                  {stats.trial_subscriptions + stats.active_subscriptions}
                </strong>
                <small className="text-xs text-slate-500">
                  {stats.trial_subscriptions} trial · {stats.active_subscriptions} paid
                </small>
              </Link>
              <Link to="/admin/subscriptions" className="stat-box no-underline hover:border-[#0f766e]">
                <span>{t("Pending / Expired subs")}</span>
                <strong className="text-[#b45309]">
                  {stats.pending_payment_subscriptions} pending · {stats.expired_subscriptions} expired
                </strong>
              </Link>
              <div className="stat-box">
                <span>{t("Confirmed revenue")}</span>
                <strong>{formatLkr(stats.total_subscription_revenue_lkr)}</strong>
              </div>
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Link to="/admin/users" className="panel-card no-underline hover:border-[#0f766e] space-y-2">
                <h2 className="m-0"><Users size={18} />{' ' }{t("User Management")}</h2>
                <p className="panel-hint m-0">{t("Create accounts, verify owners, or deactivate users.")}</p>
              </Link>
              <Link to="/admin/properties" className="panel-card no-underline hover:border-[#0f766e] space-y-2">
                <h2 className="m-0"><CheckCircle2 size={18} />{' ' }{t("Property Approval")}</h2>
                <p className="panel-hint m-0">{t("Approve or reject submitted property listings.")}</p>
              </Link>
              <Link to="/admin/reports" className="panel-card no-underline hover:border-[#0f766e] space-y-2">
                <h2 className="m-0"><Flag size={18} />{' ' }{t("Reported Listings")}</h2>
                <p className="panel-hint m-0">{t("Review and resolve user-flagged listings.")}</p>
              </Link>
              <Link to="/admin/subscriptions" className="panel-card no-underline hover:border-[#0f766e] space-y-2">
                <h2 className="m-0"><CreditCard size={18} />{' ' }{t("Subscriptions")}</h2>
                <p className="panel-hint m-0">{t("Monitor trials, renewals, and pending payments.")}</p>
              </Link>
            </section>
          </>
        )}
      </div>
    </main>
  )
}
