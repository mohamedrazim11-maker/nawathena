import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowLeft, Plus, Save, X } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { LocationPickerMap } from '../components/LocationPickerMap'
import { PropertyImageManager } from '../components/PropertyImageManager'
import type { QueuedImageItem } from '../components/PropertyImageManager'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { propertyService } from '../services/propertyService'
import {
  ACCOMMODATION_TYPE_OPTIONS,
  COMMON_FACILITIES,
  SRI_LANKA_DISTRICT_COORDS,
} from '../types/property'
import type {
  AccommodationType,
  PropertyCreatePayload,
  PropertyImage,
} from '../types/property'

export function PropertyFormPage() {
  const { t } = useLanguage()
  const { id } = useParams<{ id: string }>()
  const isEditMode = Boolean(id)
  const { user } = useAuth()
  const navigate = useNavigate()

  const [isLoadingInitial, setIsLoadingInitial] = useState(isEditMode)
  const [ownershipError, setOwnershipError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [title, setTitle] = useState('')
  const [accommodationType, setAccommodationType] =
    useState<AccommodationType>('student_boarding')
  const [monthlyRent, setMonthlyRent] = useState('')
  const [securityDeposit, setSecurityDeposit] = useState('')
  const [district, setDistrict] = useState('Colombo')
  const [town, setTown] = useState('')
  const [address, setAddress] = useState('')
  const [latitude, setLatitude] = useState('6.9271')
  const [longitude, setLongitude] = useState('79.8612')
  const [maxOccupants, setMaxOccupants] = useState('')
  const [isAvailable, setIsAvailable] = useState(true)
  const [facilities, setFacilities] = useState<string[]>(['Wi-Fi'])
  const [customFacility, setCustomFacility] = useState('')
  const [description, setDescription] = useState('')
  const [existingImages, setExistingImages] = useState<PropertyImage[]>([])
  const [queuedImages, setQueuedImages] = useState<QueuedImageItem[]>([])

  useEffect(() => {
    if (!id) return
    let active = true

    propertyService
      .getProperty(id)
      .then((prop) => {
        if (!active) return
        if (user && prop.owner_id !== user.id) {
          setOwnershipError(
            'You can only edit property listings that belong to your account.',
          )
          return
        }
        setTitle(prop.title)
        setAccommodationType(prop.accommodation_type)
        setMonthlyRent(String(prop.monthly_rent))
        setSecurityDeposit(
          prop.security_deposit !== null ? String(prop.security_deposit) : '',
        )
        setDistrict(prop.district)
        setTown(prop.town)
        setAddress(prop.address)
        setLatitude(String(prop.latitude))
        setLongitude(String(prop.longitude))
        setMaxOccupants(
          prop.max_occupants !== null ? String(prop.max_occupants) : '',
        )
        setIsAvailable(prop.is_available)
        setFacilities(prop.facilities)
        setDescription(prop.description || '')
        setExistingImages(prop.images)
      })
      .catch((err) => {
        if (active) {
          setOwnershipError(
            extractApiErrorMessage(err, t('Unable to load property for editing.')),
          )
        }
      })
      .finally(() => {
        if (active) setIsLoadingInitial(false)
      })

    return () => {
      active = false
    }
  }, [id, user, t])

  const handleDistrictChange = (selectedDistrict: string) => {
    setDistrict(selectedDistrict)
    const coords = SRI_LANKA_DISTRICT_COORDS[selectedDistrict]
    if (coords && !isEditMode) {
      setLatitude(String(coords.latitude))
      setLongitude(String(coords.longitude))
    }
  }

  const toggleFacility = (facility: string) => {
    setFacilities((prev) =>
      prev.some((item) => item.toLowerCase() === facility.toLowerCase())
        ? prev.filter((item) => item.toLowerCase() !== facility.toLowerCase())
        : [...prev, facility],
    )
  }

  const handleAddCustomFacility = () => {
    const cleaned = customFacility.trim()
    if (!cleaned) return
    if (!facilities.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      setFacilities((prev) => [...prev, cleaned])
    }
    setCustomFacility('')
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)

    const parsedRent = Number(monthlyRent)
    if (!Number.isFinite(parsedRent) || parsedRent <= 0) {
      setSubmitError(t('Monthly rent must be a positive amount in LKR.'))
      return
    }

    const parsedLat = Number(latitude)
    const parsedLng = Number(longitude)
    if (
      !Number.isFinite(parsedLat) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      !Number.isFinite(parsedLng) ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setSubmitError(t('Please enter valid latitude (-90..90) and longitude (-180..180).'))
      return
    }

    const payload: PropertyCreatePayload = {
      title: title.trim(),
      description: description.trim() || null,
      accommodation_type: accommodationType,
      monthly_rent: parsedRent,
      security_deposit: securityDeposit.trim() ? Number(securityDeposit) : null,
      district: district.trim(),
      town: town.trim(),
      address: address.trim(),
      latitude: parsedLat,
      longitude: parsedLng,
      facilities,
      max_occupants: maxOccupants.trim() ? Number(maxOccupants) : null,
      is_available: isAvailable,
    }

    setIsSubmitting(true)
    try {
      const saved =
        isEditMode && id
          ? await propertyService.updateProperty(id, payload)
          : await propertyService.createProperty(payload)

      if (queuedImages.length > 0) {
        await propertyService.uploadPropertyImages(
          saved.id,
          queuedImages.map((item) => item.file),
        )
        for (const item of queuedImages) {
          URL.revokeObjectURL(item.previewUrl)
        }
        setQueuedImages([])
      }

      navigate(`/properties/${saved.id}`, { replace: true })
    } catch (err) {
      setSubmitError(
        extractApiErrorMessage(err, t('Failed to save property listing.')),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoadingInitial) {
    return (
      <div className="page-loading" role="status">
        <div className="spinner" aria-hidden="true" />
        <p>{t("Loading listing editor...")}</p>
      </div>
    )
  }

  if (ownershipError) {
    return (
      <main className="catalog-page">
        <div className="container catalog-stack">
          <Link to="/my-properties" className="back-link">
            <ArrowLeft size={16} />{t("Back to My Properties")}</Link>
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{ownershipError}</span>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-page">
      <div className="container form-page-shell">
        <Link to="/my-properties" className="back-link">
          <ArrowLeft size={16} />{t("Back to My Properties")}</Link>

        <section className="panel-card">
          <div className="auth-card-header">
            <span className="eyebrow">
              {t(isEditMode ? 'Edit Listing' : 'New Listing')}
            </span>
            <h1>
              {t(isEditMode ? 'Update Property Details' : 'Publish a New Property')}
            </h1>
            <p>{t("Provide clear rental pricing, accommodation category, address, and facilities so seekers can find your property easily.")}</p>
          </div>

          {submitError && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{submitError}</span>
            </div>
          )}

          <form className="property-form" onSubmit={handleSubmit}>
            <div className="field-group">
              <label htmlFor="prop-title">{t("Listing title")}</label>
              <input
                id="prop-title"
                className="form-control"
                type="text"
                placeholder={t("e.g., Spacious Student Boarding Room near University of Moratuwa")}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                minLength={3}
                maxLength={200}
                required
              />
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="prop-type">{t("Accommodation type")}</label>
                <select
                  id="prop-type"
                  className="form-control"
                  value={accommodationType}
                  onChange={(e) =>
                    setAccommodationType(e.target.value as AccommodationType)
                  }
                >
                  {ACCOMMODATION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.label)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="prop-occupants">{t("Max occupants (optional)")}</label>
                <input
                  id="prop-occupants"
                  className="form-control"
                  type="number"
                  min={1}
                  max={100}
                  placeholder={t("e.g., 2")}
                  value={maxOccupants}
                  onChange={(e) => setMaxOccupants(e.target.value)}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="prop-rent">{t("Monthly rental price (LKR)")}</label>
                <input
                  id="prop-rent"
                  className="form-control"
                  type="number"
                  min={1}
                  step="0.01"
                  placeholder={t("e.g., 22000")}
                  value={monthlyRent}
                  onChange={(e) => setMonthlyRent(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="prop-deposit">{t("Security deposit (LKR, optional)")}</label>
                <input
                  id="prop-deposit"
                  className="form-control"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder={t("e.g., 22000")}
                  value={securityDeposit}
                  onChange={(e) => setSecurityDeposit(e.target.value)}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="prop-district">{t("District")}</label>
                <select
                  id="prop-district"
                  className="form-control"
                  value={district}
                  onChange={(e) => handleDistrictChange(e.target.value)}
                >
                  {Object.keys(SRI_LANKA_DISTRICT_COORDS).map((districtName) => (
                    <option key={districtName} value={districtName}>
                      {districtName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="prop-town">{t("Town / Suburb")}</label>
                <input
                  id="prop-town"
                  className="form-control"
                  type="text"
                  placeholder={t("e.g., Katubedda")}
                  value={town}
                  onChange={(e) => setTown(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="prop-address">{t("Street address")}</label>
              <input
                id="prop-address"
                className="form-control"
                type="text"
                placeholder={t("e.g., 42 Galle Road, Katubedda, Moratuwa")}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="prop-lat">{t("Latitude")}</label>
                <input
                  id="prop-lat"
                  className="form-control"
                  type="number"
                  step="any"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="prop-lng">{t("Longitude")}</label>
                <input
                  id="prop-lng"
                  className="form-control"
                  type="number"
                  step="any"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  required
                />
              </div>
            </div>

            <LocationPickerMap
              latitude={Number(latitude) || 6.9271}
              longitude={Number(longitude) || 79.8612}
              onChange={(lat, lng) => {
                setLatitude(String(lat))
                setLongitude(String(lng))
              }}
            />

            <div className="field-group">
              <label>{t("Facilities")}</label>
              <div className="facility-picker">
                {COMMON_FACILITIES.map((facility) => {
                  const selected = facilities.some(
                    (item) => item.toLowerCase() === facility.toLowerCase(),
                  )
                  return (
                    <button
                      key={facility}
                      type="button"
                      className={`facility-toggle ${selected ? 'is-selected' : ''}`}
                      onClick={() => toggleFacility(facility)}
                    >
                      {facility}
                    </button>
                  )
                })}
              </div>

              <div className="custom-facility-row">
                <input
                  type="text"
                  className="form-control"
                  placeholder={t("Add custom facility (e.g., Solar Power)")}
                  value={customFacility}
                  onChange={(e) => setCustomFacility(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddCustomFacility()
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleAddCustomFacility}
                >
                  <Plus size={15} />{t("Add")}</button>
              </div>

              {facilities.length > 0 && (
                <ul className="facility-chips" aria-label={t("Selected facilities")}>
                  {facilities.map((facility) => (
                    <li key={facility} className="facility-chip-removable">
                      <span>{facility}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${facility}`}
                        onClick={() => toggleFacility(facility)}
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="field-group">
              <label htmlFor="prop-description">{t("Description")}</label>
              <textarea
                id="prop-description"
                className="form-control form-textarea"
                rows={4}
                placeholder={t("Describe room rules, distance to nearby landmarks, utility billing, and surroundings...")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <PropertyImageManager
              propertyId={isEditMode && id ? Number(id) : undefined}
              existingImages={existingImages}
              queuedImages={queuedImages}
              onExistingImagesChange={setExistingImages}
              onQueuedImagesChange={setQueuedImages}
            />

            <label className="checkbox-inline availability-switch">
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
              />
              <span>{t("This property is currently available for rent")}</span>
            </label>

            <div className="form-submit-row">
              <Link to="/my-properties" className="btn btn-ghost">{t("Cancel")}</Link>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                <Save size={17} />
                {isSubmitting
                  ? 'Saving...'
                  : isEditMode
                    ? 'Save changes'
                    : t('Publish listing')}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  )
}
