import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { useAuth } from '../context/authContextValue'
import { propertyService } from '../services/propertyService'
import { ACCOMMODATION_TYPE_OPTIONS } from '../types/property'
import type { AccommodationType, Property } from '../types/property'

const POPULAR_LOCATIONS = [
  { town: 'Colombo', subtitle: 'Universities, hospitals & commercial hubs' },
  { town: 'Moratuwa', subtitle: 'Student boarding near University of Moratuwa' },
  { town: 'Nugegoda', subtitle: 'Annexes & rooms near Jayewardenepura' },
  { town: 'Kandy', subtitle: 'Peradeniya, city centre & hill-country stays' },
  { town: 'Galle', subtitle: 'Karapitiya, coastal rooms & guest houses' },
  { town: 'Jaffna', subtitle: 'Northern university & town accommodation' },
]

export function HomePage() {
  const { isAuthenticated, user } = useAuth()
  const navigate = useNavigate()

  const [town, setTown] = useState('')
  const [accommodationType, setAccommodationType] = useState<AccommodationType | ''>('')
  const [featuredProperties, setFeaturedProperties] = useState<Property[]>([])
  const [isLoadingFeatured, setIsLoadingFeatured] = useState(true)

  useEffect(() => {
    let active = true
    propertyService
      .listProperties({ available_only: true, limit: 6, offset: 0 })
      .then((res) => {
        if (active) setFeaturedProperties(res.items)
      })
      .catch(() => {
        if (active) setFeaturedProperties([])
      })
      .finally(() => {
        if (active) setIsLoadingFeatured(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleQuickSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const params = new URLSearchParams()
    if (town.trim()) params.set('town', town.trim())
    if (accommodationType) params.set('accommodation_type', accommodationType)
    params.set('availability', 'available')

    const query = params.toString()
    navigate(query ? `/properties?${query}` : '/properties')
  }

  return (
    <main className="flex-1">
      {/* Hero Section */}
      <section className="container py-12 md:py-16">
        <div className="max-w-3xl space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6f4f1] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#0f766e]">
            <Sparkles size={13} /> Nawathena · නවාතැන · Sri Lanka
          </span>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-slate-900 leading-tight m-0">
            Find a place that feels like home.
          </h1>
          <p className="text-lg text-slate-600 leading-relaxed m-0">
            Discover student boarding, rooms near workplaces, annexes, apartments,
            houses, hostels, and guest houses across all 25 districts of Sri Lanka.
          </p>
        </div>

        <form
          className="mt-7 grid grid-cols-1 md:grid-cols-[1.4fr_1fr_auto] gap-3 rounded-2xl border border-[#e2e0d6] bg-white p-3 shadow-md"
          onSubmit={handleQuickSearch}
        >
          <div className="input-wrapper">
            <MapPin size={17} className="input-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search town or suburb (e.g., Moratuwa, Colombo, Kandy)"
              value={town}
              onChange={(e) => setTown(e.target.value)}
            />
          </div>

          <select
            aria-label="Accommodation type"
            className="form-control"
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

          <button type="submit" className="btn btn-primary">
            <Search size={17} /> Search Accommodation
          </button>
        </form>

        <div className="mt-4 flex flex-wrap gap-3">
          <Link to="/properties" className="btn btn-secondary btn-sm">
            Browse All Listings <ArrowRight size={15} />
          </Link>
          {isAuthenticated && user ? (
            <Link to="/dashboard" className="btn btn-ghost btn-sm">
              Go to Dashboard
            </Link>
          ) : (
            <Link to="/register?role=owner" className="btn btn-ghost btn-sm">
              List Your Property (First 3 Months Free)
            </Link>
          )}
        </div>
      </section>

      {/* Popular Sri Lankan Locations */}
      <section className="container py-8">
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <span className="eyebrow">Across Sri Lanka</span>
            <h2 className="text-2xl font-bold text-slate-900 m-0">
              Popular Sri Lankan Locations
            </h2>
          </div>
          <Link to="/properties" className="text-sm font-semibold">
            Explore map &amp; landmarks →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {POPULAR_LOCATIONS.map((loc) => (
            <Link
              key={loc.town}
              to={`/properties?town=${encodeURIComponent(loc.town)}`}
              className="group rounded-xl border border-[#e2e0d6] bg-white p-5 shadow-sm transition hover:border-[#0f766e] no-underline hover:no-underline"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-bold text-slate-900 group-hover:text-[#0f766e]">
                  <MapPin size={17} className="text-[#0f766e]" />
                  {loc.town}
                </span>
                <ArrowRight size={16} className="text-slate-400 group-hover:text-[#0f766e]" />
              </div>
              <p className="mt-1.5 text-sm text-slate-600 m-0">{loc.subtitle}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Accommodation Listings */}
      <section className="container py-8">
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <span className="eyebrow">Live Listings</span>
            <h2 className="text-2xl font-bold text-slate-900 m-0">
              Featured Accommodation
            </h2>
          </div>
          <Link to="/properties" className="text-sm font-semibold">
            View all listings →
          </Link>
        </div>

        {isLoadingFeatured ? (
          <div className="rounded-xl border border-[#e2e0d6] bg-white p-8 text-center text-sm text-slate-500">
            Loading featured listings...
          </div>
        ) : featuredProperties.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#e2e0d6] bg-white p-8 text-center space-y-3">
            <p className="text-slate-600 m-0">
              No live listings published yet. Be the first property owner to advertise on
              Nawathena!
            </p>
            <Link to="/register?role=owner" className="btn btn-primary btn-sm">
              Publish a Listing
            </Link>
          </div>
        ) : (
          <div className="property-grid">
            {featuredProperties.map((property) => (
              <PropertyCard key={property.id} property={property} />
            ))}
          </div>
        )}
      </section>

      {/* Accommodation Categories */}
      <section className="container py-8">
        <div className="mb-5">
          <span className="eyebrow">Browse by Category</span>
          <h2 className="text-2xl font-bold text-slate-900 m-0">
            Accommodation Categories
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {ACCOMMODATION_TYPE_OPTIONS.map((cat) => (
            <Link
              key={cat.value}
              to={`/properties?accommodation_type=${cat.value}`}
              className="rounded-xl border border-[#e2e0d6] bg-white px-4 py-3.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-[#0f766e] hover:text-[#0f766e] no-underline hover:no-underline"
            >
              {cat.label}
            </Link>
          ))}
        </div>
      </section>

      {/* How Nawathena Works */}
      <section className="container py-8">
        <div className="mb-5">
          <span className="eyebrow">Simple &amp; Transparent</span>
          <h2 className="text-2xl font-bold text-slate-900 m-0">
            How Nawathena Works
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <article className="highlight-card">
            <div className="highlight-icon">
              <Search size={20} />
            </div>
            <h2>1. Search by Town or Landmark</h2>
            <p>
              Filter by rental budget, accommodation type, facilities, and PostGIS
              distance (1, 3, 5, or 10 km) near universities, hospitals, and stations.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon">
              <Compass size={20} />
            </div>
            <h2>2. Compare Real Distances &amp; Save</h2>
            <p>
              Inspect straight-line vs actual OpenStreetMap road route distances, view
              photos, and bookmark favourites to your customer account.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon">
              <ShieldCheck size={20} />
            </div>
            <h2>3. Connect Directly with Owners</h2>
            <p>
              Send inquiries directly to verified property owners and track your entire
              inquiry history from your personal dashboard.
            </p>
          </article>
        </div>
      </section>

      {/* Benefits for Property Owners & CTA */}
      <section className="container py-8 pb-14">
        <div className="rounded-2xl border border-[#e2e0d6] bg-white p-6 md:p-10 shadow-sm grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8 items-center">
          <div className="space-y-4">
            <span className="eyebrow">For Property Owners</span>
            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 m-0">
              Advertise your boarding, room, annex, or apartment across Sri Lanka
            </h2>
            <ul className="space-y-2 text-sm text-slate-600 list-none p-0 m-0">
              <li className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-[#0f766e] shrink-0" />
                <span><strong>First 3 months free</strong> for every new property listing</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-[#0f766e] shrink-0" />
                <span>Simple <strong>LKR 200 / month</strong> per active listing afterward</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-[#0f766e] shrink-0" />
                <span>Upload multiple Cloudinary photos, set cover images &amp; manage availability</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-[#0f766e] shrink-0" />
                <span>Receive and manage customer inquiries in one owner dashboard</span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-[#f1efe7] p-6 space-y-4 border border-[#e2e0d6]">
            <div className="flex items-center gap-2.5 text-[#0f766e] font-bold">
              <Building2 size={20} />
              <span>Start listing today</span>
            </div>
            <p className="text-sm text-slate-600 m-0">
              Create a free Property Owner account in under a minute and publish your
              first listing with zero upfront cost.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/register?role=owner" className="btn btn-primary w-full">
                Register as Property Owner <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
