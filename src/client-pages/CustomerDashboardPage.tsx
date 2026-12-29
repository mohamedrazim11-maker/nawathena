import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { Compass, Heart, MessageSquare, UserCircle2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { useFavourites } from '../context/favouritesContextValue'
import { engagementService } from '../services/engagementService'
import type { Inquiry } from '../types/engagement'

export function CustomerDashboardPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { favouriteIds } = useFavourites()
  const [inquiries, setInquiries] = useState<Inquiry[]>([])

  useEffect(() => {
    let active = true
    engagementService
      .listMyInquiries()
      .then((data) => {
        if (active) setInquiries(data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  if (!user) return null

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="dashboard-banner">
          <div>
            <span className="eyebrow">{t("Customer Workspace")}</span>
            <h1>Welcome back, {user.full_name}</h1>
            <p>{t("Browse accommodation for free, manage saved favourites, and track your inquiries.")}</p>
          </div>
          <Link to="/properties" className="btn btn-primary btn-sm">
            <Compass size={16} />{t("Browse Accommodation")}</Link>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link to="/customer/favourites" className="stat-box no-underline hover:border-[#0f766e]">
            <span className="inline-flex items-center gap-1.5"><Heart size={15} className="text-rose-600" />{' ' }{t("Saved Favourites")}</span>
            <strong>{favouriteIds.length}</strong>
          </Link>
          <Link to="/customer/inquiries" className="stat-box no-underline hover:border-[#0f766e]">
            <span className="inline-flex items-center gap-1.5"><MessageSquare size={15} className="text-[#0f766e]" />{' ' }{t("Sent Inquiries")}</span>
            <strong>{inquiries.length}</strong>
          </Link>
          <Link to="/profile" className="stat-box no-underline hover:border-[#0f766e]">
            <span className="inline-flex items-center gap-1.5"><UserCircle2 size={15} className="text-[#0f766e]" />{' ' }{t("Account Status")}</span>
            <strong>{user.is_active ? t('Active') : t('Inactive')}</strong>
          </Link>
        </section>

        <div className="dashboard-grid">
          <section className="panel-card space-y-3">
            <h2>{t("Quick Actions")}</h2>
            <div className="flex flex-wrap gap-2">
              <Link to="/properties" className="btn btn-primary btn-sm">{t("Search Properties")}</Link>
              <Link to="/customer/favourites" className="btn btn-secondary btn-sm">{t("View Favourites")}</Link>
              <Link to="/customer/inquiries" className="btn btn-secondary btn-sm">{t("My Inquiry History")}</Link>
              <Link to="/profile" className="btn btn-ghost btn-sm">{t("Edit Profile")}</Link>
            </div>
          </section>

          <section className="panel-card space-y-3">
            <h2>{t("Recent Inquiries")}</h2>
            {inquiries.length === 0 ? (
              <p className="panel-hint m-0">{t("You have not sent any property inquiries yet.")}</p>
            ) : (
              <ul className="space-y-2 list-none p-0 m-0">
                {inquiries.slice(0, 3).map((inq) => (
                  <li key={inq.id} className="border-b border-[#f1efe7] pb-2 text-sm flex items-center justify-between gap-2">
                    <Link to={`/properties/${inq.property_id}`} className="font-semibold">
                      {inq.property?.title || `Property #${inq.property_id}`}
                    </Link>
                    <span className="role-pill role-pill--customer">{t(inq.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}
