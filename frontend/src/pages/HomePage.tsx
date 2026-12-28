import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowRight,
  Building2,
  Compass,
  KeyRound,
  MapPin,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { ACCOMMODATION_TYPE_OPTIONS } from '../types/property'
import type { AccommodationType } from '../types/property'

export function HomePage() {
  const { isAuthenticated, user } = useAuth()
  const navigate = useNavigate()

  const [town, setTown] = useState('')
  const [accommodationType, setAccommodationType] = useState<AccommodationType | ''>('')
  const [maxRent, setMaxRent] = useState('')
  const [availableOnly, setAvailableOnly] = useState(true)

  const handleQuickSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const params = new URLSearchParams()
    if (town.trim()) params.set('town', town.trim())
    if (accommodationType) params.set('accommodation_type', accommodationType)
    if (maxRent.trim()) params.set('max_rent', maxRent.trim())
    if (availableOnly) params.set('availability', 'available')

    const query = params.toString()
    navigate(query ? `/properties?${query}` : '/properties')
  }

  return (
    <main className="home-main">
      <section className="hero-section container">
        <div className="hero-copy">
          <span className="eyebrow">Sri Lankan Accommodation Discovery</span>
          <h1>Find a place that feels like home.</h1>
          <p className="hero-subtitle">
            Discover student boarding, rooms near workplaces, annexes, apartments, and
            houses across Sri Lanka — or register as a property owner to publish your
            listings directly.
          </p>

          <form className="hero-search-bar" onSubmit={handleQuickSearch}>
            <div className="input-wrapper">
              <MapPin size={17} className="input-icon" aria-hidden="true" />
              <input
                type="text"
                placeholder="Town (e.g., Moratuwa, Colombo, Kandy)"
                value={town}
                onChange={(e) => setTown(e.target.value)}
              />
            </div>

            <select
              aria-label="Accommodation type"
              value={accommodationType}
              onChange={(e) =>
                setAccommodationType(e.target.value as AccommodationType | '')
              }
            >
              <option value="">Any accommodation type</option>
              {ACCOMMODATION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="number"
              min={0}
              step="500"
              className="form-control"
              placeholder="Max monthly rent (LKR)"
              aria-label="Max monthly rent"
              value={maxRent}
              onChange={(e) => setMaxRent(e.target.value)}
            />

            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
              />
              <span>Available</span>
            </label>

            <button type="submit" className="btn btn-primary">
              <Search size={17} />
              Search
            </button>
          </form>

          <div className="hero-actions">
            <Link to="/properties" className="btn btn-secondary">
              Browse All Properties
              <ArrowRight size={18} />
            </Link>
            {isAuthenticated && user ? (
              user.role === 'owner' ? (
                <Link to="/my-properties" className="btn btn-ghost">
                  Manage My Properties
                </Link>
              ) : (
                <Link to="/dashboard" className="btn btn-ghost">
                  Open Dashboard
                </Link>
              )
            ) : (
              <>
                <Link to="/register" className="btn btn-ghost">
                  Create free account
                </Link>
                <Link to="/login" className="btn btn-ghost">
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="role-highlights">
          <article className="highlight-card">
            <div className="highlight-icon">
              <Compass size={22} />
            </div>
            <h2>Accommodation Seekers</h2>
            <p>
              Search boarding, private and shared rooms, annexes, apartments, houses,
              hostels, and guest houses by town, budget, and facilities.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon">
              <Building2 size={22} />
            </div>
            <h2>Property Owners</h2>
            <p>
              Create, edit, upload Cloudinary photos, update availability, and delete
              your property listings from one dashboard.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon">
              <ShieldCheck size={22} />
            </div>
            <h2>Owner-Protected Listings</h2>
            <p>
              Secured with FastAPI, bcrypt password hashing, and signed JWT access tokens
              so only owners can manage their own listings.
            </p>
          </article>
        </div>

        {!isAuthenticated && (
          <div className="quick-role-banner">
            <KeyRound size={18} />
            <span>
              Want to list a property right away?{' '}
              <Link to="/register?role=owner">Register as a Property Owner</Link>
            </span>
          </div>
        )}
      </section>
    </main>
  )
}
