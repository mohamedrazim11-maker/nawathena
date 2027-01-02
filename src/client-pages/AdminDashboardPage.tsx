import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Flag,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PendingApprovals } from '../components/PendingApprovals'
import { extractApiErrorMessage } from '../services/api'
import { authService } from '../services/authService'
import { engagementService } from '../services/engagementService'
import type { User } from '../types/auth'
import type { AdminDashboardStats, OwnerNotification } from '../types/engagement'

export function AdminDashboardPage() {
  const { t } = useLanguage()
  const [stats, setStats] = useState<AdminDashboardStats | null>(null)
  const [owners, setOwners] = useState<User[]>([])
  const [sentNotifications, setSentNotifications] = useState<OwnerNotification[]>([])
  const [recipientMode, setRecipientMode] = useState<'all' | 'selected'>('all')
  const [selectedOwnerIds, setSelectedOwnerIds] = useState<string[]>([])
  const [notifTitle, setNotifTitle] = useState('')
  const [notifMessage, setNotifMessage] = useState('')
  const [isSendingNotif, setIsSendingNotif] = useState(false)
  const [notifError, setNotifError] = useState<string | null>(null)
  const [notifSuccess, setNotifSuccess] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      engagementService.getAdminStats(),
      authService.listUsers().catch(() => [] as User[]),
      engagementService.adminListNotifications().catch(() => [] as OwnerNotification[]),
    ])
      .then(([statsRes, usersRes, notifRes]) => {
        if (active) {
          setError(null)
          setStats(statsRes)
          setOwners(usersRes.filter((u) => u.role === 'owner' && u.is_active))
          setSentNotifications(notifRes)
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

  const toggleOwnerSelection = (ownerId: string) => {
    setSelectedOwnerIds((prev) =>
      prev.includes(ownerId)
        ? prev.filter((id) => id !== ownerId)
        : [...prev, ownerId],
    )
  }

  const handleSendNotification = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setNotifError(null)
    setNotifSuccess(null)

    if (recipientMode === 'selected' && selectedOwnerIds.length === 0) {
      setNotifError(t('Select at least one property owner.'))
      return
    }

    setIsSendingNotif(true)
    try {
      const created = await engagementService.adminSendNotification({
        title: notifTitle.trim(),
        message: notifMessage.trim(),
        recipient_ids: recipientMode === 'all' ? 'all' : selectedOwnerIds,
      })
      const ownerMap = new Map(owners.map((o) => [o.id, o.full_name]))
      const hydrated = created.map((item) => ({
        ...item,
        recipient_name: item.recipient_id ? ownerMap.get(item.recipient_id) ?? null : null,
      }))
      setSentNotifications((prev) => [...hydrated, ...prev].slice(0, 50))
      setNotifTitle('')
      setNotifMessage('')
      setSelectedOwnerIds([])
      setNotifSuccess(
        recipientMode === 'all'
          ? t('Notification sent to all property owners.')
          : t('Notification sent to selected property owners.'),
      )
    } catch (err) {
      setNotifError(extractApiErrorMessage(err, t('Unable to send notification.')))
    } finally {
      setIsSendingNotif(false)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="dashboard-banner">
          <div>
            <span className="eyebrow">{t("Administrator Console")}</span>
            <h1>{t("Platform Overview & Statistics")}</h1>
            <p>{t("Monitor registered users, property approvals, reported listings, and listing payments across Nawathena.")}</p>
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

        <PendingApprovals />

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
            </section>

            <section className="panel-card space-y-4" aria-label={t("Owner Notifications")}>
              <div className="panel-header">
                <h2>
                  <Bell size={18} /> {t("Send Notification to Property Owners")}
                </h2>
              </div>

              {notifError && (
                <div className="alert alert-error" role="alert">
                  <AlertCircle size={18} />
                  <span>{notifError}</span>
                </div>
              )}
              {notifSuccess && (
                <div className="alert alert-success" role="status">
                  <CheckCircle2 size={18} />
                  <span>{notifSuccess}</span>
                </div>
              )}

              <form className="space-y-4" onSubmit={handleSendNotification}>
                <div className="flex flex-wrap gap-4">
                  <label className="checkbox-inline">
                    <input
                      type="radio"
                      name="recipientMode"
                      checked={recipientMode === 'all'}
                      onChange={() => setRecipientMode('all')}
                    />
                    <span>{t("All property owners")} ({owners.length})</span>
                  </label>
                  <label className="checkbox-inline">
                    <input
                      type="radio"
                      name="recipientMode"
                      checked={recipientMode === 'selected'}
                      onChange={() => setRecipientMode('selected')}
                    />
                    <span>{t("Selected property owners")}</span>
                  </label>
                </div>

                {recipientMode === 'selected' && (
                  <div className="admin-owner-picker">
                    {owners.length === 0 ? (
                      <p className="panel-hint">{t("No active property owners found.")}</p>
                    ) : (
                      owners.map((owner) => (
                        <label key={owner.id} className="checkbox-inline admin-owner-option">
                          <input
                            type="checkbox"
                            checked={selectedOwnerIds.includes(owner.id)}
                            onChange={() => toggleOwnerSelection(owner.id)}
                          />
                          <span>{owner.full_name} ({owner.email})</span>
                        </label>
                      ))
                    )}
                  </div>
                )}

                <div className="field-group">
                  <label htmlFor="admin-notif-title">{t("Title")}</label>
                  <input
                    id="admin-notif-title"
                    type="text"
                    className="form-control"
                    placeholder={t("e.g., January Free Offer or Important Notice")}
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    minLength={2}
                    maxLength={120}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="admin-notif-message">{t("Message")}</label>
                  <textarea
                    id="admin-notif-message"
                    className="form-control form-textarea"
                    rows={3}
                    placeholder={t("Write a message to property owners...")}
                    value={notifMessage}
                    onChange={(e) => setNotifMessage(e.target.value)}
                    minLength={2}
                    maxLength={2000}
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={isSendingNotif}
                >
                  <Send size={15} />
                  <span>{t(isSendingNotif ? 'Sending...' : 'Send Notification')}</span>
                </button>
              </form>

              {sentNotifications.length > 0 && (
                <div className="owner-notif-list">
                  {sentNotifications.slice(0, 8).map((item) => (
                    <article key={item.id} className="owner-notif-item">
                      <div className="owner-notif-item-head">
                        <strong>{item.title}</strong>
                        <span className="owner-notif-time">
                          {item.is_broadcast
                            ? t('All Owners')
                            : item.recipient_name || t('Selected Owner')}
                          {' · '}
                          {new Date(item.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p>{item.message}</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}