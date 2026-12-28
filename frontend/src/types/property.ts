export type AccommodationType =
  | 'student_boarding'
  | 'working_boarding'
  | 'private_room'
  | 'shared_room'
  | 'annex'
  | 'apartment'
  | 'house'
  | 'hostel'
  | 'guest_house'
  | 'short_term'

export type PropertyStatus = 'pending' | 'approved' | 'rejected' | 'archived'

export interface PropertyOwnerSummary {
  id: number
  full_name: string
  email: string
  phone: string | null
}

export interface PropertyImage {
  id: number
  image_url: string
  public_id: string | null
  is_primary: boolean
  display_order: number
}

export interface Property {
  id: number
  owner_id: number
  title: string
  description: string | null
  accommodation_type: AccommodationType
  monthly_rent: string | number
  security_deposit: string | number | null
  district: string
  town: string
  address: string
  latitude: number
  longitude: number
  facilities: string[]
  max_occupants: number | null
  is_available: boolean
  status: PropertyStatus
  created_at: string
  updated_at: string
  owner: PropertyOwnerSummary | null
  images: PropertyImage[]
}

export interface PropertyListResponse {
  items: Property[]
  total: number
  limit: number
  offset: number
}

export interface PropertyCreatePayload {
  title: string
  description?: string | null
  accommodation_type: AccommodationType
  monthly_rent: number
  security_deposit?: number | null
  district: string
  town: string
  address: string
  latitude: number
  longitude: number
  facilities: string[]
  max_occupants?: number | null
  is_available: boolean
}

export type PropertyUpdatePayload = Partial<PropertyCreatePayload>

export interface PropertyFilterParams {
  accommodation_type?: AccommodationType | ''
  district?: string
  town?: string
  available_only?: boolean
  min_rent?: number
  max_rent?: number
  q?: string
  limit?: number
  offset?: number
}

export const ACCOMMODATION_TYPE_OPTIONS: Array<{
  value: AccommodationType
  label: string
}> = [
  { value: 'student_boarding', label: 'Student Boarding' },
  { value: 'working_boarding', label: 'Working-Person Boarding' },
  { value: 'private_room', label: 'Private Room' },
  { value: 'shared_room', label: 'Shared Room' },
  { value: 'annex', label: 'Annex' },
  { value: 'apartment', label: 'Apartment' },
  { value: 'house', label: 'House' },
  { value: 'hostel', label: 'Hostel' },
  { value: 'guest_house', label: 'Guest House' },
  { value: 'short_term', label: 'Short-Term Stay' },
]

export const ACCOMMODATION_TYPE_LABELS: Record<AccommodationType, string> = {
  student_boarding: 'Student Boarding',
  working_boarding: 'Working-Person Boarding',
  private_room: 'Private Room',
  shared_room: 'Shared Room',
  annex: 'Annex',
  apartment: 'Apartment',
  house: 'House',
  hostel: 'Hostel',
  guest_house: 'Guest House',
  short_term: 'Short-Term Stay',
}

export const COMMON_FACILITIES = [
  'Wi-Fi',
  'Attached Bathroom',
  'Air Conditioning',
  'Furnished',
  'Parking',
  'Kitchen Access',
  'Study Desk',
  'Laundry',
  'Hot Water',
  'Security / CCTV',
  'Separate Entrance',
  'Meals Included',
] as const

export const SRI_LANKA_DISTRICT_COORDS: Record<
  string,
  { latitude: number; longitude: number }
> = {
  Colombo: { latitude: 6.9271, longitude: 79.8612 },
  Gampaha: { latitude: 7.084, longitude: 80.0098 },
  Kalutara: { latitude: 6.5854, longitude: 79.9607 },
  Kandy: { latitude: 7.2906, longitude: 80.6337 },
  Matale: { latitude: 7.4675, longitude: 80.6234 },
  'Nuwara Eliya': { latitude: 6.9497, longitude: 80.7891 },
  Galle: { latitude: 6.0535, longitude: 80.221 },
  Matara: { latitude: 5.9549, longitude: 80.555 },
  Hambantota: { latitude: 6.1429, longitude: 81.1212 },
  Jaffna: { latitude: 9.6615, longitude: 80.0255 },
  Kurunegala: { latitude: 7.4863, longitude: 80.3623 },
  Anuradhapura: { latitude: 8.3114, longitude: 80.4037 },
  Badulla: { latitude: 6.9934, longitude: 81.055 },
  Ratnapura: { latitude: 6.6828, longitude: 80.3992 },
  Kegalle: { latitude: 7.2513, longitude: 80.3464 },
  Batticaloa: { latitude: 7.731, longitude: 81.6747 },
  Trincomalee: { latitude: 8.5874, longitude: 81.2152 },
}

export function formatLkr(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return 'N/A'
  const numeric = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(numeric)) return `LKR ${value}`
  return `LKR ${numeric.toLocaleString('en-LK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`
}
