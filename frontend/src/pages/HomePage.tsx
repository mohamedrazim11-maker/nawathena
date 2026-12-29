import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { useAuth } from '../context/authContextValue'
import { propertyService } from '../services/propertyService'
import { ACCOMMODATION_TYPE_OPTIONS } from '../types/property'
import type { AccommodationType, Property } from '../types/property'

// File names in public/assets/categories
const CATEGORY_ICONS: Record<AccommodationType, string> = {
  student_boarding: 'student_boarding',
  working_boarding: 'student_boarding',
  private_room: 'rooms',
  shared_room: 'rooms',
  annex: 'annexes',
  apartment: 'apartments',
  house: 'houses',
  hostel: 'hostels',
  guest_house: 'guest_houses',
  short_term: 'short_stay',
}

const STEPS = [
  { icon: 'navbar/browse', title: 'Search', text: 'Find your ideal place' },
  { icon: 'utility/calendar', title: 'Contact', text: 'Get in touch with the owner' },
  { icon: 'navbar/home', title: 'Stay', text: 'Enjoy your new home' },
]

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <img className="nw-icon" src={`/assets/${name}.png`} width={size} height={size} alt="" />
}

const BENEFITS = [
  'Find places across Sri Lanka',
  'View photos and facilities',
  'Easy search and filters',
  'Support for many accommodation needs',
]

export function HomePage() {
  const { t } = useLanguage()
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

  const [towns, setTowns] = useState<string[]>([])

  useEffect(() => {
    let active = true
    propertyService
      .getSearchFilters()
      .then((res) => {
        if (active) setTowns(res.towns)
      })
      .catch(() => {
        if (active) setTowns([])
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

  const isOwner = isAuthenticated && user?.role === 'owner'

  return (
    <main className="flex-1">
      <section className="nw-hero">
        <h1 lang="si">නවාතැන</h1>
        <p className="nw-tagline" lang="si">සැනසුම සොයා ගන්න...</p>
        <p className="nw-subline" lang="si">නිවසක් මෙන් දැනෙන නවාතැනක් සොයා ගන්න.</p>

        <form className="nw-search" onSubmit={handleQuickSearch}>
          <label>
            <Icon name="utility/location" />
            <select aria-label={t("Location")} value={town} onChange={(e) => setTown(e.target.value)}>
              <option value="">{t("Select location")}</option>
              {towns.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            <Icon name="navbar/home" />
            <select
              aria-label={t("Accommodation type")}
              value={accommodationType}
              onChange={(e) => setAccommodationType(e.target.value as AccommodationType | '')}
            >
              <option value="">{t("Accommodation type")}</option>
              {ACCOMMODATION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{t(opt.label)}</option>
              ))}
            </select>
          </label>
          <span className="nw-available">
            <Icon name="utility/calendar" />{t("Available now")}</span>
          <button type="submit" className="btn btn-primary">
            <Icon name="navbar/browse" />{t("Search")}</button>
        </form>
      </section>

      <nav className="container nw-categories" aria-label={t("Accommodation categories")}>
        {ACCOMMODATION_TYPE_OPTIONS.map((cat) => {
          return (
            <Link key={cat.value} to={`/properties?accommodation_type=${cat.value}`}>
              <Icon name={`categories/${CATEGORY_ICONS[cat.value]}`} size={42} />
              <span className="nw-category-label">{t(cat.label)}</span>
            </Link>
          )
        })}
      </nav>

      <section className="container nw-featured">
        <div className="nw-heading">
          <h2><Icon name="navbar/home" size={28} />{' ' }{t("Featured Accommodations")}</h2>
          <Link to="/properties">{t("View All Properties")}{' ' }<ArrowRight size={15} /></Link>
        </div>
        {isLoadingFeatured ? (
          <div className="empty-state" role="status">{t("Loading featured listings...")}</div>
        ) : featuredProperties.length === 0 ? (
          <div className="empty-state">{t("No listings to show right now.")}</div>
        ) : (
          <div className="nw-grid">
            {featuredProperties.slice(0, 4).map((property) => (
              <PropertyCard key={property.id} property={property} variant="featured" />
            ))}
          </div>
        )}
      </section>

      <section className="container nw-bottom">
        <div>
          <h2>{t("How Nawathena Works?")}</h2>
          <ol className="nw-steps">
            {STEPS.map(({ icon, title, text }) => (
              <li key={title}>
                <span><Icon name={icon} size={24} /></span>
                <strong>{t(title)}</strong>
                {t(text)}
              </li>
            ))}
          </ol>
        </div>

        <div className="nw-panel nw-why">
          <h2><Icon name="utility/map" size={26} />{' ' }{t("Why Choose Nawathena?")}</h2>
          <ul>
            {BENEFITS.map((item) => (
              <li key={item}><CheckCircle2 size={16} aria-hidden="true" /> {t(item)}</li>
            ))}
          </ul>
        </div>

        <div className="nw-panel nw-owners">
          <h2>{t("For Property Owners")}</h2>
          <p>{t("Advertise your accommodation and reach more people in Sri Lanka.")}</p>
          <Link to={isOwner ? '/dashboard' : '/register?role=owner'} className="btn btn-primary btn-sm">
            {isOwner ? t('Go to Dashboard') : t('Register as an Owner')} <ArrowRight size={15} />
          </Link>
        </div>
      </section>
    </main>
  )
}