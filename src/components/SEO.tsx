import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { updatePageMetadata } from '../services/seo'
import type { PageMetadata } from '../services/seo'

function getRouteMetadata(pathname: string): PageMetadata {
  const path = pathname.replace(/\/+$/, '') || '/'
  const publicPages: Record<string, PageMetadata> = {
    '/': {
      title: 'Nawathena | Find Accommodation Across Sri Lanka',
      description:
        'Discover boarding rooms, annexes, apartments, houses, hostels, and guest houses across Sri Lanka. Search by location, budget, and facilities.',
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Nawathena',
        description:
          'Find boarding rooms, annexes, apartments, and homes across Sri Lanka.',
        inLanguage: ['en-LK', 'si-LK'],
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${window.location.origin}/properties?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    },
    '/properties': {
      title: 'Browse Boarding, Rooms & Homes in Sri Lanka | Nawathena',
      description:
        'Browse accommodation listings across Sri Lanka. Filter by district, town, rent, availability, facilities, and nearby landmarks.',
    },
    '/about': {
      title: 'About Nawathena | Sri Lankan Accommodation Discovery',
      description:
        'Learn how Nawathena helps people discover accommodation across Sri Lanka and helps property owners reach prospective tenants.',
    },
    '/contact': {
      title: 'Contact Nawathena | Accommodation Support',
      description:
        'Contact the Nawathena team for help with finding accommodation, listing a property, or managing your account.',
    },
  }
  const publicPage = publicPages[path]
  if (publicPage) return { ...publicPage, canonicalPath: path }

  if (
    /^\/properties\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      path,
    ) ||
    /^\/properties\/\d+$/.test(path)
  ) {
    return {
      title: 'Accommodation Listing | Nawathena',
      description:
        'View accommodation details, location, facilities, rent, and owner contact options on Nawathena.',
      canonicalPath: path,
    }
  }

  if (path === '/login') {
    return {
      title: 'Sign In | Nawathena',
      description: 'Sign in to your Nawathena account.',
      canonicalPath: path,
      robots: 'noindex, nofollow',
    }
  }
  if (path === '/register') {
    return {
      title: 'Create an Account | Nawathena',
      description: 'Create a Nawathena account to find or list accommodation.',
      canonicalPath: path,
      robots: 'noindex, nofollow',
    }
  }
  return {
    title: 'Nawathena | Accommodation Across Sri Lanka',
    description:
      'Discover and list boarding, rooms, annexes, and homes across Sri Lanka.',
    canonicalPath: path,
    robots: 'noindex, nofollow',
  }
}

export function RouteSEO() {
  const { pathname } = useLocation()

  useEffect(() => {
    updatePageMetadata(getRouteMetadata(pathname))
  }, [pathname])

  return null
}
