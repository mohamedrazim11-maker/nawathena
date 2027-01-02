import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Bell,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  EyeOff,
  MessageSquare,
  Phone,
  Plus,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import { propertyService } from '../services/propertyService'
import type { OwnerDashboardSummary, OwnerNotification } from '../types/engagement'
import { ACCOMMODATION_TYPE_OPTIONS } from '../types/property'
import type { AccommodationType, Property } from '../types/property'

const ADMIN_WHATSAPP = '94751630721'
const POST_FEE = 250

function sriLankaDate(daysAhead = 0) {
  return new Date(Date.now() + daysAhead * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })
}

function payLink(property: Property) {
  const text = `Hello, I want to pay LKR ${POST_FEE} (non-refundable) for my Nawathena listing.\nListing ID: ${property.listing_code}\nTitle: ${property.title}\nI will attach my payment screenshot or bank slip.`
  return `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(text)}`
}

export function OwnerPropertiesPage() {
  const { t } = useLanguage()
  const [properties, setProperties] = useState<Property[]>([])
  const [summary, setSummary] = useState<OwnerDashboardSummary | null>(null)
  const [selectedType, setSelectedType] = useState<AccommodationType | ''>('')
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notifications, setNotifications] = useState<OwnerNotification[]>([])
  const [showNotifications, setShowNotifications] = useState(false)
  const [showPromoPopup, setShowPromoPopup] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowPromoPopup(false)
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    let active = true
    setIsLoading(true)
    Promise.all([
      propertyService.listMyProperties({
        accommodation_type: selectedType,
        limit: 100,
        offset: 0,
      }),
      engagementService.getOwnerSummary(),
      engagementService.getMyNotifications().catch(() => [] as OwnerNotification[]),
    ])
      .then(([propsRes, summaryRes, notifRes]) => {
        if (active) {
          setError(null)
          setProperties(propsRes.items)
          setSummary(summaryRes)
          setNotifications(notifRes)
        }
      })
      .catch((err) => {
        if (active) {
          setError(extractApiErrorMessage(err, t('Unable to load owner dashboard.')))
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [selectedType, t])

  const refreshSummary = async () => {
    try {
      const updatedSummary = await engagementService.getOwnerSummary()
      setSummary(updatedSummary)
    } catch {
      // Non-fatal
    }
  }

  const handleToggleAvailability = async (property: Property) => {
    setBusyId(property.id)
    setError(null)
    try {
      const updated = await propertyService.updateAvailability(
        property.id,
        !property.is_available,
      )
      setProperties((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
      await refreshSummary()
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update availability.')))
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (property: Property) => {
    const confirmed = window.confirm(
      `Delete "${property.title}"? This action cannot be undone.`,
    )
    if (!confirmed) return

    setBusyId(property.id)
    setError(null)
    try {
      await propertyService.deleteProperty(property.id)
      setProperties((prev) => prev.filter((item) => item.id !== property.id))
      await refreshSummary()
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to delete property listing.')))
    } finally {
      setBusyId(null)
    }
  }

  const totalCalls = Object.values(summary?.contact_counts ?? {}).reduce(
    (total, item) => total + item.call,
    0,
  )
  const totalWhatsapp = Object.values(summary?.contact_counts ?? {}).reduce(
    (total, item) => total + item.whatsapp,
    0,
  )
  const todaySl = sriLankaDate()
  const soonSl = sriLankaDate(7)

  const unreadNotifications = notifications.filter((item) => !item.is_read).length

  const handleMarkNotificationRead = async (notificationId: string) => {
    try {
      const updated = await engagementService.markNotificationRead(notificationId)
      setNotifications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch {
      // Non-fatal
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="owner-header">
          <div>
            <span className="eyebrow">{t("Owner Portal")}</span>
            <h1>{t("Owner Dashboard")}</h1>
          </div>
          <div className="owner-header-actions">
            <button
              type="button"
              className={`btn btn-sm ${showNotifications ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setShowNotifications((prev) => !prev)}
            >
              <Bell size={16} />
              <span>{t("Notifications")}</span>
              {unreadNotifications > 0 && (
                <span className="owner-notif-badge">{unreadNotifications}</span>
              )}
            </button>
            <Link to="/owner/inquiries" className="btn btn-secondary btn-sm">
              <MessageSquare size={16} />
              <span>{t("Inquiries")} ({summary?.total_inquiries ?? 0})</span>
            </Link>
            <Link to="/properties/new" className="btn btn-primary btn-sm">
              <Plus size={16} />
              <span>{t("Add Property")}</span>
            </Link>
          </div>
        </section>

        {showNotifications && (
          <section className="panel-card owner-notif-panel" aria-label={t("Notifications")}>
            <div className="panel-header">
              <h2>
                <Bell size={18} /> {t("Notifications")}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowNotifications(false)}
              >
                <X size={15} />
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="panel-hint">{t("No notifications right now.")}</p>
            ) : (
              <div className="owner-notif-list">
                {notifications.map((notif) => (
                  <article
                    key={notif.id}
                    className={`owner-notif-item ${notif.is_read ? '' : 'is-unread'}`}
                  >
                    <div className="owner-notif-item-head">
                      <strong>{notif.title}</strong>
                      <span className="owner-notif-time">
                        {new Date(notif.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <p>{notif.message}</p>
                    {!notif.is_read && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleMarkNotificationRead(notif.id)}
                      >
                        <Check size={14} />
                        <span>{t("Mark as read")}</span>
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="owner-kpi-grid" aria-label={t("Dashboard summary")}>
          <div className="owner-kpi-card">
            <div className="owner-kpi-top">
              <span>{t("Total properties")}</span>
              <Building2 size={16} />
            </div>
            <strong>{summary?.total_properties ?? properties.length}</strong>
          </div>
          <div className="owner-kpi-card is-success">
            <div className="owner-kpi-top">
              <span>{t("Active")}</span>
              <CheckCircle2 size={16} />
            </div>
            <strong>{summary?.active_properties ?? 0}</strong>
          </div>
          <div className="owner-kpi-card is-warning">
            <div className="owner-kpi-top">
              <span>{t("Pending")}</span>
              <Clock size={16} />
            </div>
            <strong>{summary?.pending_approval_properties ?? 0}</strong>
          </div>
          <div className="owner-kpi-card">
            <div className="owner-kpi-top">
              <span>{t("Unavailable")}</span>
              <EyeOff size={16} />
            </div>
            <strong>{summary?.unavailable_properties ?? 0}</strong>
          </div>
          <Link to="/owner/inquiries" className="owner-kpi-card is-link">
            <div className="owner-kpi-top">
              <span>{t("Inquiries")}</span>
              <MessageSquare size={16} />
            </div>
            <strong>
              {summary?.total_inquiries ?? 0}
              {(summary?.unread_inquiries ?? 0) > 0 && (
                <small className="owner-kpi-badge">
                  {summary?.unread_inquiries} {t("new")}
                </small>
              )}
            </strong>
          </Link>
          <div className="owner-kpi-card">
            <div className="owner-kpi-top">
              <span>{t("Phone calls")}</span>
              <Phone size={16} />
            </div>
            <strong>{totalCalls}</strong>
          </div>
          <div className="owner-kpi-card">
            <div className="owner-kpi-top">
              <span>WhatsApp</span>
              <MessageSquare size={16} />
            </div>
            <strong>{totalWhatsapp}</strong>
          </div>
        </section>

        <section className="owner-toolbar">
          <h2 className="owner-toolbar-title">
            {t("My Listings")} <span>({properties.length})</span>
          </h2>
          <select
            aria-label={t("Filter by accommodation type")}
            className="form-control owner-toolbar-select"
            value={selectedType}
            onChange={(e) =>
              setSelectedType(e.target.value as AccommodationType | '')
            }
          >
            <option value="">{t("All accommodation types")}</option>
            {ACCOMMODATION_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.label)}
              </option>
            ))}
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
            <p>{t("Loading your properties...")}</p>
          </div>
        ) : properties.length === 0 ? (
          <section className="empty-state">
            <Building2 size={34} aria-hidden="true" />
            <h2>{t("No properties yet")}</h2>
            <Link to="/properties/new" className="btn btn-primary btn-sm">
              <Plus size={16} />{t("Add Property")}</Link>
          </section>
        ) : (
          <section className="property-grid" aria-label={t("My property listings")}>
            {properties.map((property) => {
              const isPaidActive = Boolean(property.paid_until && property.paid_until >= todaySl)
              const needsPayment = !property.paid_until || property.paid_until < soonSl
              const calls = summary?.contact_counts?.[property.id]?.call ?? 0
              const whatsapp = summary?.contact_counts?.[property.id]?.whatsapp ?? 0

              return (
                <div key={property.id} className="owner-listing-item">
                  <div className="owner-listing-bar">
                    <div className="owner-listing-badges">
                      <span className={`owner-pill is-${property.status}`}>
                        {t(property.status)}
                      </span>
                      <span className="owner-pill is-code">
                        #{property.listing_code}
                      </span>
                      <span className={`owner-pill ${isPaidActive ? 'is-paid' : 'is-unpaid'}`}>
                        {isPaidActive
                          ? `${t("Active until")} ${property.paid_until}`
                          : t("Unpaid")}
                      </span>
                    </div>
                    <div className="owner-listing-stats">
                      <span><Phone size={13} /> {calls}</span>
                      <span><MessageSquare size={13} /> {whatsapp}</span>
                      <Link to={`/properties/${property.id}/edit`} className="owner-photos-link">
                        <Camera size={13} /> {t("Photos")}
                      </Link>
                      {needsPayment && (
                        <a
                          className="btn btn-primary btn-sm owner-pay-btn"
                          href={payLink(property)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Pay LKR {POST_FEE}
                        </a>
                      )}
                    </div>
                  </div>
                  <PropertyCard
                    property={property}
                    showOwnerActions
                    isBusy={busyId === property.id}
                    onToggleAvailability={handleToggleAvailability}
                    onDelete={handleDelete}
                  />
                </div>
              )
            })}
          </section>
        )}
      </div>

      {showPromoPopup && (
        <div className="owner-promo-backdrop" role="dialog" aria-modal="true" aria-label={t('January Free Offer')}>
          <div className="owner-promo-modal">
            <button
              type="button"
              className="owner-promo-close"
              onClick={() => setShowPromoPopup(false)}
              aria-label={t('Dismiss notification')}
            >
              <X size={16} />
            </button>
            <div className="owner-promo-spinner" aria-hidden="true">
              <svg viewBox="0 0 36 36" className="owner-promo-ring">
                <circle className="owner-promo-ring-track" cx="18" cy="18" r="15" />
                <circle className="owner-promo-ring-fill" cx="18" cy="18" r="15" />
              </svg>
            </div>
            <div className="owner-promo-copy">
              <strong>{t('January Free Offer')}</strong>
              <span>{t('Upload your property for free for January month!')}</span>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}