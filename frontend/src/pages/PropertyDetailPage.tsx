import { useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ToggleLeft,
  ToggleRight,
  Trash2,
  User as UserIcon,
  Users,
  XCircle,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { propertyService } from '../services/propertyService'
import { ACCOMMODATION_TYPE_LABELS, formatLkr } from '../types/property'
import type { Property } from '../types/property'

export function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [property, setProperty] = useState<Property | null>(null)
  const [selectedImageId, setSelectedImageId] = useState<number | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    let active = true

    propertyService
      .getProperty(id)
      .then((data) => {
        if (active) {
          setError(null)
          setProperty(data)
          const cover = data.images.find((img) => img.is_primary) || data.images[0]
          setSelectedImageId(cover ? cover.id : null)
        }
      })
      .catch((err) => {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load property details.'))
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [id])

  const isOwner = Boolean(
    user && property && user.role === 'owner' && user.id === property.owner_id,
  )

  const handleToggleAvailability = async () => {
    if (!property) return
    setIsBusy(true)
    setError(null)
    try {
      const updated = await propertyService.updateAvailability(
        property.id,
        !property.is_available,
      )
      setProperty(updated)
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update availability.'))
    } finally {
      setIsBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!property) return
    const confirmed = window.confirm(
      `Delete "${property.title}"? This action cannot be undone.`,
    )
    if (!confirmed) return

    setIsBusy(true)
    setError(null)
    try {
      await propertyService.deleteProperty(property.id)
      navigate('/my-properties', { replace: true })
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete property listing.'))
      setIsBusy(false)
    }
  }

  if (isLoading) {
    return (
      <div className="page-loading" role="status">
        <div className="spinner" aria-hidden="true" />
        <p>Loading property details...</p>
      </div>
    )
  }

  if (error && !property) {
    return (
      <main className="catalog-page">
        <div className="container catalog-stack">
          <Link to="/properties" className="back-link">
            <ArrowLeft size={16} /> Back to properties
          </Link>
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        </div>
      </main>
    )
  }

  if (!property) {
    return null
  }

  const activeImage =
    property.images.find((img) => img.id === selectedImageId) ||
    property.images.find((img) => img.is_primary) ||
    property.images[0]

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <div className="detail-nav-row">
          <div className="detail-nav-links">
            <Link to="/properties" className="back-link">
              <ArrowLeft size={16} /> Back to all properties
            </Link>
            <Link
              to={`/properties?town=${encodeURIComponent(property.town)}`}
              className="back-link"
            >
              More in {property.town}
            </Link>
          </div>
          {isOwner && (
            <div className="detail-owner-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleToggleAvailability}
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
                <Pencil size={15} /> Edit Listing
              </Link>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleDelete}
                disabled={isBusy}
              >
                <Trash2 size={15} /> Delete
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {property.images.length > 0 && activeImage && (
          <section className="gallery-card" aria-label="Property gallery">
            <div className="gallery-main">
              <img src={activeImage.image_url} alt={property.title} />
              <span className="photo-count-pill">
                {property.images.findIndex((img) => img.id === activeImage.id) + 1} /{' '}
                {property.images.length}
              </span>
            </div>
            {property.images.length > 1 && (
              <div className="gallery-thumbs">
                {property.images.map((image, index) => (
                  <button
                    key={image.id}
                    type="button"
                    className={`gallery-thumb ${image.id === activeImage.id ? 'is-active' : ''}`}
                    onClick={() => setSelectedImageId(image.id)}
                    aria-label={`View photo ${index + 1}`}
                  >
                    <img
                      src={image.image_url}
                      alt={`${property.title} thumbnail ${index + 1}`}
                    />
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="detail-hero-card">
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
                  <CheckCircle2 size={14} /> Available now
                </>
              ) : (
                <>
                  <XCircle size={14} /> Currently unavailable
                </>
              )}
            </span>
          </div>

          <h1>{property.title}</h1>

          <p className="detail-address">
            <MapPin size={18} aria-hidden="true" />
            <span>
              {property.address}, {property.town}, {property.district}
            </span>
          </p>

          <div className="detail-pricing-row">
            <div>
              <small>Monthly rent</small>
              <strong>{formatLkr(property.monthly_rent)}</strong>
            </div>
            <div>
              <small>Security deposit</small>
              <strong>
                {property.security_deposit !== null
                  ? formatLkr(property.security_deposit)
                  : 'Not specified'}
              </strong>
            </div>
            <div>
              <small>Max occupants</small>
              <strong className="inline-meta">
                <Users size={16} />{' '}
                {property.max_occupants !== null
                  ? `${property.max_occupants} ${property.max_occupants === 1 ? 'person' : 'people'}`
                  : 'Flexible'}
              </strong>
            </div>
          </div>
        </section>

        <div className="dashboard-grid">
          <section className="panel-card">
            <h2>Description &amp; Facilities</h2>
            <p className="detail-description">
              {property.description || 'No additional description provided.'}
            </p>

            <h3 className="subhead">Available facilities</h3>
            {property.facilities.length > 0 ? (
              <ul className="facility-chips">
                {property.facilities.map((facility) => (
                  <li key={facility}>{facility}</li>
                ))}
              </ul>
            ) : (
              <p className="panel-hint">No facilities listed yet.</p>
            )}
          </section>

          <section className="panel-card">
            <h2>Location &amp; Owner Contact</h2>
            <dl className="profile-list">
              <div>
                <dt>District</dt>
                <dd>{property.district}</dd>
              </div>
              <div>
                <dt>Town / Area</dt>
                <dd>{property.town}</dd>
              </div>
              <div>
                <dt>Street address</dt>
                <dd>{property.address}</dd>
              </div>
              <div>
                <dt>Coordinates</dt>
                <dd>
                  {property.latitude.toFixed(4)}, {property.longitude.toFixed(4)}
                </dd>
              </div>
              {property.owner && (
                <>
                  <div>
                    <dt>Property owner</dt>
                    <dd className="inline-meta">
                      <UserIcon size={15} /> {property.owner.full_name}
                    </dd>
                  </div>
                  <div>
                    <dt>Owner email</dt>
                    <dd className="inline-meta">
                      <Mail size={15} /> {property.owner.email}
                    </dd>
                  </div>
                  <div>
                    <dt>Owner phone</dt>
                    <dd className="inline-meta">
                      <Phone size={15} /> {property.owner.phone || 'Not provided'}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </section>
        </div>
      </div>
    </main>
  )
}
