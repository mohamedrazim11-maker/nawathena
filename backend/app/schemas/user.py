from datetime import datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

from app.models.user import UserRole
from app.utils.validators import normalize_phone_number, validate_password_strength


class UserBase(BaseModel):
    """Shared user attributes for API schemas."""

    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=20)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters long.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        return normalize_phone_number(value)


class UserRegisterRequest(UserBase):
    """Payload for public customer or property owner registration."""

    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole = UserRole.CUSTOMER

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def validate_owner_contact(self) -> "UserRegisterRequest":
        if self.role == UserRole.OWNER and not self.phone:
            raise ValueError("Property owners must provide a mobile number.")
        if self.whatsapp_phone and not self.phone:
            raise ValueError(
                "A WhatsApp number can only be provided with a mobile number."
            )
        return self

    secondary_phone: str | None = Field(default=None, max_length=20)
    whatsapp_phone: str | None = Field(default=None, max_length=20)

    @field_validator("secondary_phone", "whatsapp_phone")
    @classmethod
    def clean_additional_phone(cls, value: str | None) -> str | None:
        return normalize_phone_number(value)


class AdminUserCreateRequest(UserBase):
    """Payload for administrator-initiated user creation across any role."""

    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole = UserRole.CUSTOMER
    is_verified: bool = True
    is_active: bool = True
    secondary_phone: str | None = Field(default=None, max_length=20)
    whatsapp_phone: str | None = Field(default=None, max_length=20)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)

    @field_validator("secondary_phone", "whatsapp_phone")
    @classmethod
    def clean_additional_phone(cls, value: str | None) -> str | None:
        return normalize_phone_number(value)

    @model_validator(mode="after")
    def validate_owner_contact(self) -> "AdminUserCreateRequest":
        if self.role == UserRole.OWNER and not self.phone:
            raise ValueError("Property owners must provide a mobile number.")
        if self.whatsapp_phone and not self.phone:
            raise ValueError(
                "A WhatsApp number can only be provided with a mobile number."
            )
        return self


class UserLoginRequest(BaseModel):
    """Payload for email/password authentication."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class AdminLoginRequest(BaseModel):
    """Payload for username/password administrator authentication."""

    username: str = Field(..., min_length=1, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("username")
    @classmethod
    def clean_username(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Username cannot be empty.")
        return cleaned


class UserResponse(BaseModel):
    """Public user representation returned by authentication and user endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    phone: str | None
    secondary_phone: str | None
    whatsapp_phone: str | None
    role: UserRole
    is_active: bool
    is_verified: bool
    created_at: datetime
    updated_at: datetime


class TokenResponse(BaseModel):
    """JWT access token response paired with the authenticated user profile."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse
