import { Building2, Compass, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

export function AboutPage() {
  return (
    <main className="catalog-page">
      <div className="container max-w-4xl space-y-8">
        <section className="space-y-3">
          <span className="eyebrow">About Nawathena · නවාතැන</span>
          <h1 className="text-3xl md:text-4xl font-bold text-slate-900 m-0">
            Find a place that feels like home.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed m-0">
            Nawathena is a Sri Lankan location-based accommodation discovery platform
            built to bring scattered boarding, room, annex, apartment, house, hostel,
            and guest house listings into one transparent, easy-to-search marketplace.
          </p>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <article className="highlight-card">
            <div className="highlight-icon"><Compass size={20} /></div>
            <h2>Built for Sri Lanka</h2>
            <p>
              Search near universities, hospitals, workplaces, railway stations, and bus
              terminals across all 25 districts with real PostGIS &amp; OpenStreetMap distances.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon"><Building2 size={20} /></div>
            <h2>Fair Owner Pricing</h2>
            <p>
              Accommodation seekers browse for free. Property owners get their first 3
              months free, followed by LKR 200 per property per month.
            </p>
          </article>

          <article className="highlight-card">
            <div className="highlight-icon"><ShieldCheck size={20} /></div>
            <h2>Trusted &amp; Moderated</h2>
            <p>
              Role-based access control, owner verification, and admin moderation keep
              listings accurate and accountable.
            </p>
          </article>
        </div>

        <div className="panel-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="m-0">Ready to explore accommodation?</h2>
            <p className="panel-hint m-0">Browse live listings or register as a property owner.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/properties" className="btn btn-primary btn-sm">Browse Listings</Link>
            <Link to="/contact" className="btn btn-secondary btn-sm">Contact Us</Link>
          </div>
        </div>
      </div>
    </main>
  )
}
