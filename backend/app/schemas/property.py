from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.property import AccommodationType, PropertyStatus
from app.schemas.landmark import LandmarkResponse


def _clean_text(value: str, field_label: str, min_length: int) -> str:
    cleaned = " ".join(value.strip().split())
    if len(cleaned) < min_length:
        raise ValueError(f"{field_label} must be at least {min_length} characters long.")
    return cleaned


def _normalize_facilities(values: list[str]) -> list[str]:
    seen: set[str] = set()
    normalized: list[str] = []
    for item in values:
        cleaned = " ".join(item.strip().split())
        if cleaned:
            key = cleaned.lower()
            if key not in seen:
                seen.add(key)
                normalized.append(cleaned)
    return normalized


class PropertyOwnerSummary(BaseModel):
    """Minimal owner contact details exposed on a property listing."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    has_mobile_number: bool
    has_secondary_number: bool
    has_whatsapp_number: bool


class PropertyImageResponse(BaseModel):
    """Serialized property image record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    image_url: str
    public_id: str | None
    is_primary: bool
    display_order: int


class PropertyImageReorderRequest(BaseModel):
    """Payload specifying the desired ordered list of image IDs."""

    image_ids: list[int] = Field(..., min_length=1)


class PropertyImagesResponse(BaseModel):
    """Collection of images belonging to a property listing."""

    property_id: int
    images: list[PropertyImageResponse]


class PropertyBase(BaseModel):
    """Shared validated fields for creating a property listing."""

    title: str = Field(..., min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    accommodation_type: AccommodationType
    monthly_rent: Decimal = Field(..., gt=0, max_digits=12, decimal_places=2)
    security_deposit: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=2
    )
    district: str = Field(..., min_length=2, max_length=100)
    town: str = Field(..., min_length=2, max_length=100)
    address: str = Field(..., min_length=4, max_length=255)
    latitude: float = Field(default=6.9271, ge=-90.0, le=90.0)
    longitude: float = Field(default=79.8612, ge=-180.0, le=180.0)
    facilities: list[str] = Field(default_factory=list)
    max_occupants: int | None = Field(default=None, ge=1, le=100)
    is_available: bool = True

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _clean_text(value, "Title", 3)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("district")
    @classmethod
    def validate_district(cls, value: str) -> str:
        return _clean_text(value, "District", 2)

    @field_validator("town")
    @classmethod
    def validate_town(cls, value: str) -> str:
        return _clean_text(value, "Town", 2)

    @field_validator("address")
    @classmethod
    def validate_address(cls, value: str) -> str:
        return _clean_text(value, "Address", 4)

    @field_validator("facilities")
    @classmethod
    def validate_facilities(cls, values: list[str]) -> list[str]:
        return _normalize_facilities(values)


class PropertyCreateRequest(PropertyBase):
    """Request payload for creating a property listing."""


class PropertyUpdateRequest(BaseModel):
    """Partial update payload for editing an owner's property listing."""

    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    accommodation_type: AccommodationType | None = None
    monthly_rent: Decimal | None = Field(
        default=None, gt=0, max_digits=12, decimal_places=2
    )
    security_deposit: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=2
    )
    district: str | None = Field(default=None, min_length=2, max_length=100)
    town: str | None = Field(default=None, min_length=2, max_length=100)
    address: str | None = Field(default=None, min_length=4, max_length=255)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    facilities: list[str] | None = None
    max_occupants: int | None = Field(default=None, ge=1, le=100)
    is_available: bool | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_text(value, "Title", 3)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("district")
    @classmethod
    def validate_district(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_text(value, "District", 2)

    @field_validator("town")
    @classmethod
    def validate_town(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_text(value, "Town", 2)

    @field_validator("address")
    @classmethod
    def validate_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_text(value, "Address", 4)

    @field_validator("facilities")
    @classmethod
    def validate_facilities(cls, values: list[str] | None) -> list[str] | None:
        if values is None:
            return None
        return _normalize_facilities(values)


class PropertyAvailabilityUpdateRequest(BaseModel):
    """Payload for toggling property availability."""

    is_available: bool


class PropertyResponse(BaseModel):
    """Serialized property listing response."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    title: str
    description: str | None
    accommodation_type: AccommodationType
    monthly_rent: Decimal
    security_deposit: Decimal | None
    district: str
    town: str
    address: str
    latitude: float
    longitude: float
    facilities: list[str]
    max_occupants: int | None
    is_available: bool
    status: PropertyStatus
    created_at: datetime
    updated_at: datetime
    owner: PropertyOwnerSummary | None = None
    images: list[PropertyImageResponse] = Field(default_factory=list)
    straight_line_distance_km: float | None = None


class PropertyListResponse(BaseModel):
    """Paginated collection of property listings."""

    items: list[PropertyResponse]
    total: int
    limit: int
    offset: int
    search_center: LandmarkResponse | None = None
    radius_km: float | None = None


class SearchFilterMetadataResponse(BaseModel):
    """Dynamic filter options derived from active property listings."""

    towns: list[str]
    districts: list[str]
    towns_by_district: dict[str, list[str]] = Field(default_factory=dict)
    facilities: list[str]
    min_rent: Decimal | None = None
    max_rent: Decimal | None = None
