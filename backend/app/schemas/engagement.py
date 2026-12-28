from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.inquiry import InquiryStatus
from app.models.contact_interaction import ContactMethod
from app.models.property import PropertyStatus
from app.models.report import ReportStatus
from app.models.subscription import SubscriptionPlan, SubscriptionStatus
from app.models.user import UserRole
from app.schemas.property import PropertyResponse
from app.schemas.user import UserResponse
from app.utils.validators import normalize_phone_number


class UserProfileUpdateRequest(BaseModel):
    """Payload for updating the authenticated user's profile."""

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=20)
    secondary_phone: str | None = Field(default=None, max_length=20)
    whatsapp_phone: str | None = Field(default=None, max_length=20)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters long.")
        return cleaned

    @field_validator("phone", "secondary_phone", "whatsapp_phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        return normalize_phone_number(value)


class ContactInteractionRequest(BaseModel):
    """Select a property owner's available contact method."""

    method: ContactMethod


class ContactInteractionResponse(BaseModel):
    """Logged contact action and the destination URL to open."""

    method: ContactMethod
    url: str


class FavouriteResponse(BaseModel):
    """Serialized favourite bookmark with property details."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    property_id: int
    created_at: datetime
    property: PropertyResponse


class FavouriteIdsResponse(BaseModel):
    """List of property IDs saved as favourites by the current user."""

    property_ids: list[int]


class InquiryCreateRequest(BaseModel):
    """Payload for sending an inquiry to a property owner."""

    property_id: int
    sender_name: str | None = Field(default=None, min_length=2, max_length=120)
    sender_email: EmailStr | None = None
    sender_phone: str | None = Field(default=None, max_length=20)
    message: str = Field(..., min_length=5, max_length=2000)

    @field_validator("sender_phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        return normalize_phone_number(value)

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Inquiry message must be at least 5 characters long.")
        return cleaned


class InquiryStatusUpdateRequest(BaseModel):
    """Payload for updating inquiry lifecycle status."""

    status: InquiryStatus


class InquiryPropertySummary(BaseModel):
    """Minimal property info attached to an inquiry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    town: str
    district: str
    monthly_rent: Decimal


class InquiryResponse(BaseModel):
    """Serialized inquiry record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    sender_id: int | None
    sender_name: str
    sender_email: str | None
    sender_phone: str
    message: str
    status: InquiryStatus
    created_at: datetime
    updated_at: datetime
    property: InquiryPropertySummary | None = None


class PropertyReportCreateRequest(BaseModel):
    """Payload for reporting a property listing."""

    reason: str = Field(..., min_length=3, max_length=150)
    details: str | None = Field(default=None, max_length=2000)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 3:
            raise ValueError("Reason must be at least 3 characters long.")
        return cleaned


class PropertyReportUpdateRequest(BaseModel):
    """Admin moderation update for a reported listing."""

    status: ReportStatus
    admin_notes: str | None = Field(default=None, max_length=2000)
    property_status: PropertyStatus | None = None


class PropertyReportResponse(BaseModel):
    """Serialized property report for admin moderation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    reporter_id: int | None
    reason: str
    details: str | None
    status: ReportStatus
    admin_notes: str | None
    created_at: datetime
    updated_at: datetime
    property: InquiryPropertySummary | None = None
    reporter: UserResponse | None = None


class SubscriptionResponse(BaseModel):
    """Serialized per-property subscription record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    property_id: int
    plan_type: SubscriptionPlan
    status: SubscriptionStatus
    display_status: Literal["trial", "active", "expired", "pending_payment", "cancelled"]
    amount_lkr: Decimal
    payment_provider: str | None = None
    payment_reference: str | None = None
    starts_at: datetime
    ends_at: datetime
    created_at: datetime
    updated_at: datetime
    property: InquiryPropertySummary | None = None
    owner: UserResponse | None = None


class SubscriptionRenewRequest(BaseModel):
    """Initiate a LKR 200/month standard listing renewal (gateway-ready)."""

    property_id: int
    months: int = Field(default=1, ge=1, le=24)
    payment_provider: str = Field(default="manual_pending", max_length=60)


class SubscriptionCheckoutIntentResponse(BaseModel):
    """Architecture-ready checkout intent returned when initiating a renewal."""

    subscription: SubscriptionResponse
    monthly_price_lkr: Decimal
    total_amount_lkr: Decimal
    currency: str = "LKR"
    payment_gateway_ready: bool = False
    checkout_url: str | None = None
    message: str


class SubscriptionStatusUpdateRequest(BaseModel):
    """Admin status update for a subscription record."""

    status: SubscriptionStatus
    payment_reference: str | None = Field(default=None, max_length=120)


class SubscriptionSummary(BaseModel):
    """Aggregated subscription counts across an owner's properties."""

    trial: int = 0
    active: int = 0
    expired: int = 0
    pending_payment: int = 0
    cancelled: int = 0
    standard_monthly_price_lkr: Decimal = Decimal("200.00")
    free_trial_months: int = 3


class OwnerDashboardSummary(BaseModel):
    """Complete KPI summary for the Property Owner Dashboard."""

    total_properties: int
    active_properties: int
    pending_approval_properties: int
    unavailable_properties: int
    total_inquiries: int
    unread_inquiries: int
    subscription_summary: SubscriptionSummary


class AdminUserUpdateRequest(BaseModel):
    """Admin update payload for profile details and account access."""

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=20)
    secondary_phone: str | None = Field(default=None, max_length=20)
    whatsapp_phone: str | None = Field(default=None, max_length=20)
    role: UserRole | None = None
    is_active: bool | None = None
    is_verified: bool | None = None

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Full name cannot be empty.")
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters long.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr | None) -> str | None:
        if value is None:
            raise ValueError("Email address cannot be empty.")
        return str(value).strip().lower()

    @field_validator("phone", "secondary_phone", "whatsapp_phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        return normalize_phone_number(value)

    @field_validator("role")
    @classmethod
    def require_role(cls, value: UserRole | None) -> UserRole:
        if value is None:
            raise ValueError("User role cannot be empty.")
        return value

    @field_validator("is_active", "is_verified")
    @classmethod
    def require_account_flags(cls, value: bool | None) -> bool:
        if value is None:
            raise ValueError("Account status flags cannot be empty.")
        return value


class PropertyModerationRequest(BaseModel):
    """Admin approval or rejection decision for a property listing."""

    status: Literal[PropertyStatus.APPROVED, PropertyStatus.REJECTED, PropertyStatus.ARCHIVED]


class AdminDashboardStats(BaseModel):
    """Platform-wide statistics for the Administrator Dashboard."""

    total_users: int
    total_customers: int
    total_owners: int
    total_admins: int
    total_properties: int
    pending_properties: int
    approved_properties: int
    rejected_properties: int
    open_reports: int
    total_inquiries: int
    trial_subscriptions: int
    active_subscriptions: int
    expired_subscriptions: int
    pending_payment_subscriptions: int
    total_subscription_revenue_lkr: Decimal
