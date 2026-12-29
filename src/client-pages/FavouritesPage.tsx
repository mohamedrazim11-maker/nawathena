import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import { AlertCircle, Compass, Heart, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PropertyCard } from '../components/PropertyCard'
import { useFavourites } from '../context/favouritesContextValue'
import { extractApiErrorMessage } from '../services/api'
import { engagementService } from '../services/engagementService'
import type { Favourite } from '../types/engagement'

export function FavouritesPage() {
  const { t } = useLanguage()
  const { toggleFavourite } = useFavourites()
  const [favourites, setFavourites] = useState<Favourite[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    engagementService
      .listFavourites()
      .then((data) => {
        if (active) {
          setError(null)
          setFavourites(data)
        }
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load saved properties.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [t])

  const handleRemove = async (propertyId: string) => {
    try {
      await toggleFavourite(propertyId)
      setFavourites((prev) => prev.filter((item) => item.property_id !== propertyId))
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to remove favourite.')))
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Saved Listings")}</span>
            <h1>{t("Favourite Properties")}</h1>
            <p>{t("Quickly revisit accommodation listings you bookmarked while searching.")}</p>
          </div>
          <Link to="/properties" className="btn btn-primary btn-sm">
            <Compass size={16} />{t("Browse More")}</Link>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {isLoading ? (
          <div className="page-loading" role="status">
            <div className="spinner" aria-hidden="true" />
            <p>{t("Loading your favourite properties...")}</p>
          </div>
        ) : favourites.length === 0 ? (
          <section className="empty-state">
            <Heart size={32} aria-hidden="true" />
            <h2>{t("No saved properties yet")}</h2>
            <p>{t("Tap the heart icon on any listing to save it here for easy comparison.")}</p>
            <Link to="/properties" className="btn btn-primary btn-sm">{t("Explore Properties")}</Link>
          </section>
        ) : (
          <div className="property-grid">
            {favourites.map((fav) => (
              <div key={fav.id} className="space-y-2">
                <PropertyCard property={fav.property} />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm w-full"
                  onClick={() => handleRemove(fav.property_id)}
                >
                  <Trash2 size={14} />{t("Remove from Favourites")}</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
