import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Building2,
  MessageSquare,
  Plus,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import { propertyService } from '../services/propertyService'
import type { OwnerDashboardSummary } from '../types/engagement'
import { ACCOMMODATION_TYPE_OPTIONS } from '../types/property'
import type { AccommodationType, Property } from '../types/property'

const ADMIN_WHATSAPP = '94751630721'
const MONTHLY_FEE = 300

function sriLankaDate(daysAhead = 0) {
  return new Date(Date.now() + daysAhead * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })
}

function payLink(property: Property) {
  const text = `Hello, I want to pay LKR ${MONTHLY_FEE} for my Nawathena listing.\nListing ID: ${property.listing_code}\nTitle: ${property.title}\nI will attach my payment screenshot or bank slip.`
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

  useEffect(() => {
    let active = true
    Promise.all([
      propertyService.listMyProperties({
        accommodation_type: selectedType,
        limit: 100,
        offset: 0,
      }),
      engagementService.getOwnerSummary(),
    ])
      .then(([propsRes, summaryRes]) => {
        if (active) {
          setError(null)
          setProperties(propsRes.items)
          setSummary(summaryRes)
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

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Owner Portal")}</span>
            <h1>{t("Property Owner Dashboard")}</h1>
            <p>{t("Manage your accommodation listings, availability, Cloudinary photos, customer inquiries, and monthly listing payments.")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/owner/inquiries" className="btn btn-secondary btn-sm">
              <MessageSquare size={16} /> Inquiries ({summary?.total_inquiries ?? 0})
            </Link>
            <Link to="/properties/new" className="btn btn-primary btn-sm">
              <Plus size={16} />{t("Add Property")}</Link>
          </div>
        </section>

        {/* Owner KPI Grid */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="stat-box">
            <span>{t("Total properties")}</span>
            <strong>{summary?.total_properties ?? properties.length}</strong>
          </div>
          <div className="stat-box">
            <span>{t("Active properties")}</span>
            <strong className="text-[#047857]">{summary?.active_properties ?? 0}</strong>
          </div>
          <div className="stat-box">
            <span>{t("Pending approval")}</span>
            <strong className="text-[#b45309]">{summary?.pending_approval_properties ?? 0}</strong>
          </div>
          <div className="stat-box">
            <span>{t("Unavailable")}</span>
            <strong className="text-slate-600">{summary?.unavailable_properties ?? 0}</strong>
          </div>
          <Link to="/owner/inquiries" className="stat-box no-underline hover:border-[#0f766e]">
            <span>{t("Customer inquiries")}</span>
            <strong>
              {summary?.total_inquiries ?? 0}
              {(summary?.unread_inquiries ?? 0) > 0 && (
                <small className="ml-1.5 text-xs font-semibold text-[#0f766e]">
                  ({summary?.unread_inquiries} new)
                </small>
              )}
            </strong>
          </Link>
          <div className="stat-box">
            <span>{t("Phone calls")}</span>
            <strong>
              {Object.values(summary?.contact_counts ?? {}).reduce((total, item) => total + item.call, 0)}
            </strong>
          </div>
          <div className="stat-box">
            <span>WhatsApp</span>
            <strong>
              {Object.values(summary?.contact_counts ?? {}).reduce((total, item) => total + item.whatsapp, 0)}
            </strong>
          </div>
        </section>

        <section className="panel-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-slate-600">{t("Filter your listings by accommodation category or jump directly to edit details and manage photos.")}</div>
          <select
            aria-label={t("Filter by accommodation type")}
            className="form-control sm:w-64"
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
            <h2>{t("You have not added any properties yet")}</h2>
            <p>{t("Publish your first boarding room, annex, apartment, house, hostel, or guest house listing — your first listing gets a free month.")}</p>
            <Link to="/properties/new" className="btn btn-primary btn-sm">
              <Plus size={16} />{t("Add your first property")}</Link>
          </section>
        ) : (
          <section className="property-grid" aria-label={t("My property listings")}>
            {properties.map((property) => (
              <div key={property.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="text-slate-500">{t("Moderation:")}<strong className="uppercase">{t(property.status)}</strong>
                  </span>
                  <Link to={`/properties/${property.id}/edit`} className="font-semibold">{t("Manage photos")}</Link>
                </div>
                <p className="m-0 px-1 text-xs text-slate-600">
                  {t("Phone calls")}: <strong>{summary?.contact_counts?.[property.id]?.call ?? 0}</strong>
                  {' · '}WhatsApp: <strong>{summary?.contact_counts?.[property.id]?.whatsapp ?? 0}</strong>
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                  <span>
                    Listing ID: <strong>#{property.listing_code}</strong>
                    {' · '}
                    {property.paid_until && property.paid_until >= sriLankaDate()
                      ? `Active until ${property.paid_until}`
                      : 'Not paid: hidden from customers'}
                  </span>
                  {(!property.paid_until || property.paid_until < sriLankaDate(7)) && (
                    <a className="btn btn-primary btn-sm" href={payLink(property)} target="_blank" rel="noreferrer">
                      Pay LKR {MONTHLY_FEE}
                    </a>
                  )}
                </div>
                <PropertyCard
                  property={property}
                  showOwnerActions
                  isBusy={busyId === property.id}
                  onToggleAvailability={handleToggleAvailability}
                  onDelete={handleDelete}
                />
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  )
}