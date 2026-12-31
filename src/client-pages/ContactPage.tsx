import { useLanguage } from '../i18n/useLanguage'
import { Mail } from 'lucide-react'

const CONTACT_EMAIL = 'nawathena.info@gmail.com'

export function ContactPage() {
  const { t } = useLanguage()

  return (
    <main className="catalog-page">
      <div className="container contact-shell">
        <section className="contact-header">
          <span className="eyebrow">{t('Get in Touch')}</span>
          <h1>{t('Contact Nawathena')}</h1>
        </section>

        <section className="panel-card contact-card">
          <div className="contact-icon-badge" aria-hidden="true">
            <Mail size={24} />
          </div>
          <div className="contact-card-body">
            <span className="contact-label">{t('Email')}</span>
            <a href={`mailto:${CONTACT_EMAIL}`} className="contact-email-link">
              {CONTACT_EMAIL}
            </a>
          </div>
        </section>
      </div>
    </main>
  )
}
