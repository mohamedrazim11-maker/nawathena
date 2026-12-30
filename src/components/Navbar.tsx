import { useState } from 'react'
import {
  ArrowLeftRight,
  Building2,
  LogOut,
  MessageSquare,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { useLanguage } from '../i18n/useLanguage'
import type { Language } from '../i18n/types'
import type { UserRole } from '../types/auth'

const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Customer',
  owner: 'Property Owner',
  admin: 'Admin',
}

export function Navbar() {
  const { user, availableRoles, isAuthenticated, logout, selectRole } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { language, setLanguage, t } = useLanguage()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isSwitchingRole, setIsSwitchingRole] = useState(false)

  const handleLogout = async () => {
    setMobileOpen(false)
    await logout()
    navigate('/login')
  }

  const alternateRole =
    user && (user.role === 'customer' || user.role === 'owner')
      ? availableRoles.find((entry) => entry !== user.role) ?? null
      : null

  const handleSwitchRole = async () => {
    if (!alternateRole || isSwitchingRole) return
    setIsSwitchingRole(true)
    setMobileOpen(false)
    try {
      const switched = await selectRole(alternateRole)
      navigate(switched.role === 'owner' ? '/owner/dashboard' : '/')
    } finally {
      setIsSwitchingRole(false)
    }
  }

  const isActive = (path: string) => location.pathname === path
  const isOwnerAreaActive =
    isActive('/owner/dashboard') ||
    isActive('/my-properties') ||
    isActive('/properties/new') ||
    /^\/properties\/[^/]+\/edit$/.test(location.pathname)

  return (
    <header className={`site-header ${isActive('/') ? 'is-home' : ''}`}>
      <div className="container header-inner">
        <Link to="/" className="brand" onClick={() => setMobileOpen(false)}>
          <img className="brand-logo" src="/assets/logos/navbar_logo.png" alt={t("Nawathena නවාතැන")} />
        </Link>

        <label className="language-switcher">
          <span className="sr-only">{t('Language')}</span>
          <select
            aria-label={t('Language')}
            value={language}
            onChange={(event) => setLanguage(event.target.value as Language)}
          >
            <option value="en">English</option>
            <option value="si">සිංහල</option>
            <option value="ta">தமிழ்</option>
          </select>
        </label>

        <button
          type="button"
          className="xl:hidden inline-flex items-center justify-center rounded-lg border border-[#e2e0d6] p-2 text-slate-700"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={t("Toggle navigation menu")}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={20} /> : <img className="nav-icon" src="/assets/navbar/menu.png" alt="" />}
        </button>

        <nav
          className="hidden xl:flex items-center gap-1.5 flex-nowrap"
          aria-label={t('Main navigation')}
        >
          <Link to="/" className={`nav-link ${isActive('/') ? 'is-active' : ''}`}>
            <img className="nav-icon" src="/assets/navbar/home.png" alt="" />
            <span>{t('Home')}</span>
          </Link>
          <Link
            to="/properties"
            className={`nav-link ${location.pathname.startsWith('/properties') && location.pathname !== '/properties/new' && !/^\/properties\/[^/]+\/edit$/.test(location.pathname) ? 'is-active' : ''}`}
          >
            <img className="nav-icon" src="/assets/navbar/browse.png" alt="" />
            <span>{t('Browse')}</span>
          </Link>
          <Link
            to="/about"
            className={`nav-link ${isActive('/about') ? 'is-active' : ''}`}
          >
            <img className="nav-icon" src="/assets/navbar/about_us.png" alt="" />
            <span>{t('About Us')}</span>
          </Link>
          <Link
            to="/contact"
            className={`nav-link ${isActive('/contact') ? 'is-active' : ''}`}
          >
            <img className="nav-icon" src="/assets/navbar/contact.png" alt="" />
            <span>{t('Contact')}</span>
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
                    <span>{t('Favourites')}</span>
                  </Link>
                  <Link
                    to="/customer/inquiries"
                    className={`nav-link ${isActive('/customer/inquiries') ? 'is-active' : ''}`}
                  >
                    <MessageSquare size={15} />
                    <span>{t('Inquiries')}</span>
                  </Link>
                </>
              )}

              {user.role === 'owner' && (
                <>
                  <Link
                    to="/owner/dashboard"
                    className={`nav-link ${isOwnerAreaActive ? 'is-active' : ''}`}
                  >
                    <Building2 size={15} />
                    <span>{t('Owner Dashboard')}</span>
                  </Link>
                  <Link
                    to="/owner/inquiries"
                    className={`nav-link ${isActive('/owner/inquiries') ? 'is-active' : ''}`}
                  >
                    <MessageSquare size={15} />
                    <span>{t('Inquiries')}</span>
                  </Link>
                  <Link
                    to="/owner/subscriptions"
                    className={`nav-link ${isActive('/owner/subscriptions') ? 'is-active' : ''}`}
                  >
                    <span>{t('Subscriptions')}</span>
                  </Link>
                </>
              )}

              {user.role === 'admin' && (
                <>
                  <Link
                    to="/adminNawathen"
                    className={`nav-link ${isActive('/adminNawathen') ? 'is-active' : ''}`}
                  >
                    <span>{t('Admin')}</span>
                  </Link>
                  <Link
                    to="/admin/properties"
                    className={`nav-link ${isActive('/admin/properties') ? 'is-active' : ''}`}
                  >
                    <span>{t('Approvals')}</span>
                  </Link>
                  <Link
                    to="/admin/reports"
                    className={`nav-link ${isActive('/admin/reports') ? 'is-active' : ''}`}
                  >
                    <span>{t('Reports')}</span>
                  </Link>
                </>
              )}

              <Link
                to={user.role === 'admin' ? '/dashboard' : '/profile'}
                className={`nav-link ${isActive('/profile') || (user.role === 'admin' && isActive('/dashboard')) ? 'is-active' : ''}`}
              >
                <UserCircle2 size={16} />
                <span>{user.full_name.split(' ')[0]}</span>
              </Link>
              <span className={`role-pill role-pill--${user.role}`}>
                <ShieldCheck size={14} />
                {t(ROLE_LABELS[user.role])}
              </span>
              {alternateRole && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isSwitchingRole}
                  onClick={handleSwitchRole}
                >
                  <ArrowLeftRight size={14} />
                  {t(alternateRole === 'owner' ? 'Switch to Owner' : 'Switch to Customer')}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleLogout}
              >
                <LogOut size={15} />
                {t('Sign out')}
              </button>
            </>
          ) : (
            <>
              <Link to="/customer/favourites" className="nav-link" aria-label={t("Favourites")}>
                <img className="nav-icon" src="/assets/navbar/favorites.png" alt="" />
              </Link>
              <Link
                to="/login"
                className={`nav-link ${isActive('/login') ? 'is-active' : ''}`}
              >
                <img className="nav-icon" src="/assets/navbar/login.png" alt="" />
                {t('Login')}
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                <img className="nav-icon" src="/assets/navbar/login.png" alt="" />
                {t('Register')}
              </Link>
            </>
          )}
        </nav>
      </div>

      {mobileOpen && (
        <div className="xl:hidden border-t border-[#e2e0d6] bg-white px-4 py-3 space-y-2">
          <div className="grid gap-1">
            <Link to="/properties" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Browse Accommodation')}</Link>
            <Link to="/about" className="nav-link" onClick={() => setMobileOpen(false)}>{t('About Us')}</Link>
            <Link to="/contact" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Contact Us')}</Link>
            {isAuthenticated && user ? (
              <>
                <Link to={user.role === 'customer' ? '/profile' : '/dashboard'} className="nav-link" onClick={() => setMobileOpen(false)}>{t(user.role === 'customer' ? 'My Profile' : 'Dashboard')}</Link>
                {user.role === 'customer' && (
                  <>
                    <Link to="/customer/favourites" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Favourite Properties')}</Link>
                    <Link to="/customer/inquiries" className="nav-link" onClick={() => setMobileOpen(false)}>{t('My Inquiries')}</Link>
                  </>
                )}
                {user.role === 'owner' && (
                  <>
                    <Link to="/owner/dashboard" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Owner Dashboard')}</Link>
                    <Link to="/properties/new" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Add Property')}</Link>
                    <Link to="/owner/inquiries" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Manage Inquiries')}</Link>
                    <Link to="/owner/subscriptions" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Subscriptions')}</Link>
                  </>
                )}
                {user.role === 'admin' && (
                  <>
                    <Link to="/adminNawathen" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Admin Dashboard')}</Link>
                    <Link to="/admin/users" className="nav-link" onClick={() => setMobileOpen(false)}>{t('User Management')}</Link>
                    <Link to="/admin/properties" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Property Approval')}</Link>
                    <Link to="/admin/reports" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Reports')}</Link>
                    <Link to="/admin/subscriptions" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Subscriptions')}</Link>
                  </>
                )}
                <Link to="/profile" className="nav-link" onClick={() => setMobileOpen(false)}>{t('Profile Management')}</Link>
                {alternateRole && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm w-full"
                    disabled={isSwitchingRole}
                    onClick={handleSwitchRole}
                  >
                    <ArrowLeftRight size={14} />
                    {t(alternateRole === 'owner' ? 'Switch to Owner' : 'Switch to Customer')}
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm w-full" onClick={handleLogout}>
                  {t('Sign out')}
                </button>
              </>
            ) : (
              <div className="flex gap-2 pt-2">
                <Link to="/login" className="btn btn-secondary btn-sm flex-1" onClick={() => setMobileOpen(false)}>{t('Sign in')}</Link>
                <Link to="/register" className="btn btn-primary btn-sm flex-1" onClick={() => setMobileOpen(false)}>{t('Register')}</Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  )
}