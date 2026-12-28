import { useState } from 'react'
import {
  Building2,
  LogOut,
  MessageSquare,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react'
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
  const [mobileOpen, setMobileOpen] = useState(false)

  const handleLogout = async () => {
    setMobileOpen(false)
    await logout()
    navigate('/login')
  }

  const isActive = (path: string) => location.pathname === path

  return (
    <header className={`site-header ${isActive('/') ? 'is-home' : ''}`}>
      <div className="container header-inner">
        <Link to="/" className="brand" onClick={() => setMobileOpen(false)}>
          <img className="brand-logo" src="/assets/logos/navbar_logo.png" alt="Nawathena නවාතැන" />
        </Link>

        <button
          type="button"
          className="md:hidden inline-flex items-center justify-center rounded-lg border border-[#e2e0d6] p-2 text-slate-700"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={20} /> : <img className="nav-icon" src="/assets/navbar/menu.png" alt="" />}
        </button>

        <nav
          className="hidden md:flex items-center gap-1.5 flex-wrap"
          aria-label="Main navigation"
        >
          <Link to="/" className={`nav-link ${isActive('/') ? 'is-active' : ''}`}>
            <img className="nav-icon" src="/assets/navbar/home.png" alt="" />
            <span>Home</span>
          </Link>
          <Link
            to="/properties"
            className={`nav-link ${location.pathname.startsWith('/properties') && location.pathname !== '/properties/new' ? 'is-active' : ''}`}
          >
            <img className="nav-icon" src="/assets/navbar/browse.png" alt="" />
            <span>Browse</span>
          </Link>
          <Link
            to="/about"
            className={`nav-link ${isActive('/about') ? 'is-active' : ''}`}
          >
            <img className="nav-icon" src="/assets/navbar/about_us.png" alt="" />
            <span>About Us</span>
          </Link>
          <Link
            to="/contact"
            className={`nav-link ${isActive('/contact') ? 'is-active' : ''}`}
          >
            <img className="nav-icon" src="/assets/navbar/contact.png" alt="" />
            <span>Contact</span>
          </Link>

          {isAuthenticated && user ? (
            <>
              {user.role === 'customer' && (
                <>
                  <Link
                    to="/customer/favourites"
                    className={`nav-link ${isActive('/customer/favourites') ? 'is-active' : ''}`}
                  >
                    <img className="nav-icon" src="/assets/navbar/favorites.png" alt="" />
                    <span>Favourites</span>
                  </Link>
                  <Link
                    to="/customer/inquiries"
                    className={`nav-link ${isActive('/customer/inquiries') ? 'is-active' : ''}`}
                  >
                    <MessageSquare size={15} />
                    <span>Inquiries</span>
                  </Link>
                </>
              )}

              {user.role === 'owner' && (
                <>
                  <Link
                    to="/owner/dashboard"
                    className={`nav-link ${isActive('/owner/dashboard') || isActive('/my-properties') ? 'is-active' : ''}`}
                  >
                    <Building2 size={15} />
                    <span>My Properties</span>
                  </Link>
                  <Link
                    to="/owner/inquiries"
                    className={`nav-link ${isActive('/owner/inquiries') ? 'is-active' : ''}`}
                  >
                    <MessageSquare size={15} />
                    <span>Inquiries</span>
                  </Link>
                  <Link
                    to="/owner/subscriptions"
                    className={`nav-link ${isActive('/owner/subscriptions') ? 'is-active' : ''}`}
                  >
                    <span>Subscriptions</span>
                  </Link>
                </>
              )}

              {user.role === 'admin' && (
                <>
                  <Link
                    to="/admin/dashboard"
                    className={`nav-link ${isActive('/admin/dashboard') ? 'is-active' : ''}`}
                  >
                    <span>Admin</span>
                  </Link>
                  <Link
                    to="/admin/properties"
                    className={`nav-link ${isActive('/admin/properties') ? 'is-active' : ''}`}
                  >
                    <span>Approvals</span>
                  </Link>
                  <Link
                    to="/admin/reports"
                    className={`nav-link ${isActive('/admin/reports') ? 'is-active' : ''}`}
                  >
                    <span>Reports</span>
                  </Link>
                </>
              )}

              <Link
                to="/dashboard"
                className={`nav-link ${isActive('/dashboard') || isActive('/customer/dashboard') || isActive('/profile') ? 'is-active' : ''}`}
              >
                <UserCircle2 size={16} />
                <span>{user.full_name.split(' ')[0]}</span>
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
                <LogOut size={15} />
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link to="/customer/favourites" className="nav-link" aria-label="Favourites">
                <img className="nav-icon" src="/assets/navbar/favorites.png" alt="" />
              </Link>
              <Link
                to="/login"
                className={`nav-link ${isActive('/login') ? 'is-active' : ''}`}
              >
                <img className="nav-icon" src="/assets/navbar/login.png" alt="" />
                Login
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                <img className="nav-icon" src="/assets/navbar/login.png" alt="" />
                Register
              </Link>
            </>
          )}
        </nav>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#e2e0d6] bg-white px-4 py-3 space-y-2">
          <div className="grid gap-1">
            <Link to="/properties" className="nav-link" onClick={() => setMobileOpen(false)}>Browse Accommodation</Link>
            <Link to="/about" className="nav-link" onClick={() => setMobileOpen(false)}>About Us</Link>
            <Link to="/contact" className="nav-link" onClick={() => setMobileOpen(false)}>Contact Us</Link>
            {isAuthenticated && user ? (
              <>
                <Link to="/dashboard" className="nav-link" onClick={() => setMobileOpen(false)}>Dashboard</Link>
                {user.role === 'customer' && (
                  <>
                    <Link to="/customer/favourites" className="nav-link" onClick={() => setMobileOpen(false)}>Favourite Properties</Link>
                    <Link to="/customer/inquiries" className="nav-link" onClick={() => setMobileOpen(false)}>My Inquiries</Link>
                  </>
                )}
                {user.role === 'owner' && (
                  <>
                    <Link to="/owner/dashboard" className="nav-link" onClick={() => setMobileOpen(false)}>Owner Dashboard</Link>
                    <Link to="/properties/new" className="nav-link" onClick={() => setMobileOpen(false)}>Add Property</Link>
                    <Link to="/owner/inquiries" className="nav-link" onClick={() => setMobileOpen(false)}>Manage Inquiries</Link>
                    <Link to="/owner/subscriptions" className="nav-link" onClick={() => setMobileOpen(false)}>Subscriptions</Link>
                  </>
                )}
                {user.role === 'admin' && (
                  <>
                    <Link to="/admin/dashboard" className="nav-link" onClick={() => setMobileOpen(false)}>Admin Dashboard</Link>
                    <Link to="/admin/users" className="nav-link" onClick={() => setMobileOpen(false)}>User Management</Link>
                    <Link to="/admin/properties" className="nav-link" onClick={() => setMobileOpen(false)}>Property Approval</Link>
                    <Link to="/admin/reports" className="nav-link" onClick={() => setMobileOpen(false)}>Reports</Link>
                    <Link to="/admin/subscriptions" className="nav-link" onClick={() => setMobileOpen(false)}>Subscriptions</Link>
                  </>
                )}
                <Link to="/profile" className="nav-link" onClick={() => setMobileOpen(false)}>Profile Management</Link>
                <button type="button" className="btn btn-ghost btn-sm w-full" onClick={handleLogout}>
                  Sign out
                </button>
              </>
            ) : (
              <div className="flex gap-2 pt-2">
                <Link to="/login" className="btn btn-secondary btn-sm flex-1" onClick={() => setMobileOpen(false)}>Sign in</Link>
                <Link to="/register" className="btn btn-primary btn-sm flex-1" onClick={() => setMobileOpen(false)}>Register</Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  )
}