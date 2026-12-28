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
            {isAuthenticated && user ? (
              <Link to="/dashboard" className="btn btn-primary">
                Go to {user.role === 'owner' ? 'Owner' : user.role === 'admin' ? 'Admin' : 'My'} Dashboard
                <ArrowRight size={18} />
              </Link>
            ) : (
              <>
                <Link to="/register" className="btn btn-primary">
                  Create free account
                  <ArrowRight size={18} />
                </Link>
                <Link to="/login" className="btn btn-secondary">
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
              Search near universities, hospitals, and transit hubs, save favourites, and
              contact owners directly.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon">
              <Building2 size={22} />
            </div>
            <h2>Property Owners</h2>
            <p>
              List boarding rooms, annexes, or apartments with photos, pricing, and
              facilities management.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon">
              <ShieldCheck size={22} />
            </div>
            <h2>Role-Protected Access</h2>
            <p>
              Secured with FastAPI, bcrypt password hashing, and signed JWT access tokens
              for customers, owners, and admins.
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
