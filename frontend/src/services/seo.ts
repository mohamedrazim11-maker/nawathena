export interface PageMetadata {
  title: string
  description: string
  canonicalPath?: string
  robots?: string
  image?: string
  structuredData?: Record<string, unknown>
}

function setMeta(attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${key}"]`,
  )
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, key)
    document.head.append(element)
  }
  element.content = content
}

function setCanonical(href: string) {
  let element = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  )
  if (!element) {
    element = document.createElement('link')
    element.rel = 'canonical'
    document.head.append(element)
  }
  element.href = href
}

function setStructuredData(data?: Record<string, unknown>) {
  const scriptId = 'nawathena-structured-data'
  let script = document.getElementById(scriptId) as HTMLScriptElement | null
  if (!data) {
    script?.remove()
    return
  }
  if (!script) {
    script = document.createElement('script')
    script.id = scriptId
    script.type = 'application/ld+json'
    document.head.append(script)
  }
  script.textContent = JSON.stringify(data)
}

export function updatePageMetadata(metadata: PageMetadata) {
  const canonicalPath = metadata.canonicalPath || window.location.pathname
  const canonicalUrl = new URL(canonicalPath, window.location.origin).toString()
  const imageUrl = new URL(
    metadata.image || '/images/navBackround.jpeg',
    window.location.origin,
  ).toString()

  document.title = metadata.title
  setMeta('name', 'description', metadata.description)
  setMeta('name', 'robots', metadata.robots || 'index, follow, max-image-preview:large')
  setMeta('property', 'og:title', metadata.title)
  setMeta('property', 'og:description', metadata.description)
  setMeta('property', 'og:type', 'website')
  setMeta('property', 'og:url', canonicalUrl)
  setMeta('property', 'og:image', imageUrl)
  setMeta('property', 'og:site_name', 'Nawathena')
  setMeta('property', 'og:locale', 'en_LK')
  setMeta('name', 'twitter:card', 'summary_large_image')
  setMeta('name', 'twitter:title', metadata.title)
  setMeta('name', 'twitter:description', metadata.description)
  setMeta('name', 'twitter:image', imageUrl)
  setCanonical(canonicalUrl)
  setStructuredData(metadata.structuredData)
}
