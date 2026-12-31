import { useLanguage } from '../i18n/useLanguage'
import { Mail } from 'lucide-react'

const CONTACT_EMAIL = 'nawathena.info@gmail.com'

export function ContactPage() {
  const { t } = useLanguage()

  return (
    <main className="catalog-page">
      <div className="container max-w-2xl space-y-6">
        <section className="space-y-2">
          <span className="eyebrow">{t('Get in Touch')}</span>
          <h1 className="text-3xl font-bold text-slate-900 m-0">{t('Contact Nawathena')}</h1>
        </section>

        <section className="panel-card space-y-4">
          <h2>{t('Email')}</h2>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="inline-flex items-center gap-2 text-base font-semibold text-[#0f766e]"
          >
            <Mail size={18} />
            <span>{CONTACT_EMAIL}</span>
          </a>
        </section>
      </div>
    </main>
  )
}
