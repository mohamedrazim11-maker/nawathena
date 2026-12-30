import { useLanguage } from '../i18n/useLanguage'
import { Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'

const CURRENT_YEAR = new Date().getFullYear()
const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL
const SUPPORT_PHONE = process.env.NEXT_PUBLIC_SUPPORT_PHONE

const SOCIAL_LINKS = [
  { name: 'facebook', url: process.env.NEXT_PUBLIC_FACEBOOK_URL },
  { name: 'youtube', url: process.env.NEXT_PUBLIC_YOUTUBE_URL },
  { name: 'instagram', url: process.env.NEXT_PUBLIC_INSTAGRAM_URL },
]

const STEPS = [
  { icon: 'navbar/browse', title: 'Search', text: 'Find your ideal place' },
  { icon: 'utility/calendar', title: 'Contact', text: 'Get in touch with the owner' },
  { icon: 'navbar/home', title: 'Stay', text: 'Enjoy your new home' },
]

export function Footer() {
  const { t } = useLanguage()
  const { isAuthenticated, user } = useAuth()

  return (
    <footer className="nw-footer">
      <div className="container nw-footer-how">
        <h2>{t("How Nawathena Works?")}</h2>
        <ol className="nw-steps">
          {STEPS.map(({ icon, title, text }) => (
            <li key={title}>
              <span><img className="nw-icon" src={`/assets/${icon}.png`} width={24} height={24} alt="" /></span>
              <strong>{t(title)}</strong>
              {t(text)}
            </li>
          ))}
        </ol>
      </div>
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