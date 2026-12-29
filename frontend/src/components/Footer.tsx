import { useLanguage } from '../i18n/useLanguage'
import { Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'

const CURRENT_YEAR = new Date().getFullYear()
const SUPPORT_EMAIL: string | undefined = import.meta.env.VITE_SUPPORT_EMAIL
const SUPPORT_PHONE: string | undefined = import.meta.env.VITE_SUPPORT_PHONE

const SOCIAL_LINKS = [
  { name: 'facebook', url: import.meta.env.VITE_FACEBOOK_URL as string | undefined },
  { name: 'youtube', url: import.meta.env.VITE_YOUTUBE_URL as string | undefined },
  { name: 'instagram', url: import.meta.env.VITE_INSTAGRAM_URL as string | undefined },
]

export function Footer() {
  const { t } = useLanguage()
  const { isAuthenticated, user } = useAuth()

  return (
    <footer className="nw-footer">
      <div className="container">
        <Link to="/">
          <img className="nw-footer-logo" src="/assets/logos/navbar_logo.png" alt={t("Nawathena නවාතැන")} />
        </Link>
        <nav aria-label={t("Footer")}>
          <Link to="/">{t("Home")}</Link>
          <Link to="/about">{t("About Us")}</Link>
          <Link to="/contact">{t("Contact")}</Link>
          {!isAuthenticated ? (
            <>
              <Link to="/register?role=owner">{t("List Your Property")}</Link>
              <Link to="/login">{t("Sign In")}</Link>
            </>
          ) : (
            <>
              <Link to="/dashboard">{t("My Dashboard")}</Link>
              {user?.role === 'owner' && <Link to="/owner/subscriptions">{t('Owner Subscriptions')}</Link>}
            </>
          )}
        </nav>
        <em>{t("Find a place that feels like home.")}</em>
        <div className="nw-social">
          {SOCIAL_LINKS.map(({ name, url }) => {
            const icon = <img src={`/assets/social/${name}.png`} alt={name} />
            return url ? (
              <a key={name} href={url} target="_blank" rel="noreferrer">{icon}</a>
            ) : (
              <span key={name}>{icon}</span>
            )
          })}
        </div>
        <span className="inline-flex items-center gap-1.5">
          <MapPin size={16} />{t("Sri Lanka")}</span>
        {SUPPORT_EMAIL && <a href={`mailto:${SUPPORT_EMAIL}`}><Mail size={16} /> {SUPPORT_EMAIL}</a>}
        {SUPPORT_PHONE && <a href={`tel:${SUPPORT_PHONE}`}><Phone size={16} /> {SUPPORT_PHONE}</a>}
        <small>&copy; {CURRENT_YEAR} Nawathena</small>
      </div>
    </footer>
  )
}