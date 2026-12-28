import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  MapPin,
  Pencil,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  ACCOMMODATION_TYPE_LABELS,
  formatLkr,
} from '../types/property'
import type { Property } from '../types/property'

interface PropertyCardProps {
  property: Property
  showOwnerActions?: boolean
  onToggleAvailability?: (property: Property) => void
  onDelete?: (property: Property) => void
  isBusy?: boolean
}

export function PropertyCard({
  property,
  showOwnerActions = false,
  onToggleAvailability,
  onDelete,
  isBusy = false,
}: PropertyCardProps) {
  const visibleFacilities = property.facilities.slice(0, 4)
  const remainingFacilities = Math.max(
    0,
    property.facilities.length - visibleFacilities.length,
  )
  const coverImage =
    property.images.find((img) => img.is_primary) || property.images[0]

  return (
    <article className="property-card">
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

      <div className="property-card-top">
        <span className="type-badge">
          {ACCOMMODATION_TYPE_LABELS[property.accommodation_type]}
        </span>
        <span
          className={`availability-badge ${
            property.is_available ? 'is-available' : 'is-unavailable'
          }`}
        >
          {property.is_available ? (
            <>
              <CheckCircle2 size={14} /> Available
            </>
          ) : (
            <>
              <XCircle size={14} /> Unavailable
            </>
          )}
        </span>
      </div>

      <h3 className="property-card-title">
        <Link to={`/properties/${property.id}`}>{property.title}</Link>
      </h3>

      <p className="property-card-price">
        <strong>{formatLkr(property.monthly_rent)}</strong>
        <span> / month</span>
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
        <ul className="facility-chips" aria-label="Facilities">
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

        <Link to={`/properties/${property.id}`} className="btn btn-secondary btn-sm">
          View details
          <ArrowRight size={15} />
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
                <ToggleRight size={16} /> Mark Unavailable
              </>
            ) : (
              <>
                <ToggleLeft size={16} /> Mark Available
              </>
            )}
          </button>

          <Link
            to={`/properties/${property.id}/edit`}
            className="btn btn-secondary btn-sm"
          >
            <Pencil size={15} /> Edit
          </Link>

          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => onDelete?.(property)}
            disabled={isBusy}
          >
            <Trash2 size={15} /> Delete
          </button>
        </div>
      )}
    </article>
  )
}
