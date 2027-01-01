import { useLanguage } from '../i18n/useLanguage'
import { useState } from 'react'
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Compass,
  Heart,
  MapPin,
  Pencil,
  Share2,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { useFavourites } from '../context/favouritesContextValue'
import { copyListingUrl } from '../services/propertyService'
import { ACCOMMODATION_TYPE_LABELS, formatLkr } from '../types/property'
import type { Property } from '../types/property'

interface PropertyCardProps {
  property: Property
  showOwnerActions?: boolean
  onToggleAvailability?: (property: Property) => void
  onDelete?: (property: Property) => void
  isBusy?: boolean
  variant?: 'default' | 'featured'
}

export function PropertyCard({
  property,
  showOwnerActions = false,
  onToggleAvailability,
  onDelete,
  isBusy = false,
  variant = 'default',
}: PropertyCardProps) {
  const { t } = useLanguage()
  const { isAuthenticated, user } = useAuth()
  const { isFavourite, toggleFavourite } = useFavourites()
  const navigate = useNavigate()
  const [favPending, setFavPending] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)

  const saved = isFavourite(property.id)
  const visibleFacilities = property.facilities.slice(0, 4)
  const remainingFacilities = Math.max(
    0,
    property.facilities.length - visibleFacilities.length,
  )
  const coverImage =
    property.images.find((img) => img.is_primary) || property.images[0]
  const availabilityStatus =
    property.availability_status ||
    (property.is_available ? 'available' : 'not_available')
  const availabilityLabel =
    availabilityStatus === 'pre_booked'
      ? t('Pre-booked')
      : availabilityStatus === 'available'
        ? t('Available')
        : t('Unavailable')

  const handleToggleFavourite = async (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: `/properties/${property.id}` } } })
      return
    }
    setFavPending(true)
    try {
      await toggleFavourite(property.id)
    } catch {
      // Keep UI state unchanged when toggling favourites fails.
    } finally {
      setFavPending(false)
    }
  }

  if (variant === 'featured') {
    return (
      <article className="nw-card">
        <Link to={`/properties/${property.id}`} className="nw-card-media">
          {coverImage ? (
            <img src={coverImage.image_url} alt={property.title} loading="lazy" />
          ) : (
            <img className="nw-card-empty" src="/assets/logos/app_icon.png" alt="" />
          )}
        </Link>
        {(!user || user.role !== 'owner' || user.id !== property.owner_id) && (
          <button
            type="button"
            className={`nw-card-fav ${saved ? 'is-saved' : ''}`}
            onClick={handleToggleFavourite}
            disabled={favPending}
            aria-label={saved ? t('Remove from favourites') : t('Save to favourites')}
          >
            <Heart size={18} fill={saved ? 'currentColor' : 'none'} />
          </button>
        )}
        <span className={`availability-badge nw-card-status ${availabilityStatus === 'available' ? 'is-available' : 'is-unavailable'}`}>
          {availabilityLabel}
        </span>
        <div className="nw-card-body">
          <div>
            <h3><Link to={`/properties/${property.id}`}>{property.title}</Link></h3>
            <p>
              <img src="/assets/utility/location.png" alt="" />
              {property.town}, {property.district}
            </p>
          </div>
          <div className="nw-card-price">
            <strong>{formatLkr(property.monthly_rent)}</strong>
            <span>{t("/ month")}</span>
          </div>
        </div>
        <ul className="nw-card-meta">
          {property.max_occupants !== null && (
            <li><img src="/assets/utility/beds.png" alt="" /> Max {property.max_occupants}</li>
          )}
          {visibleFacilities.slice(0, 2).map((facility) => (
            <li key={facility}>
              {facility === 'Wi-Fi' && <img src="/assets/utility/wifi.png" alt="" />}
              {facility}
            </li>
          ))}
        </ul>
      </article>
    )
  }

  return (
    <article className="property-card">
      <div className="relative">
        <Link to={`/properties/${property.id}`} className="property-card-media">
          {coverImage ? (
            <img src={coverImage.image_url} alt={property.title} loading="lazy" />
          ) : (
            <div className="property-card-placeholder" aria-hidden="true">
              <Building2 size={28} />
            </div>
          )}
          {property.images.length > 1 && (
            <span className="photo-count-pill">{property.images.length} photos</span>
          )}
        </Link>

        {(!user || user.role !== 'owner' || user.id !== property.owner_id) && (
          <button
            type="button"
            className={`absolute top-0 right-0 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border shadow-sm transition ${saved
                ? 'border-rose-200 bg-rose-50 text-rose-600'
                : 'border-slate-200 bg-white/95 text-slate-600 hover:text-rose-600'
              }`}
            onClick={handleToggleFavourite}
            disabled={favPending}
            aria-label={saved ? t('Remove from favourites') : t('Save to favourites')}
            title={saved ? t('Remove from favourites') : t('Save to favourites')}
          >
            <Heart size={16} fill={saved ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      <div className="property-card-top">
        <span className="type-badge">
          {t(ACCOMMODATION_TYPE_LABELS[property.accommodation_type])}
        </span>
        <span
          className={`availability-badge ${availabilityStatus === 'available' ? 'is-available' : 'is-unavailable'
            }`}
        >
          {availabilityStatus === 'available' ? (
            <>
              <CheckCircle2 size={14} />{t("Available")}</>
          ) : availabilityStatus === 'pre_booked' ? (
            <>
              <ToggleRight size={14} />{t("Pre-booked")}</>
          ) : (
            <>
              <XCircle size={14} />{t("Unavailable")}</>
          )}
        </span>
      </div>

      <h3 className="property-card-title">
        <Link to={`/properties/${property.id}`}>{property.title}</Link>
      </h3>

      <p className="property-card-price">
        <strong>{formatLkr(property.monthly_rent)}</strong>
        <span>{' ' }{t("/ month")}</span>
      </p>

      <p className="property-card-location">
        <MapPin size={15} aria-hidden="true" />
        <span>
          {property.town}, {property.district}
        </span>
      </p>

      {property.straight_line_distance_km !== undefined &&
        property.straight_line_distance_km !== null && (
          <p className="property-card-distance">
            <Compass size={14} aria-hidden="true" />
            <span>
              <strong>{property.straight_line_distance_km.toFixed(2)} km</strong>{' '}
              straight-line from landmark
            </span>
          </p>
        )}

      {property.description && (
        <p className="property-card-desc">{property.description}</p>
      )}

      {property.facilities.length > 0 && (
        <ul className="facility-chips" aria-label={t("Facilities")}>
          {visibleFacilities.map((facility) => (
            <li key={facility}>{facility}</li>
          ))}
          {remainingFacilities > 0 && <li>+{remainingFacilities} more</li>}
        </ul>
      )}

      <div className="property-card-footer">
        <div className="property-meta-left">
          {property.max_occupants !== null && (
            <span className="occupants-meta">
              <Users size={14} /> Max {property.max_occupants}
            </span>
          )}
        </div>

        <Link to={`/properties/${property.id}`} className="btn btn-secondary btn-sm">{t("View details")}<ArrowRight size={15} />
        </Link>
      </div>

      {showOwnerActions && (
        <div className="owner-card-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onToggleAvailability?.(property)}
            disabled={isBusy}
          >
            {property.is_available ? (
              <>
                <ToggleRight size={16} />{t("Mark Unavailable")}</>
            ) : (
              <>
                <ToggleLeft size={16} />{t("Mark Available")}</>
            )}
          </button>

          <Link
            to={`/properties/${property.id}/edit`}
            className="btn btn-secondary btn-sm"
          >
            <Pencil size={15} />{t("Edit")}</Link>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              void copyListingUrl(property.id).then((ok) => {
                if (!ok) return
                setCopiedLink(true)
                window.setTimeout(() => setCopiedLink(false), 2000)
              })
            }}
          >
            {copiedLink ? <Check size={15} /> : <Share2 size={15} />}
            {copiedLink ? t('Copied!') : t('Share Link')}
          </button>

          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => onDelete?.(property)}
            disabled={isBusy}
          >
            <Trash2 size={15} />{t("Delete")}</button>
        </div>
      )}
    </article>
  )
}
