import { useEffect, useState } from 'react'
import {
  ArrowLeftRight,
  Building2,
  ClipboardCheck,
  CreditCard,
  Flag,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  UserCircle2,
  X,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { useLanguage } from '../i18n/useLanguage'
import type { Language } from '../i18n/types'
import type { UserRole } from '../types/auth'
import './Navbar.css'

const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Customer',
  owner: 'Property Owner',
  admin: 'Admin',
}

const LANGUAGE_PROMPT_STORAGE_KEY = 'nawathena_lang_prompt_seen_at'
const LANGUAGE_PROMPT_COOLDOWN_MS = 4 * 60 * 60 * 1000

export function Navbar() {
  const { user, availableRoles, isAuthenticated, isLoading, logout, selectRole } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { language, setLanguage, t } = useLanguage()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isSwitchingRole, setIsSwitchingRole] = useState(false)
  const [showLanguagePrompt, setShowLanguagePrompt] = useState(false)

  useEffect(() => {
    if (isLoading || isAuthenticated) {
      setShowLanguagePrompt(false)
      return
    }
    try {
      const raw = window.localStorage.getItem(LANGUAGE_PROMPT_STORAGE_KEY)
      const lastSeen = raw ? Number(raw) : 0
      const shouldShow =
        !raw ||
        !Number.isFinite(lastSeen) ||
        Date.now() - lastSeen >= LANGUAGE_PROMPT_COOLDOWN_MS

      if (shouldShow) {
        setShowLanguagePrompt(true)
        window.localStorage.setItem(LANGUAGE_PROMPT_STORAGE_KEY, String(Date.now()))
      }
    } catch {
      setShowLanguagePrompt(true)
    }
  }, [isLoading, isAuthenticated])

  const dismissLanguagePrompt = () => {
    setShowLanguagePrompt(false)
    try {
      window.localStorage.setItem(LANGUAGE_PROMPT_STORAGE_KEY, String(Date.now()))
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }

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
    } catch {
      navigate('/login')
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

  const navClass = (active: boolean) => `nwh-link ${active ? 'is-active' : ''}`
  const isBrowseActive =
    location.pathname.startsWith('/properties') &&
    location.pathname !== '/properties/new' &&
    !/^\/properties\/[^/]+\/edit$/.test(location.pathname)
  const firstName = user?.full_name.split(' ')[0] ?? ''

  return (
    <header className={`nwh ${isActive('/') ? 'is-home' : ''}`}>
      <div className="nwh-panel">
        <div className="nwh-bar">
          <Link to="/" className="nwh-brand" onClick={() => setMobileOpen(false)}>
            <img src="/assets/logos/navbar_logo.png" alt={t("Nawathena නවාතැන")} />
          </Link>

        <nav className="nwh-nav" aria-label={t('Main navigation')}>
          <Link to="/" className={navClass(isActive('/'))}>
            <img className="nwh-icon" src="/assets/navbar/home.png" alt="" />
            <span>{t('Home')}</span>
          </Link>
          <Link to="/properties" className={navClass(isBrowseActive)}>
            <img className="nwh-icon" src="/assets/navbar/browse.png" alt="" />
            <span>{t('Browse')}</span>
          </Link>
          <Link to="/about" className={navClass(isActive('/about'))}>
            <img className="nwh-icon" src="/assets/navbar/about_us.png" alt="" />
            <span>{t('About Us')}</span>
          </Link>
          <Link to="/contact" className={navClass(isActive('/contact'))}>
            <img className="nwh-icon" src="/assets/navbar/contact.png" alt="" />
            <span>{t('Contact')}</span>
          </Link>

          {isAuthenticated && user?.role === 'customer' && (
            <>
              <Link to="/customer/favourites" className={navClass(isActive('/customer/favourites'))}>
                <img className="nwh-icon" src="/assets/navbar/favorites.png" alt="" />
                <span>{t('Favourites')}</span>
              </Link>
              <Link to="/customer/inquiries" className={navClass(isActive('/customer/inquiries'))}>
                <MessageSquare size={18} />
                <span>{t('Inquiries')}</span>
              </Link>
            </>
          )}

          {isAuthenticated && user?.role === 'owner' && (
            <>
              <Link to="/owner/dashboard" className={navClass(isOwnerAreaActive)}>
                <Building2 size={18} />
                <span>{t('Owner Dashboard')}</span>
              </Link>
              <Link to="/owner/inquiries" className={navClass(isActive('/owner/inquiries'))}>
                <MessageSquare size={18} />
                <span>{t('Inquiries')}</span>
              </Link>
              <Link to="/owner/subscriptions" className={navClass(isActive('/owner/subscriptions'))}>
                <CreditCard size={18} />
                <span>{t('Subscriptions')}</span>
              </Link>
            </>
          )}

          {isAuthenticated && user?.role === 'admin' && (
            <>
              <Link to="/adminNawathen" className={navClass(isActive('/adminNawathen'))}>
                <LayoutDashboard size={18} />
                <span>{t('Admin')}</span>
              </Link>
              <Link to="/admin/properties" className={navClass(isActive('/admin/properties'))}>
                <ClipboardCheck size={18} />
                <span>{t('Approvals')}</span>
              </Link>
              <Link to="/admin/reports" className={navClass(isActive('/admin/reports'))}>
                <Flag size={18} />
                <span>{t('Reports')}</span>
              </Link>
            </>
          )}
        </nav>

          <div className="nwh-actions">
            {isAuthenticated && user ? (
              <div className="nwh-account">
                <Link
                  to={user.role === 'admin' ? '/dashboard' : '/profile'}
                  className={`nwh-profile ${isActive('/profile') || (user.role === 'admin' && isActive('/dashboard')) ? 'is-active' : ''}`}
                >
                  <UserCircle2 size={22} />
                  <span className="nwh-profile-text">
                    <strong>{firstName}</strong>
                    {firstName !== t(ROLE_LABELS[user.role]) && (
                      <small>{t(ROLE_LABELS[user.role])}</small>
                    )}
                  </span>
                </Link>
                {alternateRole && (
                  <button
                    type="button"
                    className="nwh-button"
                    disabled={isSwitchingRole}
                    onClick={handleSwitchRole}
                    title={t(alternateRole === 'owner' ? 'Switch to Owner' : 'Switch to Customer')}
                    aria-label={t(alternateRole === 'owner' ? 'Switch to Owner' : 'Switch to Customer')}
                  >
                    <ArrowLeftRight size={16} />
                    <span className="nwh-label">{t(alternateRole === 'owner' ? 'Switch to Owner' : 'Switch to Customer')}</span>
                  </button>
                )}
                <button type="button" className="nwh-button" onClick={handleLogout} title={t('Sign out')} aria-label={t('Sign out')}>
                  <LogOut size={16} />
                  <span className="nwh-label">{t('Sign out')}</span>
                </button>
              </div>
            ) : (
              <div className="nwh-account">
                <Link to="/customer/favourites" className="nwh-button nwh-button--icon" aria-label={t("Favourites")}>
                  <img className="nwh-icon" src="/assets/navbar/favorites.png" alt="" />
                </Link>
                <Link to="/login" className="nwh-button">
                  <img className="nwh-icon" src="/assets/navbar/login.png" alt="" />
                  {t('Login')}
                </Link>
                <Link to="/register" className="nwh-button nwh-button--primary">
                  {t('Register')}
                </Link>
              </div>
            )}

            <div className="nwh-language-wrap">
              <label className="nwh-language">
                <span className="sr-only">{t('Language')}</span>
                <select
                  aria-label={t('Language')}
                  value={language}
                  onChange={(event) => {
                    setLanguage(event.target.value as Language)
                    dismissLanguagePrompt()
                  }}
                >
                  <option value="en">English</option>
                  <option value="si">සිංහල</option>
                  <option value="ta">தமிழ்</option>
                </select>
              </label>

              {showLanguagePrompt && !isAuthenticated && (
                <div className="nwh-lang-hint" role="status" aria-live="polite">
                  <button
                    type="button"
                    className="nwh-lang-hint-close"
                    onClick={dismissLanguagePrompt}
                    aria-label="Close language notification"
                  >
                    <X size={14} />
                  </button>
                  <p className="nwh-lang-hint-en">
                    Change language here (English / සිංහල)
                  </p>
                  <p className="nwh-lang-hint-si">
                    භාෂාව වෙනස් කිරීමට මෙතැනින් තෝරන්න
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              className="nwh-button nwh-button--icon nwh-toggle"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={t("Toggle navigation menu")}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

      </div>

      {mobileOpen && (
        <div className="nwh-mobile">
          <div className="nwh-mobile-list">
            <Link to="/properties" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Browse Accommodation')}</Link>
            <Link to="/about" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('About Us')}</Link>
            <Link to="/contact" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Contact Us')}</Link>
            {isAuthenticated && user ? (
              <>
                <Link to={user.role === 'customer' ? '/profile' : '/dashboard'} className="nwh-link" onClick={() => setMobileOpen(false)}>{t(user.role === 'customer' ? 'My Profile' : 'Dashboard')}</Link>
                {user.role === 'customer' && (
                  <>
                    <Link to="/customer/favourites" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Favourite Properties')}</Link>
                    <Link to="/customer/inquiries" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('My Inquiries')}</Link>
                  </>
                )}
                {user.role === 'owner' && (
                  <>
                    <Link to="/owner/dashboard" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Owner Dashboard')}</Link>
                    <Link to="/properties/new" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Add Property')}</Link>
                    <Link to="/owner/inquiries" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Manage Inquiries')}</Link>
                    <Link to="/owner/subscriptions" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Subscriptions')}</Link>
                  </>
                )}
                {user.role === 'admin' && (
                  <>
                    <Link to="/adminNawathen" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Admin Dashboard')}</Link>
                    <Link to="/admin/users" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('User Management')}</Link>
                    <Link to="/admin/properties" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Property Approval')}</Link>
                    <Link to="/admin/reports" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Reports')}</Link>
                    <Link to="/admin/subscriptions" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Subscriptions')}</Link>
                  </>
                )}
                <Link to="/profile" className="nwh-link" onClick={() => setMobileOpen(false)}>{t('Profile Management')}</Link>
                {alternateRole && (
                  <button
                    type="button"
                    className="nwh-button"
                    disabled={isSwitchingRole}
                    onClick={handleSwitchRole}
                  >
                    <ArrowLeftRight size={14} />
                    {t(alternateRole === 'owner' ? 'Switch to Owner' : 'Switch to Customer')}
                  </button>
                )}
                <button type="button" className="nwh-button" onClick={handleLogout}>
                  {t('Sign out')}
                </button>
              </>
            ) : (
              <div className="nwh-mobile-auth">
                <Link to="/login" className="nwh-button" onClick={() => setMobileOpen(false)}>{t('Sign in')}</Link>
                <Link to="/register" className="nwh-button nwh-button--primary" onClick={() => setMobileOpen(false)}>{t('Register')}</Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  )
}