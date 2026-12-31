import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  RotateCcw,
  Route,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { PropertyMap } from '../components/PropertyMap'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { locationService } from '../services/locationService'
import { propertyService } from '../services/propertyService'
import {
  LANDMARK_CATEGORY_LABELS,
  LANDMARK_CATEGORY_OPTIONS,
  RADIUS_OPTIONS,
} from '../types/location'
import type {
  DistanceComparison,
  Landmark,
  LandmarkCategory,
  RadiusKm,
} from '../types/location'
import {
  ACCOMMODATION_TYPE_LABELS,
  ACCOMMODATION_TYPE_OPTIONS,
  COMMON_FACILITIES,
  SRI_LANKA_DISTRICT_CITIES,
  SRI_LANKA_DISTRICT_COORDS,
  formatLkr,
} from '../types/property'
import type {
  AccommodationType,
  Property,
  SearchFilterMetadata,
  SearchSortOption,
} from '../types/property'

const PAGE_SIZE = 12

type AvailabilityFilter = 'all' | 'available' | 'unavailable'

interface SearchDraft {
  q: string
  town: string
  district: string
  accommodationType: AccommodationType | ''
  minRent: string
  maxRent: string
  facilities: string[]
  availability: AvailabilityFilter
  landmarkId: string
  radiusKm: RadiusKm
  sortBy: SearchSortOption
  page: number
}

function parseRadius(raw: string | null): RadiusKm {
  const num = Number(raw)
  return RADIUS_OPTIONS.includes(num as RadiusKm) ? (num as RadiusKm) : 5
}

function parseSearchParams(searchParams: URLSearchParams): SearchDraft {
  const rawType = searchParams.get('accommodation_type') || ''
  const isValidType = ACCOMMODATION_TYPE_OPTIONS.some((opt) => opt.value === rawType)
  const rawAvailability = searchParams.get('availability')
  const availability: AvailabilityFilter =
    rawAvailability === 'available' || rawAvailability === 'unavailable'
      ? rawAvailability
      : searchParams.get('available_only') === 'true'
        ? 'available'
        : 'all'

  const rawSort = searchParams.get('sort_by')
  const sortBy: SearchSortOption =
    rawSort === 'rent_asc' || rawSort === 'rent_desc' || rawSort === 'distance'
      ? rawSort
      : searchParams.get('landmark_id')
        ? 'distance'
        : 'newest'

  const parsedPage = Number(searchParams.get('page') || '1')

  return {
    q: searchParams.get('q') || '',
    town: searchParams.get('town') || '',
    district: searchParams.get('district') || '',
    accommodationType: isValidType ? (rawType as AccommodationType) : '',
    minRent: searchParams.get('min_rent') || '',
    maxRent: searchParams.get('max_rent') || '',
    facilities: searchParams.getAll('facilities').filter(Boolean),
    availability,
    landmarkId: searchParams.get('landmark_id') || '',
    radiusKm: parseRadius(searchParams.get('radius_km')),
    sortBy,
    page: Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.floor(parsedPage) : 1,
  }
}

function draftToSearchParams(draft: SearchDraft): URLSearchParams {
  const next = new URLSearchParams()
  if (draft.q.trim()) next.set('q', draft.q.trim())
  if (draft.town.trim()) next.set('town', draft.town.trim())
  if (draft.district.trim()) next.set('district', draft.district.trim())
  if (draft.accommodationType) {
    next.set('accommodation_type', draft.accommodationType)
  }
  if (draft.minRent.trim()) next.set('min_rent', draft.minRent.trim())
  if (draft.maxRent.trim()) next.set('max_rent', draft.maxRent.trim())
  for (const facility of draft.facilities) {
    next.append('facilities', facility)
  }
  if (draft.availability !== 'all') {
    next.set('availability', draft.availability)
  }
  if (draft.landmarkId) {
    next.set('landmark_id', draft.landmarkId)
    next.set('radius_km', String(draft.radiusKm))
  }
  if (draft.sortBy !== 'newest') {
    next.set('sort_by', draft.sortBy)
  }
  if (draft.page > 1) {
    next.set('page', String(draft.page))
  }
  return next
}

