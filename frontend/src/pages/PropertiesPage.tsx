import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  Building2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { propertyService } from '../services/propertyService'
import {
  ACCOMMODATION_TYPE_LABELS,
  ACCOMMODATION_TYPE_OPTIONS,
  COMMON_FACILITIES,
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
  sortBy: SearchSortOption
  page: number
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
    rawSort === 'rent_asc' || rawSort === 'rent_desc' ? rawSort : 'newest'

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
  if (draft.sortBy !== 'newest') {
    next.set('sort_by', draft.sortBy)
  }
  if (draft.page > 1) {
    next.set('page', String(draft.page))
  }
  return next
}

export function PropertiesPage() {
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
  const [sortBy, setSortBy] = useState<SearchSortOption>(applied.sortBy)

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
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true

    const parsedMin = applied.minRent ? Number(applied.minRent) : undefined
    const parsedMax = applied.maxRent ? Number(applied.maxRent) : undefined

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
        sort_by: applied.sortBy,
        limit: PAGE_SIZE,
        offset: (applied.page - 1) * PAGE_SIZE,
      })
      .then((res) => {
        if (active) {
          setError(null)
          setProperties(res.items)
          setTotal(res.total)
        }
      })
      .catch((err) => {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load property listings.'))
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [applied])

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
    const merged = new Set<string>(Object.keys(SRI_LANKA_DISTRICT_COORDS))
    for (const d of filterMeta?.districts || []) {
      merged.add(d)
    }
    return Array.from(merged).sort()
  }, [filterMeta])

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

  const handleResetFilters = () => {
    setQueryText('')
    setTown('')
    setDistrict('')
    setAccommodationType('')
    setMinRent('')
    setMaxRent('')
    setSelectedFacilities([])
    setAvailability('all')
    setSortBy('newest')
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
      applied.availability !== 'all',
  )

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="catalog-header">
          <div>
            <span className="eyebrow">Explore Sri Lanka</span>
            <h1>Find Your Accommodation</h1>
            <p>
              Search student boarding, working-person boarding, rooms, annexes,
              apartments, houses, hostels, and guest houses by town, budget,
              facilities, and availability.
            </p>
          </div>
          {user?.role === 'owner' && (
            <Link to="/properties/new" className="btn btn-primary">
              <Plus size={18} />
              Add Property
            </Link>
          )}
        </section>

        <form className="search-panel" onSubmit={handleFilterSubmit}>
          <div className="search-panel-top">
            <div className="input-wrapper">
              <Search size={17} className="input-icon" aria-hidden="true" />
              <input
                type="text"
                placeholder="Keywords (e.g., university, quiet, furnished)..."
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
              />
            </div>

            <div className="input-wrapper">
              <MapPin size={17} className="input-icon" aria-hidden="true" />
              <input
                type="text"
                list="town-suggestions"
                placeholder="Town (e.g., Moratuwa, Nugegoda)"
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
              aria-label="District"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            >
              <option value="">All districts</option>
              {districtOptions.map((districtName) => (
                <option key={districtName} value={districtName}>
                  {districtName}
                </option>
              ))}
            </select>

            <select
              aria-label="Accommodation type"
              value={accommodationType}
              onChange={(e) =>
                setAccommodationType(e.target.value as AccommodationType | '')
              }
            >
              <option value="">All accommodation types</option>
              {ACCOMMODATION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="search-panel-mid">
            <div className="budget-group">
              <span className="filter-label">
                <SlidersHorizontal size={14} /> Monthly budget (LKR)
              </span>
              <div className="budget-inputs">
                <input
                  type="number"
                  min={0}
                  step="500"
                  aria-label="Minimum monthly rent"
                  placeholder={
                    filterMeta?.min_rent ? `Min (${filterMeta.min_rent})` : 'Min rent'
                  }
                  value={minRent}
                  onChange={(e) => setMinRent(e.target.value)}
                />
                <span>to</span>
                <input
                  type="number"
                  min={0}
                  step="500"
                  aria-label="Maximum monthly rent"
                  placeholder={
                    filterMeta?.max_rent ? `Max (${filterMeta.max_rent})` : 'Max rent'
                  }
                  value={maxRent}
                  onChange={(e) => setMaxRent(e.target.value)}
                />
              </div>
            </div>

            <div className="compact-select-group">
              <label htmlFor="availability-select">Availability</label>
              <select
                id="availability-select"
                value={availability}
                onChange={(e) => {
                  const nextAvail = e.target.value as AvailabilityFilter
                  setAvailability(nextAvail)
                  applyDraft({ availability: nextAvail, page: 1 })
                }}
              >
                <option value="all">All listings</option>
                <option value="available">Available only</option>
                <option value="unavailable">Currently unavailable</option>
              </select>
            </div>

            <div className="compact-select-group">
              <label htmlFor="sort-select">Sort by</label>
              <select
                id="sort-select"
                value={sortBy}
                onChange={(e) => {
                  const nextSort = e.target.value as SearchSortOption
                  setSortBy(nextSort)
                  applyDraft({ sortBy: nextSort, page: 1 })
                }}
              >
                <option value="newest">Newest first</option>
                <option value="rent_asc">Rent: Low to High</option>
                <option value="rent_desc">Rent: High to Low</option>
              </select>
            </div>

            <div className="filter-actions">
              <button type="submit" className="btn btn-primary btn-sm">
                <Search size={15} /> Search
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleResetFilters}
              >
                <RotateCcw size={15} /> Reset
              </button>
            </div>
          </div>

          <div className="search-facilities-row">
            <span className="filter-label">Facilities:</span>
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
        </form>

        {hasActiveFilters && (
          <div className="active-filters-bar" aria-label="Active filters">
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
                Type: {ACCOMMODATION_TYPE_LABELS[applied.accommodationType]}{' '}
                <X size={13} />
              </button>
            )}
            {(applied.minRent || applied.maxRent) && (
              <button
                type="button"
                className="active-filter-chip"
                onClick={() => applyDraft({ minRent: '', maxRent: '' })}
              >
                Budget: {applied.minRent ? formatLkr(applied.minRent) : 'Any'} –{' '}
                {applied.maxRent ? formatLkr(applied.maxRent) : 'Any'} <X size={13} />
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
                  : 'Unavailable only'}{' '}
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

        <div className="catalog-summary">
          <span>
            Showing <strong>{properties.length}</strong> of <strong>{total}</strong>{' '}
            {total === 1 ? 'listing' : 'listings'}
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
            <p>Searching accommodation listings...</p>
          </div>
        ) : properties.length === 0 ? (
          <section className="empty-state">
            <Building2 size={34} aria-hidden="true" />
            <h2>No properties match your search</h2>
            <p>
              Try widening your rental budget, clearing facility filters, or searching
              another town.
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleResetFilters}
              >
                <RotateCcw size={15} /> Clear all filters
              </button>
            ) : (
              user?.role === 'owner' && (
                <Link to="/properties/new" className="btn btn-primary btn-sm">
                  <Plus size={16} /> Create first listing
                </Link>
              )
            )}
          </section>
        ) : (
          <>
            <section className="property-grid" aria-label="Property search results">
              {properties.map((property) => (
                <PropertyCard key={property.id} property={property} />
              ))}
            </section>

            {totalPages > 1 && (
              <nav className="pagination-bar" aria-label="Search results pagination">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={applied.page <= 1}
                  onClick={() => applyDraft({ page: applied.page - 1 })}
                >
                  <ChevronLeft size={16} /> Previous
                </button>
                <span>
                  Page <strong>{applied.page}</strong> of <strong>{totalPages}</strong>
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
