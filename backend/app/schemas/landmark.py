from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.landmark import LandmarkCategory


class LandmarkCreateRequest(BaseModel):
    """Payload for creating a reference landmark."""

    name: str = Field(..., min_length=2, max_length=200)
    category: LandmarkCategory
    district: str = Field(..., min_length=2, max_length=100)
    town: str | None = Field(default=None, max_length=100)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)

    @field_validator("name", "district")
    @classmethod
    def clean_required(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Value must be at least 2 characters long.")
        return cleaned

    @field_validator("town")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.strip().split())
        return cleaned or None


class LandmarkResponse(BaseModel):
    """Serialized landmark entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: LandmarkCategory
    district: str
    town: str | None
    latitude: float
    longitude: float
    created_at: datetime
    updated_at: datetime


class LandmarkListResponse(BaseModel):
    """Collection of landmarks."""

    items: list[LandmarkResponse]
    total: int


class DistanceComparisonResponse(BaseModel):
    """Explicit comparison between PostGIS straight-line distance and road route distance."""

    origin_latitude: float
    origin_longitude: float
    destination_latitude: float
    destination_longitude: float
    straight_line_distance_km: float
    straight_line_method: str = "PostGIS WGS84 geodesic (ST_Distance)"
    straight_line_coordinates: list[list[float]]
    route_available: bool
    route_distance_km: float | None = None
    route_duration_minutes: float | None = None
    route_coordinates: list[list[float]] = Field(default_factory=list)
    route_provider: str = "osrm"
    profile: str = "driving"
    message: str | None = None
