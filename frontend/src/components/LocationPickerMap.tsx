import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useRef } from 'react'
import L from 'leaflet'

interface LocationPickerMapProps {
  latitude: number
  longitude: number
  onChange: (lat: number, lng: number) => void
  height?: number
}

function createPickerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'map-pin map-pin--selected',
    html: '<span></span>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  })
}

export function LocationPickerMap({
  latitude,
  longitude,
  onChange,
  height = 260,
}: LocationPickerMapProps) {
  const { t } = useLanguage()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)
  const onChangeRef = useRef(onChange)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const initialCenter: [number, number] = [latitude, longitude]
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 13,
      scrollWheelZoom: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map)

    const marker = L.marker(initialCenter, {
      draggable: true,
      icon: createPickerIcon(),
    }).addTo(map)

    marker.on('dragend', () => {
      const pos = marker.getLatLng()
      onChangeRef.current(
        Number(pos.lat.toFixed(6)),
        Number(pos.lng.toFixed(6)),
      )
    })

    map.on('click', (event: L.LeafletMouseEvent) => {
      const { lat, lng } = event.latlng
      marker.setLatLng([lat, lng])
      onChangeRef.current(Number(lat.toFixed(6)), Number(lng.toFixed(6)))
    })

    mapRef.current = map
    markerRef.current = marker

    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
    const current = markerRef.current.getLatLng()
    if (
      Math.abs(current.lat - latitude) > 0.00001 ||
      Math.abs(current.lng - longitude) > 0.00001
    ) {
      markerRef.current.setLatLng([latitude, longitude])
      mapRef.current.panTo([latitude, longitude])
    }
  }, [latitude, longitude])

  return (
    <div className="leaflet-map-frame">
      <div
        ref={containerRef}
        className="leaflet-map-canvas"
        style={{ height: `${height}px` }}
        aria-label={t("Pick property coordinates on OpenStreetMap")}
      />
      <div className="map-legend">
        <span>{t("Click anywhere on the map or drag the pin to set exact property coordinates.")}</span>
      </div>
    </div>
  )
}
