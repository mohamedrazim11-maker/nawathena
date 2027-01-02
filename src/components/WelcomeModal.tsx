import { useEffect, useState } from 'react'
import { ArrowRight, Compass, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../i18n/useLanguage'

const WELCOME_STORAGE_KEY = 'nawathena_welcome_seen'

export function WelcomeModal() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(WELCOME_STORAGE_KEY) !== '1') {
        setIsOpen(true)
      }
    } catch {
      setIsOpen(true)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  const markSeen = () => {
    try {
      window.sessionStorage.setItem(WELCOME_STORAGE_KEY, '1')
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }

  const closeModal = () => {
    markSeen()
    setIsOpen(false)
  }

  const handlePostAd = () => {
    markSeen()
    setIsOpen(false)
    navigate('/register?role=owner')
  }

  if (!isOpen) return null

  return (
    <div
      className="nw-welcome-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nw-welcome-heading"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeModal()
      }}
    >
      <div className="nw-welcome-modal">
        <button
          type="button"
          className="nw-welcome-close"
          onClick={closeModal}
          aria-label={t('Close welcome popup')}
        >
          <X size={18} />
        </button>

        <div className="nw-welcome-media">
          <img
            src="/images/navBackround.jpeg"
            alt={t('Sri Lankan accommodation on Nawathena')}
          />
          <div className="nw-welcome-media-overlay">
            <img
              src="/assets/logos/navbar_logo.png"
              alt="Nawathena"
              className="nw-welcome-logo"
            />
          </div>
        </div>

        <div className="nw-welcome-body">
          <span className="nw-welcome-badge">{t('NEWLY LAUNCHED')}</span>
          <h2 id="nw-welcome-heading">
            {t('Be One of Our First 10 Property Owners!')}
          </h2>
          <p className="nw-welcome-subheading">
            {t('Help us build a better way to find accommodation in Sri Lanka.')}
          </p>

          <div className="nw-welcome-copy">
            <p>{t('Welcome to Nawathena!')}</p>
            <p>
              {t(
                "We are a newly launched accommodation platform, and we're looking for our first 10 active property owners to join us.",
              )}
            </p>
            <p>
              {t(
                "Register and publish your boarding place, house or room. Once your advertisement is published, we'll help promote your property to people actively searching for accommodation.",
              )}
            </p>
            <p className="nw-welcome-highlight">
              {t('Free for January — no payment needed.')}
            </p>
            <p className="nw-welcome-highlight">
              {t('No middlemen. Direct connections between property owners and customers.')}
            </p>
          </div>

          <div className="nw-welcome-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handlePostAd}
            >
              <span>{t('Post an Advertisement')}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeModal}
            >
              <Compass size={16} aria-hidden="true" />
              <span>{t('Explore Nawathena')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
