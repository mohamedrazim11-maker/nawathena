import { useEffect, useState } from 'react'
import { apiClient, extractApiErrorMessage } from '../services/api'
import type { Property } from '../types/property'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })

function addMonth(date: string): string {
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCMonth(next.getUTCMonth() + 1)
  return next.toISOString().slice(0, 10)
}

const isPaid = (property: Property) => Boolean(property.paid_until && property.paid_until >= today())

function ApprovalRow({ property, onSaved }: { property: Property; onSaved: (p: Property) => void }) {
  const [status, setStatus] = useState<string>(property.status === 'rejected' ? 'rejected' : 'approved')
  const [from, setFrom] = useState(isPaid(property) ? property.paid_from! : today())
  const [until, setUntil] = useState(isPaid(property) ? property.paid_until! : addMonth(today()))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    setMessage('')
    try {
      const res = await apiClient.patch<Property>(`/api/v1/admin/properties/${property.id}/payment`, {
        status,
        paid_from: from,
        paid_until: until,
      })
      onSaved(res.data)
      setMessage('Saved')
    } catch (err) {
      setMessage(extractApiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel-card space-y-2">
      <p className="m-0">
        <strong>#{property.listing_code}</strong> · <a href={`/properties/${property.id}`}>{property.title}</a>
        {' · '}{property.owner?.full_name ?? 'Owner'}
      </p>
      <p className="m-0 text-sm text-slate-600">
        Status: {property.status} · {property.paid_until ? `Period: ${property.paid_from} to ${property.paid_until}` : 'Not paid'}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Status
          <select className="form-control" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
        <label className="text-sm">From
          <input type="date" className="form-control" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">To
          <input type="date" className="form-control" value={until} min={from} onChange={(e) => setUntil(e.target.value)} />
        </label>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>
          {busy ? 'Saving...' : 'Save'}
        </button>
        <span className="text-sm" role="status">{message}</span>
      </div>
    </div>
  )
}

export function PendingApprovals() {
  const [properties, setProperties] = useState<Property[]>([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    apiClient
      .get<Property[]>('/api/v1/admin/properties')
      .then((res) => setProperties(res.data))
      .catch((err) => setError(extractApiErrorMessage(err)))
  }, [])

  const term = search.trim().replace(/^#/, '').toLowerCase()
  // With no search, show what needs action. Searching covers every listing.
  const shown = properties.filter((property) =>
    term
      ? [property.listing_code, property.title, property.owner?.full_name]
          .some((value) => value?.toLowerCase().includes(term))
      : property.status === 'pending' || (property.status === 'approved' && !isPaid(property)),
  )

  return (
    <section className="space-y-3">
      <h2 className="m-0">Pending approvals ({shown.length})</h2>
      <input
        className="form-control"
        placeholder="Search by listing ID, title or owner name"
        aria-label="Search listings"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {shown.length === 0 && !error && <p className="text-slate-600">No listings to show.</p>}
      {shown.map((property) => (
        <ApprovalRow
          key={property.id}
          property={property}
          onSaved={(saved) => setProperties((list) => list.map((p) => (p.id === saved.id ? saved : p)))}
        />
      ))}
    </section>
  )
}