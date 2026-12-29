import { createContext, useContext } from 'react'

export interface FavouritesContextValue {
  favouriteIds: string[]
  isFavourite: (propertyId: string) => boolean
  toggleFavourite: (propertyId: string) => Promise<boolean>
  refreshFavourites: () => Promise<void>
}

export const FavouritesContext = createContext<FavouritesContextValue | undefined>(
  undefined,
)

export function useFavourites(): FavouritesContextValue {
  const ctx = useContext(FavouritesContext)
  if (!ctx) {
    throw new Error('useFavourites must be used within a FavouritesProvider')
  }
  return ctx
}