export function PropertiesPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const searchKey = searchParams.toString()
  const applied = useMemo(() => parseSearchParams(searchParams), [searchParams])
  const [prevSearchKey, setPrevSearchKey] = useState(searchKey)

  const [queryText, setQueryText] = useState(applied.q)
  const [town, setTown] = useState(applied.town)
  const [district, setDistrict] = useState(applied.district)
  const [accommodationType, setAccommodationType] = useState<AccommodationType | ''>(
    applied.accommodationType,
  )
  const [minRent, setMinRent] = useState(applied.minRent)
  const [maxRent, setMaxRent] = useState(applied.maxRent)
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>(
    applied.facilities,
  )
  const [availability, setAvailability] = useState<AvailabilityFilter>(
    applied.availability,
  )
  const [landmarkCategory, setLandmarkCategory] = useState<LandmarkCategory | ''>('')
  const [landmarkId, setLandmarkId] = useState(applied.landmarkId)
  const [radiusKm, setRadiusKm] = useState<RadiusKm>(applied.radiusKm)
  const [sortBy, setSortBy] = useState<SearchSortOption>(applied.sortBy)

  const MAP_ENABLED = false
  const [showMap, setShowMap] = useState(false)
  const [landmarks, setLandmarks] = useState<Landmark[]>([])
  const [searchCenter, setSearchCenter] = useState<Landmark | null>(null)
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null)
  const [distanceComparison, setDistanceComparison] =
    useState<DistanceComparison | null>(null)

  if (searchKey !== prevSearchKey) {
    setPrevSearchKey(searchKey)
    setQueryText(applied.q)
    setTown(applied.town)
    setDistrict(applied.district)
    setAccommodationType(applied.accommodationType)
    setMinRent(applied.minRent)
    setMaxRent(applied.maxRent)
    setSelectedFacilities(applied.facilities)
    setAvailability(applied.availability)
    setLandmarkId(applied.landmarkId)
    setRadiusKm(applied.radiusKm)
    setSortBy(applied.sortBy)
  }

  const [properties, setProperties] = useState<Property[]>([])
  const [total, setTotal] = useState(0)
  const [filterMeta, setFilterMeta] = useState<SearchFilterMetadata | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    propertyService
      .getSearchFilters()
      .then((meta) => {
        if (active) setFilterMeta(meta)
      })
      .catch(() => {
        // Non-fatal; fallback to preset options.
      })

    locationService
      .listLandmarks()
      .then((res) => {
        if (active) setLandmarks(res.items)
      })
      .catch(() => {
        // Non-fatal; landmark list stays empty if unavailable.
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true

    const parsedMin = applied.minRent ? Number(applied.minRent) : undefined
    const parsedMax = applied.maxRent ? Number(applied.maxRent) : undefined
    // Landmark distance search is for signed-in users only.
    const parsedLandmarkId = (user && applied.landmarkId.trim()) || undefined

    propertyService
      .searchProperties({
        q: applied.q,
        town: applied.town,
        district: applied.district,
        accommodation_type: applied.accommodationType,
        min_rent: parsedMin,
        max_rent: parsedMax,
        facilities: applied.facilities,
        is_available:
          applied.availability === 'all'
            ? null
            : applied.availability === 'available',
        landmark_id: parsedLandmarkId,
        radius_km: parsedLandmarkId ? applied.radiusKm : undefined,
        sort_by: !user && applied.sortBy === 'distance' ? 'newest' : applied.sortBy,
        limit: PAGE_SIZE,
        offset: (applied.page - 1) * PAGE_SIZE,
      })
      .then((res) => {
        if (active) {
          setError(null)
          setProperties(res.items)
          setTotal(res.total)
          setSearchCenter(res.search_center || null)
          setSelectedPropertyId(null)
          setDistanceComparison(null)
        }
      })
      .catch((err) => {
        if (active) {
          setError(extractApiErrorMessage(err, t('Unable to load property listings.')))
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [applied, t, user])

  const filteredLandmarks = useMemo(
    () =>
      landmarkCategory
        ? landmarks.filter((item) => item.category === landmarkCategory)
        : landmarks,
    [landmarks, landmarkCategory],
  )

  const activeLandmark = useMemo(() => {
    if (searchCenter) return searchCenter
    if (!applied.landmarkId) return null
    return landmarks.find((item) => String(item.id) === applied.landmarkId) || null
  }, [searchCenter, applied.landmarkId, landmarks])

  const availableFacilityOptions = useMemo(() => {
    const merged = new Map<string, string>()
    for (const item of COMMON_FACILITIES) {
      merged.set(item.toLowerCase(), item)
    }
    for (const item of filterMeta?.facilities || []) {
      if (!merged.has(item.toLowerCase())) {
        merged.set(item.toLowerCase(), item)
      }
    }
    return Array.from(merged.values())
  }, [filterMeta])

  const districtOptions = useMemo(() => {
    const merged = new Set<string>([
      ...Object.keys(SRI_LANKA_DISTRICT_CITIES),
      ...Object.keys(SRI_LANKA_DISTRICT_COORDS),
    ])
    for (const d of filterMeta?.districts || []) {
      merged.add(d)
    }
    return Array.from(merged).sort()
  }, [filterMeta])
  const cityOptions = useMemo(() => {
    if (!district) return []

    const cities = [
      ...(SRI_LANKA_DISTRICT_CITIES[district] || []),
      ...(filterMeta?.towns_by_district?.[district] || []),
    ]
    const uniqueCities = new Map<string, string>()
    for (const city of cities) {
      const key = city.trim().toLocaleLowerCase()
      if (key && !uniqueCities.has(key)) {
        uniqueCities.set(key, city.trim())
      }
    }
    return Array.from(uniqueCities.values()).sort((a, b) => a.localeCompare(b))
  }, [district, filterMeta])

  const applyDraft = (overrides?: Partial<SearchDraft>) => {
    const nextDraft: SearchDraft = {
      q: queryText,
      town,
      district,
      accommodationType,
      minRent,
      maxRent,
      facilities: selectedFacilities,
      availability,
      landmarkId,
      radiusKm,
      sortBy,
      page: 1,
      ...overrides,
    }
    setIsLoading(true)
    setSearchParams(draftToSearchParams(nextDraft))
  }

  const handleFilterSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    applyDraft({ page: 1 })
  }

  const handleToggleFacility = (facility: string) => {
    const exists = selectedFacilities.some(
      (item) => item.toLowerCase() === facility.toLowerCase(),
    )
    const nextFacilities = exists
      ? selectedFacilities.filter(
          (item) => item.toLowerCase() !== facility.toLowerCase(),
        )
      : [...selectedFacilities, facility]
    setSelectedFacilities(nextFacilities)
    applyDraft({ facilities: nextFacilities, page: 1 })
  }

  const handleSelectPropertyOnMap = async (property: Property) => {
    setSelectedPropertyId(property.id)
    if (!activeLandmark) {
      setDistanceComparison(null)
      return
    }
    try {
      const comparison = await locationService.compareDistances({
        origin_lat: activeLandmark.latitude,
        origin_lon: activeLandmark.longitude,
        dest_lat: property.latitude,
        dest_lon: property.longitude,
        profile: 'driving',
      })
      setDistanceComparison(comparison)
    } catch {
      setDistanceComparison(null)
    }
  }

  const handleResetFilters = () => {
    setQueryText('')
    setTown('')
    setDistrict('')
    setAccommodationType('')
    setMinRent('')
    setMaxRent('')
    setSelectedFacilities([])
    setAvailability('all')
    setLandmarkCategory('')
    setLandmarkId('')
    setRadiusKm(5)
    setSortBy('newest')
    setDistanceComparison(null)
    setSelectedPropertyId(null)
    setIsLoading(true)
    setSearchParams(new URLSearchParams())
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const hasActiveFilters = Boolean(
    applied.q ||
      applied.town ||
      applied.district ||
      applied.accommodationType ||
      applied.minRent ||
      applied.maxRent ||
      applied.facilities.length > 0 ||
      applied.availability !== 'all' ||
      applied.landmarkId,
  )
  const advancedFilterCount =
    Number(Boolean(minRent.trim())) +
    Number(Boolean(maxRent.trim())) +
    selectedFacilities.length +
    Number(availability !== 'all') +
    Number(Boolean(landmarkId)) +
    Number(Boolean(landmarkCategory)) +
    Number(sortBy !== 'newest')

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Explore Sri Lanka")}</span>
            <h1>{t("Find Your Accommodation")}</h1>
            <p>{t("Search by town, budget, facilities, availability, or PostGIS proximity around universities, hospitals, workplaces, railway stations, and bus terminals.")}</p>
          </div>
          <div className="header-cta-group">
            {MAP_ENABLED && user && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowMap((prev) => !prev)}
              >
                <MapIcon size={17} />
                {showMap ? t('Hide Map') : t('Show Map')}
              </button>
            )}
            {user?.role === 'owner' && (
              <Link to="/properties/new" className="btn btn-primary">
                <Plus size={18} />{t("Add Property")}</Link>
            )}
          </div>
        </section>

        <form className="search-panel" onSubmit={handleFilterSubmit}>
          <div className="search-panel-top">
            <div className="input-wrapper">
              <Search size={17} className="input-icon" aria-hidden="true" />
              <input
                type="text"
                placeholder={t("Keywords (e.g., university, quiet, furnished)...")}
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
              />
            </div>

            <div className="input-wrapper">
              <MapPin size={17} className="input-icon" aria-hidden="true" />
              <input
                type="text"
                list="town-suggestions"
                placeholder={t("Town (e.g., Moratuwa, Nugegoda)")}
                value={town}
                onChange={(e) => setTown(e.target.value)}
              />
              <datalist id="town-suggestions">
                {(filterMeta?.towns || []).map((townName) => (
                  <option key={townName} value={townName} />
                ))}
              </datalist>
            </div>

            <select
              aria-label={t("District")}
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value)
                setTown('')
              }}
            >
              <option value="">{t("All districts")}</option>
              {districtOptions.map((districtName) => (
                <option key={districtName} value={districtName}>
                  {districtName}
                </option>
              ))}
            </select>

            <select
              aria-label={t("City")}
              value={cityOptions.includes(town) ? town : ''}
              disabled={!district}
              onChange={(e) => setTown(e.target.value)}
            >
              <option value="">
                {district ? t('All cities') : t('Select a district first')}
              </option>
              {cityOptions.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>

            <select
              aria-label={t("Accommodation type")}
              value={accommodationType}
              onChange={(e) =>
                setAccommodationType(e.target.value as AccommodationType | '')
              }
            >
              <option value="">{t("All accommodation types")}</option>
              {ACCOMMODATION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.label)}
                </option>
              ))}
            </select>
          </div>

          <div className="search-panel-advanced">
            <details className="advanced-search-menu">
              <summary>
                <span className="advanced-search-title">
                  <SlidersHorizontal size={16} />{t("More filters")}</span>
                {advancedFilterCount > 0 && (
                  <span className="advanced-filter-count">
                    {advancedFilterCount} selected
                  </span>
                )}
                <ChevronDown
                  size={17}
                  className="advanced-search-chevron"
                  aria-hidden="true"
                />
              </summary>

              <div className="advanced-search-content">
                {user && (
                  <div className="landmark-search-row">
                    <div className="compact-select-group">
                      <label htmlFor="landmark-category-select">
                        <Navigation size={14} />{t("Landmark type")}</label>
                      <select
                        id="landmark-category-select"
                        value={landmarkCategory}
                        onChange={(e) => {
                          setLandmarkCategory(e.target.value as LandmarkCategory | '')
                          setLandmarkId('')
                          applyDraft({ landmarkId: '', sortBy: 'newest', page: 1 })
                        }}
                      >
                        <option value="">{t("All landmark categories")}</option>
                        {LANDMARK_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {t(opt.label)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="compact-select-group">
                      <label htmlFor="landmark-select">{t("Near landmark (PostGIS)")}</label>
                      <select
                        id="landmark-select"
                        value={landmarkId}
                        onChange={(e) => {
                          const nextId = e.target.value
                          setLandmarkId(nextId)
                          const nextSort: SearchSortOption = nextId
                            ? 'distance'
                            : 'newest'
                          setSortBy(nextSort)
                          if (nextId) setShowMap(true)
                          applyDraft({
                            landmarkId: nextId,
                            radiusKm,
                            sortBy: nextSort,
                            page: 1,
                          })
                        }}
                      >
                        <option value="">{t("Any location (no radius filter)")}</option>
                        {filteredLandmarks.map((lm) => (
                          <option key={lm.id} value={lm.id}>
                            {lm.name} ({t(LANDMARK_CATEGORY_LABELS[lm.category])} ·{' '}
                            {lm.district})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="compact-select-group">
                      <label>{t("Straight-line radius")}</label>
                      <div className="radius-pills" role="group" aria-label={t("Search radius")}>
                        {RADIUS_OPTIONS.map((km) => (
                          <button
                            key={km}
                            type="button"
                            disabled={!landmarkId}
                            className={`radius-pill ${radiusKm === km ? 'is-selected' : ''}`}
                            onClick={() => {
                              setRadiusKm(km)
                              applyDraft({ landmarkId, radiusKm: km, page: 1 })
                            }}
                          >
                            {km} km
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="search-panel-mid">
                  <div className="budget-group">
                    <span className="filter-label">
                      <SlidersHorizontal size={14} />{t("Monthly budget (LKR)")}</span>
                    <div className="budget-inputs">
                      <input
                        type="number"
                        min={0}
                        step="500"
                        aria-label={t("Minimum monthly rent")}
                        placeholder={
                          filterMeta?.min_rent
                            ? `Min (${filterMeta.min_rent})`
                            : 'Min rent'
                        }
                        value={minRent}
                        onChange={(e) => setMinRent(e.target.value)}
                      />
                      <span>{t("to")}</span>
                      <input
                        type="number"
                        min={0}
                        step="500"
                        aria-label={t("Maximum monthly rent")}
                        placeholder={
                          filterMeta?.max_rent
                            ? `Max (${filterMeta.max_rent})`
                            : 'Max rent'
                        }
                        value={maxRent}
                        onChange={(e) => setMaxRent(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="compact-select-group">
                    <label htmlFor="availability-select">{t("Availability")}</label>
                    <select
                      id="availability-select"
                      value={availability}
                      onChange={(e) => {
                        const nextAvail = e.target.value as AvailabilityFilter
                        setAvailability(nextAvail)
                        applyDraft({ availability: nextAvail, page: 1 })
                      }}
                    >
                      <option value="all">{t("All listings")}</option>
                      <option value="available">{t("Available only")}</option>
                      <option value="unavailable">{t("Currently unavailable")}</option>
                    </select>
                  </div>

                  <div className="compact-select-group">
                    <label htmlFor="sort-select">{t("Sort by")}</label>
                    <select
                      id="sort-select"
                      value={sortBy}
                      onChange={(e) => {
                        const nextSort = e.target.value as SearchSortOption
                        setSortBy(nextSort)
                        applyDraft({ sortBy: nextSort, page: 1 })
                      }}
                    >
                      {landmarkId && (
                        <option value="distance">{t("Nearest (straight-line)")}</option>
                      )}
                      <option value="newest">{t("Newest first")}</option>
                      <option value="rent_asc">{t("Rent: Low to High")}</option>
                      <option value="rent_desc">{t("Rent: High to Low")}</option>
                    </select>
                  </div>
                </div>

                <div className="search-facilities-row">
                  <span className="filter-label">{t("Facilities:")}</span>
                  <div className="facility-picker">
                    {availableFacilityOptions.map((facility) => {
                      const isSelected = selectedFacilities.some(
                        (item) => item.toLowerCase() === facility.toLowerCase(),
                      )
                      return (
                        <button
                          key={facility}
                          type="button"
                          className={`facility-toggle ${isSelected ? 'is-selected' : ''}`}
                          onClick={() => handleToggleFacility(facility)}
                        >
                          {facility}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </details>

            <div className="filter-actions">
              <button type="submit" className="btn btn-primary btn-sm">
                <Search size={15} />{t("Search")}</button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleResetFilters}
              >
                <RotateCcw size={15} />{t("Reset")}</button>
            </div>
          </div>
        </form>

        {hasActiveFilters && (
          <div className="active-filters-bar" aria-label={t("Active filters")}>
            {activeLandmark && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => {
                  setLandmarkId('')
                  applyDraft({ landmarkId: '', sortBy: 'newest' })
                }}
              >
                Within {applied.radiusKm} km of {activeLandmark.name} <X size={13} />
              </button>
            )}
            {applied.q && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => applyDraft({ q: '' })}
              >
                Keyword: {applied.q} <X size={13} />
              </button>
            )}
            {applied.town && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => applyDraft({ town: '' })}
              >
                Town: {applied.town} <X size={13} />
              </button>
            )}
            {applied.district && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => applyDraft({ district: '' })}
              >
                District: {applied.district} <X size={13} />
              </button>
            )}
            {applied.accommodationType && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => applyDraft({ accommodationType: '' })}
              >
                {t('Type')}: {t(ACCOMMODATION_TYPE_LABELS[applied.accommodationType])}{' '}
                <X size={13} />
              </button>
            )}
            {(applied.minRent || applied.maxRent) && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => applyDraft({ minRent: '', maxRent: '' })}
              >
                {t('Budget')}: {applied.minRent ? formatLkr(applied.minRent) : t('Any')} –{' '}
                {applied.maxRent ? formatLkr(applied.maxRent) : t('Any')} <X size={13} />
              </button>
            )}
            {applied.availability !== 'all' && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => applyDraft({ availability: 'all' })}
              >
                {applied.availability === 'available'
                  ? 'Available only'
                  : t('Unavailable only')}{' '}
                <X size={13} />
              </button>
            )}
            {applied.facilities.map((facility) => (
              <button
                key={facility}
                type="button"
                className="active-filter-chip"
                onClick={() => handleToggleFacility(facility)}
              >
                {facility} <X size={13} />
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {MAP_ENABLED && user && showMap && (
          <section className="map-showcase-card">
            {activeLandmark && !distanceComparison && properties.length > 0 && (
              <p className="panel-hint map-helper-note">{t("Radius filter uses")}<strong>{t('PostGIS straight-line distance')}</strong>.
                Click any property pin on the map to compare straight-line distance
                {t('with')} <strong>{t('actual OpenStreetMap road route distance')}</strong>.
              </p>
            )}

            {activeLandmark && distanceComparison && (
              <div className="distance-comparison-grid">
                <div className="distance-card distance-card--straight">
                  <div className="distance-card-title">
                    <Compass size={16} />
                    <span>{t("Straight-Line Distance")}</span>
                  </div>
                  <strong>
                    {distanceComparison.straight_line_distance_km.toFixed(2)} km
                  </strong>
                  <small>{distanceComparison.straight_line_method}</small>
                </div>

                <div className="distance-card distance-card--route">
                  <div className="distance-card-title">
                    <Route size={16} />
                    <span>Actual Route Distance ({distanceComparison.profile})</span>
                  </div>
                  <strong>
                    {distanceComparison.route_available &&
                    distanceComparison.route_distance_km !== null
                      ? `${distanceComparison.route_distance_km.toFixed(2)} km`
                      : t('Unavailable')}
                  </strong>
                  <small>
                    {distanceComparison.route_available &&
                    distanceComparison.route_duration_minutes !== null
                      ? `~${distanceComparison.route_duration_minutes} min via OpenStreetMap roads`
                      : distanceComparison.message || t('Route could not be calculated.')}
                  </small>
                </div>
              </div>
            )}

            <PropertyMap
              properties={properties}
              landmark={activeLandmark}
              radiusKm={activeLandmark ? applied.radiusKm : null}
              selectedPropertyId={selectedPropertyId}
              distanceComparison={distanceComparison}
              onSelectProperty={handleSelectPropertyOnMap}
              height={400}
            />
          </section>
        )}

        <div className="catalog-summary">
          <span>{t("Showing")}<strong>{properties.length}</strong> of <strong>{total}</strong>{' '}
            {t(total === 1 ? 'listing' : 'listings')}
            {activeLandmark
              ? ` within ${applied.radiusKm} km of ${activeLandmark.name}`
              : ''}
          </span>
          {total > PAGE_SIZE && (
            <span>
              Page {applied.page} of {totalPages}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="page-loading" role="status">
            <div className="spinner" aria-hidden="true" />
            <p>{t("Searching accommodation listings...")}</p>
          </div>
        ) : properties.length === 0 ? (
          <section className="empty-state">
            <Building2 size={34} aria-hidden="true" />
            <h2>{t("No properties match your search")}</h2>
            <p>{t("Try widening your search radius (up to 10 km), adjusting your rental budget, or clearing filters.")}</p>
            {hasActiveFilters ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleResetFilters}
              >
                <RotateCcw size={15} />{t("Clear all filters")}</button>
            ) : (
              user?.role === 'owner' && (
                <Link to="/properties/new" className="btn btn-primary btn-sm">
                  <Plus size={16} />{t("Create first listing")}</Link>
              )
            )}
          </section>
        ) : (
          <>
            <section className="property-grid" aria-label={t("Property search results")}>
              {properties.map((property) => (
                <PropertyCard key={property.id} property={property} />
              ))}
            </section>

            {totalPages > 1 && (
              <nav className="pagination-bar" aria-label={t("Search results pagination")}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={applied.page <= 1}
                  onClick={() => applyDraft({ page: applied.page - 1 })}
                >
                  <ChevronLeft size={16} />{t("Previous")}</button>
                <span>{t("Page")}<strong>{applied.page}</strong> of <strong>{totalPages}</strong>
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={applied.page >= totalPages}
                  onClick={() => applyDraft({ page: applied.page + 1 })}
                >
                  Next <ChevronRight size={16} />
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </main>
  )
}