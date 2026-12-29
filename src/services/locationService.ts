import { apiClient } from './api'
import type {
  DistanceComparison,
  LandmarkCategory,
  LandmarkListResponse,
} from '../types/location'

export const locationService = {
  async listLandmarks(params?: {
    category?: LandmarkCategory | ''
    district?: string
    q?: string
  }): Promise<LandmarkListResponse> {
    const searchParams = new URLSearchParams()
    if (params?.category) searchParams.set('category', params.category)
    if (params?.district?.trim()) searchParams.set('district', params.district.trim())
    if (params?.q?.trim()) searchParams.set('q', params.q.trim())

    const response = await apiClient.get<LandmarkListResponse>(
      '/api/v1/locations/landmarks',
      { params: searchParams },
    )
    return response.data
  },

  async compareDistances(params: {
    origin_lat: number
    origin_lon: number
    dest_lat: number
    dest_lon: number
    profile?: 'driving' | 'walking' | 'cycling'
  }): Promise<DistanceComparison> {
    const response = await apiClient.get<DistanceComparison>(
      '/api/v1/locations/route',
      { params },
    )
    return response.data
  },
}
