import { Building2, Compass, LogOut, ShieldCheck, UserCircle2 } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import type { UserRole } from '../types/auth'

const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Customer',
  owner: 'Property Owner',
  admin: 'Admin',
}

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Building2 size={20} />
          </span>
          <span className="brand-text">
            <strong>Nawathena</strong>
            <small>නවාතැන</small>
          </span>
        </Link>

        <nav className="nav-links" aria-label="Main navigation">
          <Link
            to="/properties"
            className={`nav-link ${location.pathname.startsWith('/properties') && location.pathname !== '/properties/new' ? 'is-active' : ''}`}
          >
            <Compass size={16} />
            <span>Browse</span>
          </Link>

          {isAuthenticated && user ? (
            <>
              {user.role === 'owner' && (
                <Link
                  to="/my-properties"
                  className={`nav-link ${location.pathname === '/my-properties' ? 'is-active' : ''}`}
                >
                  <Building2 size={16} />
                  <span>My Properties</span>
                </Link>
              )}
              <Link
                to="/dashboard"
                className={`nav-link ${location.pathname === '/dashboard' ? 'is-active' : ''}`}
              >
                <UserCircle2 size={16} />
                <span>{user.full_name}</span>
              </Link>
              <span className={`role-pill role-pill--${user.role}`}>
                <ShieldCheck size={14} />
                {ROLE_LABELS[user.role]}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleLogout}
              >
                <LogOut size={16} />
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className={`nav-link ${location.pathname === '/login' ? 'is-active' : ''}`}
              >
                Sign in
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                Create account
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
