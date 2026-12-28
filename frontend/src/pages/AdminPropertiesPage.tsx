import { useEffect, useState } from 'react'
import { AlertCircle, Archive, ArrowLeft, CheckCircle2, Eye, EyeOff, XCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import { ACCOMMODATION_TYPE_LABELS, formatLkr } from '../types/property'
import type { Property, PropertyStatus } from '../types/property'

export function AdminPropertiesPage() {
  const [properties, setProperties] = useState<Property[]>([])
  const [statusFilter, setStatusFilter] = useState<PropertyStatus | ''>('')
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .adminListProperties(statusFilter)
      .then((data) => {
        if (active) {
          setError(null)
          setProperties(data)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, 'Unable to load properties.'))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [statusFilter])

  const handleModerate = async (
    propertyId: number,
    nextStatus: 'approved' | 'rejected' | 'archived',
  ) => {
    setBusyId(propertyId)
    setError(null)
    try {
      const updated = await engagementService.adminModerateProperty(propertyId, {
        status: nextStatus,
      })
      setProperties((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to moderate property.'))
    } finally {
      setBusyId(null)
    }
  }

  const handleAvailability = async (property: Property) => {
    setBusyId(property.id)
    setError(null)
    try {
      const updated = await engagementService.adminSetPropertyAvailability(
        property.id,
        !property.is_available,
      )
      setProperties((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update property availability.'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <Link to="/adminNawathen" className="back-link">
          <ArrowLeft size={16} /> Back to Admin Dashboard
        </Link>

        <section className="catalog-header">
          <div>
            <span className="eyebrow">Administrator Console</span>
            <h1>Property Approval &amp; Moderation</h1>
            <p>Review listings and approve, reject, or archive properties.</p>
          </div>
          <select
            aria-label="Filter by moderation status"
            className="form-control sm:w-56"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PropertyStatus | '')}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending approval</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="archived">Archived</option>
          </select>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <section className="panel-card">
          {isLoading ? (
            <div className="page-loading" role="status">
              <div className="spinner" aria-hidden="true" />
              <p>Loading property listings...</p>
            </div>
          ) : properties.length === 0 ? (
            <p className="panel-hint m-0">No properties match this moderation filter.</p>
          ) : (
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>Listing</th>
                    <th>Owner</th>
                    <th>Type &amp; Rent</th>
                    <th>Status</th>
                    <th>Availability</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {properties.map((prop) => (
                    <tr key={prop.id}>
                      <td>
                        <Link to={`/properties/${prop.id}`} className="font-semibold">
                          {prop.title}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {prop.town}, {prop.district}
                        </div>
                      </td>
                      <td>{prop.owner?.full_name || `Owner #${prop.owner_id}`}</td>
                      <td>
                        <div>{ACCOMMODATION_TYPE_LABELS[prop.accommodation_type]}</div>
                        <div className="text-xs text-slate-500">{formatLkr(prop.monthly_rent)}/mo</div>
                      </td>
                      <td>
                        <span className="role-pill role-pill--owner">{prop.status}</span>
                      </td>
                      <td>{prop.is_available ? 'Available' : 'Unavailable'}</td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === prop.id || prop.status === 'approved'}
                            onClick={() => handleModerate(prop.id, 'approved')}
                          >
                            <CheckCircle2 size={14} /> Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busyId === prop.id || prop.status === 'rejected'}
                            onClick={() => handleModerate(prop.id, 'rejected')}
                          >
                            <XCircle size={14} /> Reject
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busyId === prop.id || prop.status === 'archived'}
                            onClick={() => handleModerate(prop.id, 'archived')}
                          >
                            <Archive size={14} /> Archive
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busyId === prop.id}
                            onClick={() => handleAvailability(prop)}
                          >
                            {prop.is_available ? <EyeOff size={14} /> : <Eye size={14} />}
                            {prop.is_available ? 'Pause listing' : 'Restore listing'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
