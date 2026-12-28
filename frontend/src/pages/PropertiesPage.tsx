import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, Building2, Plus, RotateCcw, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { propertyService } from '../services/propertyService'
import {
  ACCOMMODATION_TYPE_OPTIONS,
  SRI_LANKA_DISTRICT_COORDS,
} from '../types/property'
import type { AccommodationType, Property } from '../types/property'

export function PropertiesPage() {
  const { user } = useAuth()
  const [properties, setProperties] = useState<Property[]>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [queryText, setQueryText] = useState('')
  const [accommodationType, setAccommodationType] = useState<AccommodationType | ''>('')
  const [district, setDistrict] = useState('')
  const [availableOnly, setAvailableOnly] = useState(false)

  const fetchProperties = useCallback(
    async (filters: {
      q: string
      accommodation_type: AccommodationType | ''
      district: string
      available_only: boolean
    }) => {
      setIsLoading(true)
      setError(null)
      try {
        const res = await propertyService.listProperties({
          q: filters.q,
          accommodation_type: filters.accommodation_type,
          district: filters.district,
          available_only: filters.available_only,
          limit: 50,
          offset: 0,
        })
        setProperties(res.items)
        setTotal(res.total)
      } catch (err) {
        setError(extractApiErrorMessage(err, 'Unable to load property listings.'))
      } finally {
        setIsLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    let active = true
    propertyService
      .listProperties({
        q: '',
        accommodation_type: '',
        district: '',
        available_only: false,
        limit: 50,
        offset: 0,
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
  }, [])

  const handleFilterSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void fetchProperties({
      q: queryText,
      accommodation_type: accommodationType,
      district,
      available_only: availableOnly,
    })
  }

  const handleResetFilters = () => {
    setQueryText('')
    setAccommodationType('')
    setDistrict('')
    setAvailableOnly(false)
    void fetchProperties({
      q: '',
      accommodation_type: '',
      district: '',
      available_only: false,
    })
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="catalog-header">
          <div>
            <span className="eyebrow">Explore Sri Lanka</span>
            <h1>Accommodation Listings</h1>
            <p>
              Browse student boarding, working-person boarding, private and shared
              rooms, annexes, apartments, houses, hostels, and guest houses.
            </p>
          </div>
          {user?.role === 'owner' && (
            <Link to="/properties/new" className="btn btn-primary">
              <Plus size={18} />
              Add Property
            </Link>
          )}
        </section>

        <form className="filter-bar" onSubmit={handleFilterSubmit}>
          <div className="input-wrapper">
            <Search size={17} className="input-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search title, town, or address..."
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
            />
          </div>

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

          <select
            aria-label="District"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
          >
            <option value="">All districts</option>
            {Object.keys(SRI_LANKA_DISTRICT_COORDS).map((districtName) => (
              <option key={districtName} value={districtName}>
                {districtName}
              </option>
            ))}
          </select>

          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
            />
            <span>Available only</span>
          </label>

          <div className="filter-actions">
            <button type="submit" className="btn btn-primary btn-sm">
              Apply
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleResetFilters}
            >
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        </form>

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
        </div>

        {isLoading ? (
          <div className="page-loading" role="status">
            <div className="spinner" aria-hidden="true" />
            <p>Loading accommodation listings...</p>
          </div>
        ) : properties.length === 0 ? (
          <section className="empty-state">
            <Building2 size={34} aria-hidden="true" />
            <h2>No properties match your filters</h2>
            <p>
              Try clearing your filters or check back as property owners add new listings.
            </p>
            {user?.role === 'owner' && (
              <Link to="/properties/new" className="btn btn-primary btn-sm">
                <Plus size={16} /> Create first listing
              </Link>
            )}
          </section>
        ) : (
          <section className="property-grid" aria-label="Property listings">
            {properties.map((property) => (
              <PropertyCard key={property.id} property={property} />
            ))}
          </section>
        )}
      </div>
    </main>
  )
}
