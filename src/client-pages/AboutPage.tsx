import { useLanguage } from '../i18n/useLanguage'
import { Building2, Compass, FileText, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

export function AboutPage() {
  const { t } = useLanguage()
  return (
    <main className="catalog-page">
      <div className="container max-w-4xl space-y-8">
        <section className="space-y-3">
          <span className="eyebrow">{t("About Nawathena · නවාතැන")}</span>
          <h1 className="text-3xl md:text-4xl font-bold text-slate-900 m-0">{t("Find a place that feels like home.")}</h1>
          <p className="text-base text-slate-600 leading-relaxed m-0">{t("Nawathena is a Sri Lankan location-based accommodation discovery platform built to bring scattered boarding, room, annex, apartment, house, hostel, and guest house listings into one transparent, easy-to-search marketplace.")}</p>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <article className="highlight-card">
            <div className="highlight-icon"><Compass size={20} /></div>
            <h2>{t("Built for Sri Lanka")}</h2>
            <p>{t("Search near universities, hospitals, workplaces, railway stations, and bus terminals across all 25 districts with real PostGIS & OpenStreetMap distances.")}</p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon"><Building2 size={20} /></div>
            <h2>{t("Fair Owner Pricing")}</h2>
            <p>{t("Accommodation seekers browse for free. From February, property listing is a paid service at LKR 250 per post (non-refundable). Promotional offers and free ad posts may be available from time to time.")}</p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon"><ShieldCheck size={20} /></div>
            <h2>{t("Trusted & Moderated")}</h2>
            <p>{t("Role-based access control, owner verification, and admin moderation keep listings accurate and accountable.")}</p>
          </article>
        </div>

        <section id="terms" className="panel-card space-y-2.5" aria-label={t("Terms & Conditions")}>
          <h2 className="m-0 flex items-center gap-2">
            <FileText size={19} className="text-[#0f766e]" />
            <span>{t("Terms & Conditions")}</span>
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed m-0">
            {t("Through Nawathena, customers contact property owners directly and make all rental, deposit, or booking payments directly to the property owners — not through this site. Nawathena is an advertising and property promotion platform only, and the site is not responsible for any disputes, agreements, payments, or other issues between customers and property owners.")}
          </p>
        </section>

        <div className="panel-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="m-0">{t("Ready to explore accommodation?")}</h2>
            <p className="panel-hint m-0">{t("Browse live listings or register as a property owner.")}</p>
          </div>
          <div className="flex gap-2">
            <Link to="/properties" className="btn btn-primary btn-sm">{t("Browse Listings")}</Link>
            <Link to="/contact" className="btn btn-secondary btn-sm">{t("Contact Us")}</Link>
          </div>
        </div>
      </div>
    </main>
  )
}