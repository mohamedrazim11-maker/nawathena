import { apiClient } from './api'
import type {
  Property,
  PropertyCreatePayload,
  PropertyFilterParams,
  PropertyImagesResponse,
  PropertyListResponse,
  PropertyUpdatePayload,
  SearchFilterMetadata,
} from '../types/property'

function buildSearchParams(params?: PropertyFilterParams): URLSearchParams {
  const searchParams = new URLSearchParams()
  if (!params) return searchParams

  if (Array.isArray(params.accommodation_type)) {
    for (const accType of params.accommodation_type) {
      if (accType) searchParams.append('accommodation_type', accType)
    }
  } else if (params.accommodation_type) {
    searchParams.append('accommodation_type', params.accommodation_type)
  }

  if (params.district?.trim()) searchParams.set('district', params.district.trim())
  if (params.town?.trim()) searchParams.set('town', params.town.trim())
  if (params.is_available !== undefined && params.is_available !== null) {
    searchParams.set('is_available', String(params.is_available))
  } else if (params.available_only) {
    searchParams.set('available_only', 'true')
  }
  if (params.min_rent !== undefined && !Number.isNaN(params.min_rent)) {
    searchParams.set('min_rent', String(params.min_rent))
  }
  if (params.max_rent !== undefined && !Number.isNaN(params.max_rent)) {
    searchParams.set('max_rent', String(params.max_rent))
  }
  if (params.facilities && params.facilities.length > 0) {
    for (const facility of params.facilities) {
      if (facility.trim()) searchParams.append('facilities', facility.trim())
    }
  }
  if (params.q?.trim()) searchParams.set('q', params.q.trim())
  if (
    params.landmark_id !== undefined &&
    params.landmark_id !== null &&
    String(params.landmark_id).trim() !== ''
  ) {
    searchParams.set('landmark_id', String(params.landmark_id).trim())
  }
  if (params.near_lat !== undefined && params.near_lat !== null) {
    searchParams.set('near_lat', String(params.near_lat))
  }
  if (params.near_lng !== undefined && params.near_lng !== null) {
    searchParams.set('near_lng', String(params.near_lng))
  }
  if (params.radius_km !== undefined && params.radius_km !== null) {
    searchParams.set('radius_km', String(params.radius_km))
  }
  if (params.sort_by) searchParams.set('sort_by', params.sort_by)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))
  return searchParams
}

export const propertyService = {
  async listProperties(params?: PropertyFilterParams): Promise<PropertyListResponse> {
    const response = await apiClient.get<PropertyListResponse>('/api/v1/properties', {
      params: buildSearchParams(params),
    })
    return response.data
  },

  async searchProperties(params?: PropertyFilterParams): Promise<PropertyListResponse> {
    const response = await apiClient.get<PropertyListResponse>(
      '/api/v1/search/properties',
      {
        params: buildSearchParams(params),
      },
    )
    return response.data
  },

  async getSearchFilters(): Promise<SearchFilterMetadata> {
    const response = await apiClient.get<SearchFilterMetadata>('/api/v1/search/filters')
    return response.data
  },

  async listMyProperties(params?: PropertyFilterParams): Promise<PropertyListResponse> {
    const response = await apiClient.get<PropertyListResponse>(
      '/api/v1/properties/mine',
      {
        params: buildSearchParams(params),
      },
    )
    return response.data
  },

  async getProperty(propertyId: string | number): Promise<Property> {
    const response = await apiClient.get<Property>(`/api/v1/properties/${propertyId}`)
    return response.data
  },

  async createProperty(payload: PropertyCreatePayload): Promise<Property> {
    const response = await apiClient.post<Property>('/api/v1/properties', payload)
    return response.data
  },

  async updateProperty(
    propertyId: string | number,
    payload: PropertyUpdatePayload,
  ): Promise<Property> {
    const response = await apiClient.patch<Property>(
      `/api/v1/properties/${propertyId}`,
      payload,
    )
    return response.data
  },

  async updateAvailability(
    propertyId: string | number,
    isAvailable: boolean,
  ): Promise<Property> {
    const response = await apiClient.patch<Property>(
      `/api/v1/properties/${propertyId}/availability`,
      { is_available: isAvailable },
    )
    return response.data
  },

  async deleteProperty(propertyId: string | number): Promise<void> {
    await apiClient.delete(`/api/v1/properties/${propertyId}`)
  },

  async uploadPropertyImages(
    propertyId: string | number,
    files: File[],
  ): Promise<PropertyImagesResponse> {
    const formData = new FormData()
    for (const file of files) {
      formData.append('files', file)
    }
    const response = await apiClient.post<PropertyImagesResponse>(
      `/api/v1/properties/${propertyId}/images`,
      formData,
      {
        headers: {
          'Content-Type': undefined,
        },
        timeout: 60000,
      },
    )
    return response.data
  },

  async setPrimaryPropertyImage(
    propertyId: string | number,
    imageId: string | number,
  ): Promise<PropertyImagesResponse> {
    const response = await apiClient.patch<PropertyImagesResponse>(
      `/api/v1/properties/${propertyId}/images/${imageId}/primary`,
    )
    return response.data
  },

  async reorderPropertyImages(
    propertyId: string | number,
    imageIds: string[],
  ): Promise<PropertyImagesResponse> {
    const response = await apiClient.put<PropertyImagesResponse>(
      `/api/v1/properties/${propertyId}/images/reorder`,
      { image_ids: imageIds },
    )
    return response.data
  },

  async deletePropertyImage(
    propertyId: string | number,
    imageId: string | number,
  ): Promise<PropertyImagesResponse> {
    const response = await apiClient.delete<PropertyImagesResponse>(
      `/api/v1/properties/${propertyId}/images/${imageId}`,
    )
    return response.data
  },
}

/**
 * Copy the public listing URL for a property to the user's clipboard.
 */
export async function copyListingUrl(propertyId: string | number): Promise<boolean> {
  if (typeof window === 'undefined') return false
  const url = `${window.location.origin}/properties/${propertyId}`
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
      return true
    }
  } catch {
    // Fall through to execCommand fallback below.
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = url
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    return copied
  } catch {
    return false
  }
}
