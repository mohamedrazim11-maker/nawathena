import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Mail,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Route,
  ToggleLeft,
  ToggleRight,
  Trash2,
  User as UserIcon,
  Users,
  XCircle,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PropertyMap } from '../components/PropertyMap'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { locationService } from '../services/locationService'
import { propertyService } from '../services/propertyService'
import { LANDMARK_CATEGORY_LABELS, LANDMARK_CATEGORY_OPTIONS } from '../types/location'
import type {
  DistanceComparison,
  Landmark,
  LandmarkCategory,
} from '../types/location'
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

  const [landmarks, setLandmarks] = useState<Landmark[]>([])
  const [landmarkCategory, setLandmarkCategory] = useState<LandmarkCategory | ''>('')
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>('')
  const [routeProfile, setRouteProfile] = useState<'driving' | 'walking'>('driving')
  const [distanceComparison, setDistanceComparison] =
    useState<DistanceComparison | null>(null)
  const [isLoadingDistance, setIsLoadingDistance] = useState(false)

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

    locationService
      .listLandmarks()
      .then((res) => {
        if (active) setLandmarks(res.items)
      })
      .catch(() => {
        // Non-fatal; landmarks dropdown stays empty if unavailable.
      })

    return () => {
      active = false
    }
  }, [id])

  const filteredLandmarks = useMemo(
    () =>
      landmarkCategory
        ? landmarks.filter((item) => item.category === landmarkCategory)
        : landmarks,
    [landmarks, landmarkCategory],
  )

  const selectedLandmark = useMemo(
    () =>
      landmarks.find((item) => String(item.id) === selectedLandmarkId) || null,
    [landmarks, selectedLandmarkId],
  )

  useEffect(() => {
    if (!property || !selectedLandmark) {
      return
    }
    let active = true

    locationService
      .compareDistances({
        origin_lat: selectedLandmark.latitude,
        origin_lon: selectedLandmark.longitude,
        dest_lat: property.latitude,
        dest_lon: property.longitude,
        profile: routeProfile,
      })
      .then((comparison) => {
        if (active) setDistanceComparison(comparison)
      })
      .catch(() => {
        if (active) setDistanceComparison(null)
      })
      .finally(() => {
        if (active) setIsLoadingDistance(false)
      })

    return () => {
      active = false
    }
  }, [property, selectedLandmark, routeProfile])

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

        <section className="panel-card map-comparison-section">
          <div className="panel-header">
            <h2>
              <Navigation size={19} /> Map Location &amp; Landmark Distance
            </h2>
          </div>

          <div className="landmark-check-controls">
            <select
              aria-label="Landmark category"
              value={landmarkCategory}
              onChange={(e) => {
                setLandmarkCategory(e.target.value as LandmarkCategory | '')
                setSelectedLandmarkId('')
                setDistanceComparison(null)
              }}
            >
              <option value="">All landmark types</option>
              {LANDMARK_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Select landmark to measure distance"
              value={selectedLandmarkId}
              onChange={(e) => {
                const val = e.target.value
                setSelectedLandmarkId(val)
                if (val) {
                  setIsLoadingDistance(true)
                } else {
                  setDistanceComparison(null)
                }
              }}
            >
              <option value="">
                Select a university, hospital, workplace, station, or bus terminal...
              </option>
              {filteredLandmarks.map((lm) => (
                <option key={lm.id} value={lm.id}>
                  {lm.name} ({LANDMARK_CATEGORY_LABELS[lm.category]} · {lm.district})
                </option>
              ))}
            </select>

            <select
              aria-label="Travel mode"
              value={routeProfile}
              onChange={(e) => {
                setRouteProfile(e.target.value as 'driving' | 'walking')
                if (selectedLandmarkId) setIsLoadingDistance(true)
              }}
            >
              <option value="driving">Driving route</option>
              <option value="walking">Walking route</option>
            </select>
          </div>

          {isLoadingDistance && (
            <p className="panel-hint">Calculating PostGIS &amp; OpenStreetMap distances...</p>
          )}

          {distanceComparison && selectedLandmark && (
            <div className="distance-comparison-grid">
              <div className="distance-card distance-card--straight">
                <div className="distance-card-title">
                  <Compass size={17} />
                  <span>Straight-Line Distance</span>
                </div>
                <strong>
                  {distanceComparison.straight_line_distance_km.toFixed(2)} km
                </strong>
                <small>
                  Direct geodesic distance ({distanceComparison.straight_line_method}).
                  Shown as dashed orange line.
                </small>
              </div>

              <div className="distance-card distance-card--route">
                <div className="distance-card-title">
                  <Route size={17} />
                  <span>Actual Route Distance ({distanceComparison.profile})</span>
                </div>
                <strong>
                  {distanceComparison.route_available &&
                  distanceComparison.route_distance_km !== null
                    ? `${distanceComparison.route_distance_km.toFixed(2)} km`
                    : 'Unavailable'}
                </strong>
                <small>
                  {distanceComparison.route_available &&
                  distanceComparison.route_duration_minutes !== null
                    ? `Estimated ${distanceComparison.route_duration_minutes} min via OpenStreetMap roads. Shown as solid teal line.`
                    : distanceComparison.message ||
                      'Road route could not be fetched right now.'}
                </small>
              </div>
            </div>
          )}

          <PropertyMap
            properties={[property]}
            landmark={selectedLandmark}
            selectedPropertyId={property.id}
            distanceComparison={distanceComparison}
            height={360}
          />
        </section>
      </div>
    </main>
  )
}
