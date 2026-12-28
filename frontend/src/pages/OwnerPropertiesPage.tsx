import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, Building2, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { extractApiErrorMessage } from '../services/api'
import { propertyService } from '../services/propertyService'
import { ACCOMMODATION_TYPE_OPTIONS } from '../types/property'
import type { AccommodationType, Property } from '../types/property'

export function OwnerPropertiesPage() {
  const [properties, setProperties] = useState<Property[]>([])
  const [selectedType, setSelectedType] = useState<AccommodationType | ''>('')
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    propertyService
      .listMyProperties({
        accommodation_type: selectedType,
        limit: 100,
        offset: 0,
      })
      .then((res) => {
        if (active) {
          setError(null)
          setProperties(res.items)
        }
      })
      .catch((err) => {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load your property listings.'))
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [selectedType])

  const stats = useMemo(() => {
    const availableCount = properties.filter((item) => item.is_available).length
    return {
      total: properties.length,
      available: availableCount,
      unavailable: properties.length - availableCount,
    }
  }, [properties])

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
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update availability.'))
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
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete property listing.'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="catalog-header">
          <div>
            <span className="eyebrow">Owner Portal</span>
            <h1>My Property Listings</h1>
            <p>
              Create, update, toggle availability, and manage your accommodation
              listings. Only you can modify your own listings.
            </p>
          </div>
          <Link to="/properties/new" className="btn btn-primary">
            <Plus size={18} />
            Add Property
          </Link>
        </section>

        <section className="stats-strip">
          <div className="stat-box">
            <span>Total listings</span>
            <strong>{stats.total}</strong>
          </div>
          <div className="stat-box">
            <span>Available</span>
            <strong>{stats.available}</strong>
          </div>
          <div className="stat-box">
            <span>Unavailable</span>
            <strong>{stats.unavailable}</strong>
          </div>
          <div className="stat-filter">
            <label htmlFor="owner-type-filter">Filter by type</label>
            <select
              id="owner-type-filter"
              value={selectedType}
              onChange={(e) =>
                setSelectedType(e.target.value as AccommodationType | '')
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
            <p>Loading your properties...</p>
          </div>
        ) : properties.length === 0 ? (
          <section className="empty-state">
            <Building2 size={34} aria-hidden="true" />
            <h2>You have not added any properties yet</h2>
            <p>
              Publish your first boarding room, annex, apartment, house, hostel, or
              guest house listing to start receiving inquiries.
            </p>
            <Link to="/properties/new" className="btn btn-primary btn-sm">
              <Plus size={16} /> Add your first property
            </Link>
          </section>
        ) : (
          <section className="property-grid" aria-label="My property listings">
            {properties.map((property) => (
              <PropertyCard
                key={property.id}
                property={property}
                showOwnerActions
                isBusy={busyId === property.id}
                onToggleAvailability={handleToggleAvailability}
                onDelete={handleDelete}
              />
            ))}
          </section>
        )}
      </div>
    </main>
  )
}
