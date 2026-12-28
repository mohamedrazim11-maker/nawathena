import type { Landmark } from './location'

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
  has_mobile_number: boolean
  has_secondary_number: boolean
  has_whatsapp_number: boolean
}

export interface PropertyImage {
  id: number
  image_url: string
  public_id: string | null
  is_primary: boolean
  display_order: number
}

export interface PropertyImagesResponse {
  property_id: number
  images: PropertyImage[]
}

export const MAX_IMAGE_SIZE_MB = 5
export const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024
export const MAX_IMAGES_PER_PROPERTY = 10
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const

export interface ImageValidationResult {
  validFiles: File[]
  errors: string[]
}

export function validateImageFiles(
  files: File[],
  existingCount = 0,
): ImageValidationResult {
  const validFiles: File[] = []
  const errors: string[] = []

  const remainingSlots = Math.max(0, MAX_IMAGES_PER_PROPERTY - existingCount)
  if (files.length > remainingSlots) {
    errors.push(
      `You can add at most ${remainingSlots} more photo${remainingSlots === 1 ? '' : 's'} (limit ${MAX_IMAGES_PER_PROPERTY} per listing).`,
    )
  }

  for (const file of files) {
    if (validFiles.length >= remainingSlots) {
      break
    }

    const lowerName = file.name.toLowerCase()
    const hasValidExtension = ALLOWED_IMAGE_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext),
    )
    const hasValidMime =
      !file.type ||
      ALLOWED_IMAGE_MIME_TYPES.includes(
        file.type.toLowerCase() as (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
      )

    if (!hasValidExtension || !hasValidMime) {
      errors.push(
        `"${file.name}" is not a supported image (allowed: JPG, JPEG, PNG, WEBP).`,
      )
      continue
    }

    if (file.size === 0) {
      errors.push(`"${file.name}" is empty.`)
      continue
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      errors.push(
        `"${file.name}" exceeds the ${MAX_IMAGE_SIZE_MB} MB file size limit.`,
      )
      continue
    }

    validFiles.push(file)
  }

  return { validFiles, errors }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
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
  straight_line_distance_km?: number | null
}

export interface PropertyListResponse {
  items: Property[]
  total: number
  limit: number
  offset: number
  search_center?: Landmark | null
  radius_km?: number | null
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

export type SearchSortOption = 'newest' | 'rent_asc' | 'rent_desc' | 'distance'

export interface PropertyFilterParams {
  accommodation_type?: AccommodationType | AccommodationType[] | ''
  district?: string
  town?: string
  available_only?: boolean
  is_available?: boolean | null
  min_rent?: number
  max_rent?: number
  facilities?: string[]
  q?: string
  landmark_id?: number | null
  near_lat?: number | null
  near_lng?: number | null
  radius_km?: number | null
  sort_by?: SearchSortOption
  limit?: number
  offset?: number
}

export interface SearchFilterMetadata {
  towns: string[]
  districts: string[]
  facilities: string[]
  min_rent: string | number | null
  max_rent: string | number | null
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
