import { apiClient } from './api'
import type { User } from '../types/auth'
import type {
  AdminDashboardStats,
  AdminUserUpdatePayload,
  ContactMethod,
  Favourite,
  Inquiry,
  InquiryCreatePayload,
  InquiryStatus,
  OwnerDashboardSummary,
  OwnerNotification,
  PropertyModerationPayload,
  PropertyReport,
  ReportStatus,
  SendOwnerNotificationPayload,
  Subscription,
  SubscriptionCheckoutIntent,
  SubscriptionStatus,
  SubscriptionSummary,
} from '../types/engagement'
import type { Property, PropertyStatus } from '../types/property'

export const engagementService = {
  // Favourites
  async listFavourites(): Promise<Favourite[]> {
    const res = await apiClient.get<Favourite[]>('/api/v1/favourites')
    return res.data
  },

  async listFavouriteIds(): Promise<string[]> {
    const res = await apiClient.get<{ property_ids: string[] }>(
      '/api/v1/favourites/ids',
    )
    return res.data.property_ids
  },

  async addFavourite(propertyId: string): Promise<Favourite> {
    const res = await apiClient.post<Favourite>(`/api/v1/favourites/${propertyId}`)
    return res.data
  },

  async removeFavourite(propertyId: string): Promise<void> {
    await apiClient.delete(`/api/v1/favourites/${propertyId}`)
  },

  // Inquiries
  async sendInquiry(payload: InquiryCreatePayload): Promise<Inquiry> {
    const res = await apiClient.post<Inquiry>('/api/v1/inquiries', payload)
    return res.data
  },

  async contactPropertyOwner(
    propertyId: string,
    method: ContactMethod,
  ): Promise<{ url: string }> {
    const res = await apiClient.post<{ url: string }>(
      `/api/v1/properties/${propertyId}/contact`,
      { method },
    )
    return res.data
  },

  async listMyInquiries(): Promise<Inquiry[]> {
    const res = await apiClient.get<Inquiry[]>('/api/v1/inquiries/mine')
    return res.data
  },

  async listReceivedInquiries(): Promise<Inquiry[]> {
    const res = await apiClient.get<Inquiry[]>('/api/v1/inquiries/received')
    return res.data
  },

  async updateInquiryStatus(
    inquiryId: string,
    status: InquiryStatus,
  ): Promise<Inquiry> {
    const res = await apiClient.patch<Inquiry>(
      `/api/v1/inquiries/${inquiryId}/status`,
      { status },
    )
    return res.data
  },

  // Profile
  async updateProfile(payload: {
    full_name?: string
    phone?: string | null
    secondary_phone?: string | null
    whatsapp_phone?: string | null
  }): Promise<User> {
    const res = await apiClient.patch<User>('/api/v1/users/me', payload)
    return res.data
  },

  // Reports
  async reportProperty(
    propertyId: string,
    payload: { reason: string; details?: string },
  ): Promise<PropertyReport> {
    const res = await apiClient.post<PropertyReport>(
      `/api/v1/properties/${propertyId}/report`,
      payload,
    )
    return res.data
  },

  // Owner Dashboard & Subscriptions
  async getOwnerSummary(): Promise<OwnerDashboardSummary> {
    const res = await apiClient.get<OwnerDashboardSummary>(
      '/api/v1/properties/owner/summary',
    )
    return res.data
  },

  async getMySubscriptionSummary(): Promise<SubscriptionSummary> {
    const res = await apiClient.get<SubscriptionSummary>('/api/v1/subscriptions/mine')
    return res.data
  },

  async getMySubscriptionHistory(): Promise<Subscription[]> {
    const res = await apiClient.get<Subscription[]>('/api/v1/subscriptions/history')
    return res.data
  },

  async renewSubscription(
    propertyId: string,
    months = 1,
  ): Promise<SubscriptionCheckoutIntent> {
    const res = await apiClient.post<SubscriptionCheckoutIntent>(
      '/api/v1/subscriptions/renew',
      { property_id: propertyId, months },
    )
    return res.data
  },

  async cancelSubscription(subscriptionId: string): Promise<Subscription> {
    const res = await apiClient.post<Subscription>(
      `/api/v1/subscriptions/${subscriptionId}/cancel`,
    )
    return res.data
  },

  // Admin
  async getAdminStats(): Promise<AdminDashboardStats> {
    const res = await apiClient.get<AdminDashboardStats>('/api/v1/admin/stats')
    return res.data
  },

  async adminUpdateUser(
    userId: string,
    payload: AdminUserUpdatePayload,
  ): Promise<User> {
    const res = await apiClient.patch<User>(`/api/v1/admin/users/${userId}`, payload)
    return res.data
  },

  async adminDeleteUser(userId: string): Promise<void> {
    await apiClient.delete(`/api/v1/admin/users/${userId}`)
  },

  async adminListProperties(status?: PropertyStatus | ''): Promise<Property[]> {
    const params = status ? { status } : undefined
    const res = await apiClient.get<Property[]>('/api/v1/admin/properties', {
      params,
    })
    return res.data
  },

  async adminModerateProperty(
    propertyId: string,
    payload: PropertyModerationPayload,
  ): Promise<Property> {
    const res = await apiClient.patch<Property>(
      `/api/v1/admin/properties/${propertyId}/moderate`,
      payload,
    )
    return res.data
  },

  async adminSetPropertyAvailability(
    propertyId: string,
    isAvailable: boolean,
  ): Promise<Property> {
    const res = await apiClient.patch<Property>(
      `/api/v1/admin/properties/${propertyId}/availability`,
      { is_available: isAvailable },
    )
    return res.data
  },

  async adminListReports(status?: ReportStatus | ''): Promise<PropertyReport[]> {
    const params = status ? { status } : undefined
    const res = await apiClient.get<PropertyReport[]>('/api/v1/admin/reports', {
      params,
    })
    return res.data
  },

  async adminUpdateReport(
    reportId: string,
    payload: {
      status: ReportStatus
      admin_notes?: string
      property_status?: PropertyStatus
    },
  ): Promise<PropertyReport> {
    const res = await apiClient.patch<PropertyReport>(
      `/api/v1/admin/reports/${reportId}/status`,
      payload,
    )
    return res.data
  },

  async adminListSubscriptions(
    status?: SubscriptionStatus | '',
  ): Promise<Subscription[]> {
    const params = status ? { status } : undefined
    const res = await apiClient.get<Subscription[]>('/api/v1/admin/subscriptions', {
      params,
    })
    return res.data
  },

  async adminUpdateSubscriptionStatus(
    subscriptionId: string,
    status: SubscriptionStatus,
    paymentReference?: string,
  ): Promise<Subscription> {
    const res = await apiClient.patch<Subscription>(
      `/api/v1/admin/subscriptions/${subscriptionId}/status`,
      { status, payment_reference: paymentReference },
    )
    return res.data
  },

  async getMyNotifications(): Promise<OwnerNotification[]> {
    const res = await apiClient.get<OwnerNotification[]>('/api/v1/notifications/mine')
    return res.data
  },

  async markNotificationRead(notificationId: string): Promise<OwnerNotification> {
    const res = await apiClient.patch<OwnerNotification>(
      `/api/v1/notifications/${notificationId}/read`,
    )
    return res.data
  },

  async adminListNotifications(): Promise<OwnerNotification[]> {
    const res = await apiClient.get<OwnerNotification[]>('/api/v1/admin/notifications')
    return res.data
  },

  async adminSendNotification(
    payload: SendOwnerNotificationPayload,
  ): Promise<OwnerNotification[]> {
    const res = await apiClient.post<OwnerNotification[]>(
      '/api/v1/admin/notifications',
      payload,
    )
    return res.data
  },
}