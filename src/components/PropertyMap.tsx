import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { DistanceComparison, Landmark } from '../types/location'
import { LANDMARK_CATEGORY_LABELS } from '../types/location'
import { ACCOMMODATION_TYPE_LABELS, formatLkr } from '../types/property'
import type { Property } from '../types/property'

interface PropertyMapProps {
  properties: Property[]
  landmark?: Landmark | null
  radiusKm?: number | null
  selectedPropertyId?: string | null
  distanceComparison?: DistanceComparison | null
  onSelectProperty?: (property: Property) => void
  height?: number
}

const SRI_LANKA_CENTER: [number, number] = [7.8731, 80.7718]

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function createPinIcon(variant: 'property' | 'selected' | 'landmark'): L.DivIcon {
  return L.divIcon({
    className: `map-pin map-pin--${variant}`,
    html: '<span></span>',
    iconSize: variant === 'landmark' ? [22, 22] : [18, 18],
    iconAnchor: variant === 'landmark' ? [11, 11] : [9, 9],
    popupAnchor: [0, -10],
  })
}

export function PropertyMap({
  properties,
  landmark = null,
  radiusKm = null,
  selectedPropertyId = null,
  distanceComparison = null,
  onSelectProperty,
  height = 420,
}: PropertyMapProps) {
  const { language, t } = useLanguage()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)
  const onSelectRef = useRef(onSelectProperty)

  useEffect(() => {
    onSelectRef.current = onSelectProperty
  }, [onSelectProperty])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: SRI_LANKA_CENTER,
      zoom: 8,
      scrollWheelZoom: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map)

    const layerGroup = L.layerGroup().addTo(map)
    mapRef.current = map
    layerGroupRef.current = layerGroup

    return () => {
      map.remove()
      mapRef.current = null
      layerGroupRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layerGroup = layerGroupRef.current
    if (!map || !layerGroup) return

    layerGroup.clearLayers()
    const boundsPoints: L.LatLngExpression[] = []

    if (landmark) {
      const landmarkLatLng: L.LatLngExpression = [
        landmark.latitude,
        landmark.longitude,
      ]
      boundsPoints.push(landmarkLatLng)

      if (radiusKm && radiusKm > 0) {
        const circle = L.circle(landmarkLatLng, {
          radius: radiusKm * 1000,
          color: '#0f766e',
          weight: 2,
          fillColor: '#0f766e',
          fillOpacity: 0.08,
        }).addTo(layerGroup)
        boundsPoints.push(
          circle.getBounds().getNorthEast(),
          circle.getBounds().getSouthWest(),
        )
      }

      L.marker(landmarkLatLng, { icon: createPinIcon('landmark') })
        .bindPopup(
          `<div class="map-popup">
            <strong>${escapeHtml(landmark.name)}</strong>
            <div>${escapeHtml(t(LANDMARK_CATEGORY_LABELS[landmark.category]))}</div>
            <div>${escapeHtml(landmark.town ? `${landmark.town}, ${landmark.district}` : landmark.district)}</div>
          </div>`,
        )
        .addTo(layerGroup)
    }

    if (distanceComparison) {
      if (distanceComparison.straight_line_coordinates.length >= 2) {
        const straightCoords =
          distanceComparison.straight_line_coordinates as L.LatLngExpression[]
        L.polyline(straightCoords, {
          color: '#b45309',
          weight: 3,
          dashArray: '7 7',
          opacity: 0.9,
        })
          .bindTooltip(
            `Straight-line (PostGIS): ${distanceComparison.straight_line_distance_km.toFixed(2)} km`,
          )
          .addTo(layerGroup)
        boundsPoints.push(...straightCoords)
      }

      if (
        distanceComparison.route_available &&
        distanceComparison.route_coordinates.length >= 2
      ) {
        const routeCoords =
          distanceComparison.route_coordinates as L.LatLngExpression[]
        L.polyline(routeCoords, {
          color: '#0f766e',
          weight: 4,
          opacity: 0.92,
        })
          .bindTooltip(
            `Actual route (${distanceComparison.profile}): ${distanceComparison.route_distance_km?.toFixed(2)} km`,
          )
          .addTo(layerGroup)
        boundsPoints.push(...routeCoords)
      }
    }

    for (const prop of properties) {
      const latLng: L.LatLngExpression = [prop.latitude, prop.longitude]
      boundsPoints.push(latLng)

      const isSelected = selectedPropertyId === prop.id
      const marker = L.marker(latLng, {
        icon: createPinIcon(isSelected ? 'selected' : 'property'),
      })

      const distLine =
        prop.straight_line_distance_km !== undefined &&
        prop.straight_line_distance_km !== null
          ? `<div>Straight-line: <strong>${prop.straight_line_distance_km.toFixed(2)} km</strong></div>`
          : ''

      marker.bindPopup(
        `<div class="map-popup">
          <strong>${escapeHtml(prop.title)}</strong>
          <div>${escapeHtml(t(ACCOMMODATION_TYPE_LABELS[prop.accommodation_type]))} · ${escapeHtml(formatLkr(prop.monthly_rent))}/mo</div>
          <div>${escapeHtml(prop.town)}, ${escapeHtml(prop.district)}</div>
          ${distLine}
          <a href="/properties/${escapeHtml(prop.id)}">${escapeHtml(t('Open listing'))}</a>
        </div>`,
      )

      marker.on('click', () => {
        onSelectRef.current?.(prop)
      })

      marker.addTo(layerGroup)
    }

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14)
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [36, 36],
        maxZoom: 15,
      })
    } else {
      map.setView(SRI_LANKA_CENTER, 7)
    }
  }, [properties, landmark, radiusKm, selectedPropertyId, distanceComparison, language, t])

  return (
    <div className="leaflet-map-frame">
      <div
        ref={containerRef}
        className="leaflet-map-canvas"
        style={{ height: `${height}px` }}
        aria-label={t("Interactive OpenStreetMap property map")}
      />
      <div className="map-legend">
        <span>
          <i className="legend-dot legend-dot--property" />{t("Property")}</span>
        {landmark && (
          <span>
            <i className="legend-dot legend-dot--landmark" /> Selected Landmark
            {radiusKm ? ` (${radiusKm} km PostGIS radius)` : ''}
          </span>
        )}
        {distanceComparison && (
          <>
            <span>
              <i className="legend-line legend-line--straight" />{t("Straight-line distance (PostGIS)")}</span>
            <span>
              <i className="legend-line legend-line--route" />{t("Actual road route (OpenStreetMap)")}</span>
          </>
        )}
      </div>
    </div>
  )
}
