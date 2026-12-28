import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  Navigation,
  Pencil,
  Phone,
  Route,
  Send,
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
import { useFavourites } from '../context/favouritesContextValue'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import { locationService } from '../services/locationService'
import { propertyService } from '../services/propertyService'
import { updatePageMetadata } from '../services/seo'
import { LANDMARK_CATEGORY_LABELS, LANDMARK_CATEGORY_OPTIONS } from '../types/location'
import type {
  DistanceComparison,
  Landmark,
  LandmarkCategory,
} from '../types/location'
import type { ContactMethod } from '../types/engagement'
import { ACCOMMODATION_TYPE_LABELS, formatLkr } from '../types/property'
import type { Property } from '../types/property'

const CONTACT_METHOD_LABELS: Record<ContactMethod, string> = {
  call: 'Call mobile',
  secondary_call: 'Call secondary number',
  whatsapp: 'WhatsApp',
}

export function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user, isAuthenticated } = useAuth()
  const { isFavourite, toggleFavourite } = useFavourites()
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

  // Inquiry form state
  const [prevUserPhone, setPrevUserPhone] = useState(user?.phone || '')
  const [inquiryPhone, setInquiryPhone] = useState(user?.phone || '')
  const [inquiryMessage, setInquiryMessage] = useState('')
  const [inquiryError, setInquiryError] = useState<string | null>(null)
  const [inquirySuccess, setInquirySuccess] = useState<string | null>(null)
  const [isSendingInquiry, setIsSendingInquiry] = useState(false)

  const [showContactOptions, setShowContactOptions] = useState(false)
  const [contactError, setContactError] = useState<string | null>(null)
  const [isStartingContact, setIsStartingContact] = useState(false)

  // Report listing state
  const [showReportForm, setShowReportForm] = useState(false)
  const [reportReason, setReportReason] = useState('Misleading information')
  const [reportDetails, setReportDetails] = useState('')
  const [reportStatusMsg, setReportStatusMsg] = useState<string | null>(null)

  if ((user?.phone || '') !== prevUserPhone) {
    setPrevUserPhone(user?.phone || '')
    if (!inquiryPhone && user?.phone) {
      setInquiryPhone(user.phone)
    }
  }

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
        if (active) setIsLoading(false)
      })

    locationService
      .listLandmarks()
      .then((res) => {
        if (active) setLandmarks(res.items)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    if (!property) return
    const coverImage =
      property.images.find((image) => image.is_primary) || property.images[0]
    const description =
      property.description?.replace(/\s+/g, ' ').trim() ||
      `${property.title} in ${property.town}, ${property.district}. View rent, facilities, location, and contact options.`

    updatePageMetadata({
      title: `${property.title} in ${property.town} | Nawathena`,
      description: description.slice(0, 160),
      canonicalPath: window.location.pathname,
      image: coverImage?.image_url,
    })
  }, [property])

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
    if (!property || !selectedLandmark) return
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
  const ownerContactMethods: ContactMethod[] = property?.owner
    ? [
        ...(property.owner.has_mobile_number ? (['call'] as const) : []),
        ...(property.owner.has_secondary_number ? (['secondary_call'] as const) : []),
        ...(property.owner.has_whatsapp_number ? (['whatsapp'] as const) : []),
      ]
    : []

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
      navigate('/owner/dashboard', { replace: true })
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete property listing.'))
      setIsBusy(false)
    }
  }

  const handleSendInquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!property) return
    setInquiryError(null)
    setInquirySuccess(null)

    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: `/properties/${property.id}` } } })
      return
    }

    setIsSendingInquiry(true)
    try {
      await engagementService.sendInquiry({
        property_id: property.id,
        sender_phone: inquiryPhone.trim() || undefined,
        message: inquiryMessage.trim(),
      })
      setInquirySuccess(
        'Your inquiry has been sent to the property owner. You can track it in My Inquiries.',
      )
      setInquiryMessage('')
    } catch (err) {
      setInquiryError(
        extractApiErrorMessage(err, 'Unable to send inquiry. Please check your message and phone number.'),
      )
    } finally {
      setIsSendingInquiry(false)
    }
  }

  const handleOwnerContact = async (method: ContactMethod) => {
    if (!property) return
    setContactError(null)
    setIsStartingContact(true)
    try {
      const contact = await engagementService.contactPropertyOwner(property.id, method)
      window.location.assign(contact.url)
    } catch (err) {
      setContactError(
        extractApiErrorMessage(err, 'Unable to start contact with the property owner.'),
      )
    } finally {
      setIsStartingContact(false)
    }
  }

  const handleContactButton = () => {
    if (ownerContactMethods.length > 1) {
      setShowContactOptions(true)
      return
    }
    const [method] = ownerContactMethods
    if (method) void handleOwnerContact(method)
  }

  const handleSubmitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!property) return
    setReportStatusMsg(null)
    try {
      await engagementService.reportProperty(property.id, {
        reason: reportReason,
        details: reportDetails.trim() || undefined,
      })
      setReportStatusMsg('Thank you. Your report has been submitted for admin review.')
      setReportDetails('')
      setShowReportForm(false)
    } catch (err) {
      setReportStatusMsg(extractApiErrorMessage(err, 'Failed to submit report.'))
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

  const saved = isFavourite(property.id)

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

          <div className="detail-owner-actions">
            {!isOwner && (
              <>
                <button
                  type="button"
                  className={`btn btn-sm ${saved ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    if (!isAuthenticated) {
                      navigate('/login', { state: { from: { pathname: `/properties/${property.id}` } } })
                      return
                    }
                    void toggleFavourite(property.id)
                  }}
                >
                  <Heart size={15} fill={saved ? 'currentColor' : 'none'} />
                  {saved ? 'Saved' : 'Save Favourite'}
                </button>
                {isAuthenticated && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowReportForm((prev) => !prev)}
                  >
                    <Flag size={15} /> Report
                  </button>
                )}
              </>
            )}

            {isOwner && (
              <>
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
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {reportStatusMsg && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={18} />
            <span>{reportStatusMsg}</span>
          </div>
        )}

        {showReportForm && (
          <form className="panel-card space-y-3" onSubmit={handleSubmitReport}>
            <h2 className="text-base font-bold m-0">Report this listing</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <select
                className="form-control"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
              >
                <option value="Misleading information">Misleading information</option>
                <option value="Incorrect rental price">Incorrect rental price</option>
                <option value="Property already rented">Property already rented</option>
                <option value="Inappropriate or duplicate listing">Inappropriate or duplicate listing</option>
              </select>
              <input
                type="text"
                className="form-control"
                placeholder="Additional details (optional)"
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowReportForm(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-danger btn-sm">
                Submit Report
              </button>
            </div>
          </form>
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
                    <dt>Contact</dt>
                    <dd className="flex flex-col items-start gap-2">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleContactButton}
                        disabled={!ownerContactMethods.length || isStartingContact}
                      >
                        <Phone size={15} />
                        {isStartingContact
                          ? 'Connecting...'
                          : ownerContactMethods.length
                            ? 'Contact owner'
                            : 'No contact number provided'}
                      </button>
                      {showContactOptions && (
                        <div className="flex flex-wrap gap-2" aria-label="Choose contact method">
                          {ownerContactMethods.map((method) => (
                            <button
                              key={method}
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void handleOwnerContact(method)}
                              disabled={isStartingContact}
                            >
                              {method === 'whatsapp' ? (
                                <MessageSquare size={15} />
                              ) : (
                                <Phone size={15} />
                              )}
                              {CONTACT_METHOD_LABELS[method]}
                            </button>
                          ))}
                        </div>
                      )}
                      {contactError && (
                        <span className="text-sm text-red-600" role="alert">
                          {contactError}
                        </span>
                      )}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </section>
        </div>

        {!isOwner && (
          <section className="panel-card">
            <h2>
              <MessageSquare size={19} /> Send Inquiry to Property Owner
            </h2>
            {!isAuthenticated ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="panel-hint m-0">
                  Sign in as a customer to message the property owner and track your
                  inquiry history securely.
                </p>
                <Link
                  to="/login"
                  state={{ from: { pathname: `/properties/${property.id}` } }}
                  className="btn btn-primary btn-sm"
                >
                  Sign in to inquire
                </Link>
              </div>
            ) : (
              <form className="space-y-3" onSubmit={handleSendInquiry}>
                {inquiryError && (
                  <div className="alert alert-error" role="alert">
                    <AlertCircle size={18} />
                    <span>{inquiryError}</span>
                  </div>
                )}
                {inquirySuccess && (
                  <div className="alert alert-success" role="status">
                    <CheckCircle2 size={18} />
                    <span>{inquirySuccess}</span>
                  </div>
                )}
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="field-group">
                    <label htmlFor="inq-phone">Contact phone</label>
                    <input
                      id="inq-phone"
                      type="tel"
                      className="form-control"
                      placeholder="+94 77 123 4567"
                      value={inquiryPhone}
                      onChange={(e) => setInquiryPhone(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group md:col-span-2">
                    <label htmlFor="inq-msg">Your message</label>
                    <input
                      id="inq-msg"
                      type="text"
                      className="form-control"
                      placeholder="Ask about availability, viewing times, or monthly utilities..."
                      value={inquiryMessage}
                      onChange={(e) => setInquiryMessage(e.target.value)}
                      minLength={5}
                      required
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={isSendingInquiry}
                  >
                    <Send size={15} />
                    {isSendingInquiry ? 'Sending...' : 'Send Inquiry'}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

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
