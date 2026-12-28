import { Building2, Heart, Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'

const CURRENT_YEAR = new Date().getFullYear()

export function Footer() {
  const { isAuthenticated, user } = useAuth()

  return (
    <footer className="mt-auto border-t border-[#e2e0d6] bg-white text-slate-700">
      <div className="container py-12 grid grid-cols-1 gap-8 md:grid-cols-4">
        <div className="space-y-3">
          <Link to="/" className="inline-flex items-center gap-2.5 text-slate-900 no-underline hover:no-underline">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#0f766e] text-white">
              <Building2 size={18} />
            </span>
            <span className="flex flex-col leading-tight">
              <strong className="text-base font-bold">Nawathena</strong>
              <span className="text-xs text-slate-500">නවාතැන</span>
            </span>
          </Link>
          <p className="text-sm text-slate-600 leading-relaxed">
            Find a place that feels like home. Sri Lanka&apos;s location-based
            accommodation discovery platform connecting seekers with verified owners.
          </p>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
            Explore
          </h3>
          <ul className="space-y-2 text-sm list-none p-0 m-0">
            <li><Link to="/properties" className="text-slate-600 hover:text-[#0f766e]">Browse Accommodation</Link></li>
            <li><Link to="/properties?accommodation_type=student_boarding" className="text-slate-600 hover:text-[#0f766e]">Student Boarding</Link></li>
            <li><Link to="/properties?accommodation_type=annex" className="text-slate-600 hover:text-[#0f766e]">Annexes &amp; Rooms</Link></li>
            <li><Link to="/properties?accommodation_type=apartment" className="text-slate-600 hover:text-[#0f766e]">Apartments &amp; Houses</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
            Platform
          </h3>
          <ul className="space-y-2 text-sm list-none p-0 m-0">
            <li><Link to="/about" className="text-slate-600 hover:text-[#0f766e]">About Nawathena</Link></li>
            <li><Link to="/contact" className="text-slate-600 hover:text-[#0f766e]">Contact Us</Link></li>
            {!isAuthenticated ? (
              <>
                <li><Link to="/register?role=owner" className="text-slate-600 hover:text-[#0f766e]">List Your Property</Link></li>
                <li><Link to="/login" className="text-slate-600 hover:text-[#0f766e]">Sign In</Link></li>
              </>
            ) : (
              <>
                <li><Link to="/dashboard" className="text-slate-600 hover:text-[#0f766e]">My Dashboard</Link></li>
                {user?.role === 'owner' && (
                  <li><Link to="/owner/subscriptions" className="text-slate-600 hover:text-[#0f766e]">Owner Subscriptions</Link></li>
                )}
              </>
            )}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
            Sri Lanka Support
          </h3>
          <ul className="space-y-2.5 text-sm text-slate-600 list-none p-0 m-0">
            <li className="flex items-center gap-2"><MapPin size={15} className="text-[#0f766e]" /> Covering all 25 districts</li>
            <li className="flex items-center gap-2"><Mail size={15} className="text-[#0f766e]" /> support@nawathena.lk</li>
            <li className="flex items-center gap-2"><Phone size={15} className="text-[#0f766e]" /> +94 11 234 5678</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#e2e0d6] bg-[#f6f5f0]">
        <div className="container py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>&copy; {CURRENT_YEAR} Nawathena (නවාතැන). All rights reserved.</span>
          <span className="inline-flex items-center gap-1">
            Built with <Heart size={12} className="text-[#0f766e]" /> for accommodation seekers &amp; owners across Sri Lanka
          </span>
        </div>
      </div>
    </footer>
  )
}
