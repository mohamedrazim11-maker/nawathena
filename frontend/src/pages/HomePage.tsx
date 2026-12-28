import { ArrowRight, Building2, Compass, KeyRound, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'

export function HomePage() {
  const { isAuthenticated, user } = useAuth()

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

          <div className="hero-actions">
            <Link to="/properties" className="btn btn-primary">
              Browse Properties
              <ArrowRight size={18} />
            </Link>
            {isAuthenticated && user ? (
              user.role === 'owner' ? (
                <Link to="/my-properties" className="btn btn-secondary">
                  Manage My Properties
                </Link>
              ) : (
                <Link to="/dashboard" className="btn btn-secondary">
                  Open Dashboard
                </Link>
              )
            ) : (
              <>
                <Link to="/register" className="btn btn-secondary">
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
              Browse boarding, private and shared rooms, annexes, apartments, houses,
              hostels, and guest houses without registration.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon">
              <Building2 size={22} />
            </div>
            <h2>Property Owners</h2>
            <p>
              Create, edit, update availability, and delete your property listings with
              rental pricing, address, and facilities.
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
