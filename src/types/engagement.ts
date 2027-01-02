import type { Property, PropertyStatus } from './property'
import type { User, UserRole } from './auth'

export type InquiryStatus = 'new' | 'read' | 'replied' | 'archived'
export type ContactMethod = 'call' | 'whatsapp'
export type ReportStatus = 'open' | 'reviewed' | 'resolved' | 'dismissed'
export type SubscriptionPlan = 'free_trial' | 'standard' | 'featured' | 'premium'
export type SubscriptionStatus =
  | 'active'
  | 'expired'
  | 'cancelled'
  | 'pending_payment'
export type SubscriptionDisplayStatus =
  | 'trial'
  | 'active'
  | 'expired'
  | 'pending_payment'
  | 'cancelled'

export interface Favourite {
  id: string
  user_id: string
  property_id: string
  created_at: string
  property: Property
}

export interface InquiryPropertySummary {
  id: string
  title: string
  town: string
  district: string
  monthly_rent: string | number
}

export interface Inquiry {
  id: string
  property_id: string
  sender_id: string | null
  sender_name: string
  sender_email: string | null
  sender_phone: string
  message: string
  contact_method?: 'call' | 'whatsapp' | null
  status: InquiryStatus
  created_at: string
  updated_at: string
  property: InquiryPropertySummary | null
}

export interface InquiryCreatePayload {
  property_id: string
  sender_name?: string
  sender_email?: string
  sender_phone?: string
  message: string
}

export interface PropertyReport {
  id: string
  property_id: string
  reporter_id: string | null
  reason: string
  details: string | null
  status: ReportStatus
  admin_notes: string | null
  created_at: string
  updated_at: string
  property: InquiryPropertySummary | null
  reporter: User | null
}

export interface Subscription {
  id: string
  owner_id: string
  property_id: string
  plan_type: SubscriptionPlan
  status: SubscriptionStatus
  display_status: SubscriptionDisplayStatus
  amount_lkr: string | number
  payment_provider: string | null
  payment_reference: string | null
  starts_at: string
  ends_at: string
  created_at: string
  updated_at: string
  property: InquiryPropertySummary | null
  owner: User | null
}

export interface SubscriptionCheckoutIntent {
  subscription: Subscription
  monthly_price_lkr: string | number
  total_amount_lkr: string | number
  currency: string
  payment_gateway_ready: boolean
  checkout_url: string | null
  message: string
}

export interface SubscriptionSummary {
  trial: number
  active: number
  expired: number
  pending_payment: number
  cancelled: number
  standard_monthly_price_lkr: string | number
  free_trial_months: number
}

export interface OwnerDashboardSummary {
  total_properties: number
  active_properties: number
  pending_approval_properties: number
  unavailable_properties: number
  total_inquiries: number
  unread_inquiries: number
  subscription_summary: SubscriptionSummary
  contact_counts: Record<string, { call: number; whatsapp: number }>
}

export interface AdminDashboardStats {
  total_users: number
  total_customers: number
  total_owners: number
  total_admins: number
  total_properties: number
  pending_properties: number
  approved_properties: number
  rejected_properties: number
  open_reports: number
  total_inquiries: number
  trial_subscriptions: number
  active_subscriptions: number
  expired_subscriptions: number
  pending_payment_subscriptions: number
  total_subscription_revenue_lkr: string | number
}

export interface AdminUserUpdatePayload {
  full_name?: string
  email?: string
  phone?: string | null
  secondary_phone?: string | null
  whatsapp_phone?: string | null
  role?: UserRole
  is_active?: boolean
  is_verified?: boolean
}

export interface PropertyModerationPayload {
  status: Extract<PropertyStatus, 'approved' | 'rejected' | 'archived'>
}

export interface OwnerNotification {
  id: string
  recipient_id: string | null
  recipient_name?: string | null
  sender_id: string | null
  title: string
  message: string
  is_broadcast: boolean
  is_read: boolean
  created_at: string
}

export interface SendOwnerNotificationPayload {
  title: string
  message: string
  recipient_ids: 'all' | string[]
}