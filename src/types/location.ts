export type LandmarkCategory =
  | 'university'
  | 'school'
  | 'hospital'
  | 'workplace'
  | 'railway_station'
  | 'bus_terminal'
  | 'transport_hub'
  | 'other'

export type RadiusKm = 1 | 3 | 5 | 10

export const RADIUS_OPTIONS: RadiusKm[] = [1, 3, 5, 10]

export const LANDMARK_CATEGORY_OPTIONS: Array<{
  value: LandmarkCategory
  label: string
}> = [
  { value: 'university', label: 'Universities' },
  { value: 'hospital', label: 'Hospitals' },
  { value: 'workplace', label: 'Workplaces & IT Parks' },
  { value: 'railway_station', label: 'Railway Stations' },
  { value: 'bus_terminal', label: 'Bus Terminals' },
  { value: 'school', label: 'Schools' },
  { value: 'other', label: 'Other Landmarks' },
]

export const LANDMARK_CATEGORY_LABELS: Record<LandmarkCategory, string> = {
  university: 'University',
  school: 'School',
  hospital: 'Hospital',
  workplace: 'Workplace',
  railway_station: 'Railway Station',
  bus_terminal: 'Bus Terminal',
  transport_hub: 'Transport Hub',
  other: 'Landmark',
}

export interface Landmark {
  id: number
  name: string
  category: LandmarkCategory
  district: string
  town: string | null
  latitude: number
  longitude: number
  created_at: string
  updated_at: string
}

export interface LandmarkListResponse {
  items: Landmark[]
  total: number
}

export interface DistanceComparison {
  origin_latitude: number
  origin_longitude: number
  destination_latitude: number
  destination_longitude: number
  straight_line_distance_km: number
  straight_line_method: string
  straight_line_coordinates: [number, number][]
  route_available: boolean
  route_distance_km: number | null
  route_duration_minutes: number | null
  route_coordinates: [number, number][]
  route_provider: string
  profile: string
  message: string | null
}
