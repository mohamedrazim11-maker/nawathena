import { apiClient } from './api'
import type {
  Property,
  PropertyCreatePayload,
  PropertyFilterParams,
  PropertyListResponse,
  PropertyUpdatePayload,
} from '../types/property'

function cleanFilterParams(params?: PropertyFilterParams): Record<string, unknown> {
  if (!params) return {}
  const cleaned: Record<string, unknown> = {}
  if (params.accommodation_type) cleaned.accommodation_type = params.accommodation_type
  if (params.district?.trim()) cleaned.district = params.district.trim()
  if (params.town?.trim()) cleaned.town = params.town.trim()
  if (params.available_only) cleaned.available_only = true
  if (params.min_rent !== undefined) cleaned.min_rent = params.min_rent
  if (params.max_rent !== undefined) cleaned.max_rent = params.max_rent
  if (params.q?.trim()) cleaned.q = params.q.trim()
  if (params.limit !== undefined) cleaned.limit = params.limit
  if (params.offset !== undefined) cleaned.offset = params.offset
  return cleaned
}

export const propertyService = {
  async listProperties(params?: PropertyFilterParams): Promise<PropertyListResponse> {
    const response = await apiClient.get<PropertyListResponse>('/api/v1/properties', {
      params: cleanFilterParams(params),
    })
    return response.data
  },

  async listMyProperties(params?: PropertyFilterParams): Promise<PropertyListResponse> {
    const response = await apiClient.get<PropertyListResponse>(
      '/api/v1/properties/mine',
      {
        params: cleanFilterParams(params),
      },
    )
    return response.data
  },

  async getProperty(propertyId: number | string): Promise<Property> {
    const response = await apiClient.get<Property>(`/api/v1/properties/${propertyId}`)
    return response.data
  },

  async createProperty(payload: PropertyCreatePayload): Promise<Property> {
    const response = await apiClient.post<Property>('/api/v1/properties', payload)
    return response.data
  },

  async updateProperty(
    propertyId: number | string,
    payload: PropertyUpdatePayload,
  ): Promise<Property> {
    const response = await apiClient.patch<Property>(
      `/api/v1/properties/${propertyId}`,
      payload,
    )
    return response.data
  },

  async updateAvailability(
    propertyId: number | string,
    isAvailable: boolean,
  ): Promise<Property> {
    const response = await apiClient.patch<Property>(
      `/api/v1/properties/${propertyId}/availability`,
      { is_available: isAvailable },
    )
    return response.data
  },

  async deleteProperty(propertyId: number | string): Promise<void> {
    await apiClient.delete(`/api/v1/properties/${propertyId}`)
  },
}
