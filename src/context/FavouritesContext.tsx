import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { engagementService } from '../services/engagementService'
import { useAuth } from './authContextValue'
import { FavouritesContext } from './favouritesContextValue'

export function FavouritesProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const [favouriteIds, setFavouriteIds] = useState<number[]>([])

  const refreshFavourites = useCallback(async () => {
    if (!isAuthenticated) {
      setFavouriteIds([])
      return
    }
    try {
      const ids = await engagementService.listFavouriteIds()
      setFavouriteIds(ids)
    } catch {
      setFavouriteIds([])
    }
  }, [isAuthenticated])

  useEffect(() => {
    let active = true
    if (!isAuthenticated) {
      return () => {
        active = false
      }
    }
    engagementService
      .listFavouriteIds()
      .then((ids) => {
        if (active) setFavouriteIds(ids)
      })
      .catch(() => {
        if (active) setFavouriteIds([])
      })
    return () => {
      active = false
    }
  }, [isAuthenticated])

  const effectiveIds = useMemo(
    () => (isAuthenticated ? favouriteIds : []),
    [isAuthenticated, favouriteIds],
  )

  const isFavourite = useCallback(
    (propertyId: number) => effectiveIds.includes(propertyId),
    [effectiveIds],
  )

  const toggleFavourite = useCallback(
    async (propertyId: number): Promise<boolean> => {
      const currentlySaved = effectiveIds.includes(propertyId)
      if (currentlySaved) {
        await engagementService.removeFavourite(propertyId)
        setFavouriteIds((prev) => prev.filter((id) => id !== propertyId))
        return false
      }
      await engagementService.addFavourite(propertyId)
      setFavouriteIds((prev) =>
        prev.includes(propertyId) ? prev : [propertyId, ...prev],
      )
      return true
    },
    [effectiveIds],
  )

  const value = useMemo(
    () => ({
      favouriteIds: effectiveIds,
      isFavourite,
      toggleFavourite,
      refreshFavourites,
    }),
    [effectiveIds, isFavourite, toggleFavourite, refreshFavourites],
  )

  return (
    <FavouritesContext.Provider value={value}>
      {children}
    </FavouritesContext.Provider>
  )
}
