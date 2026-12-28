from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.property import AccommodationType
from app.schemas.landmark import LandmarkResponse
from app.schemas.property import (
    PropertyListResponse,
    PropertyResponse,
    SearchFilterMetadataResponse,
)
from app.services.location_service import get_landmark_or_404
from app.services.property_service import get_search_filter_metadata, list_properties

router = APIRouter(prefix="/api/v1/search", tags=["Search"])


@router.get(
    "/properties",
    response_model=PropertyListResponse,
    summary="Search and filter accommodation properties",
)
def search_properties(
    q: str | None = Query(
        default=None,
        description="Keyword search across title, description, address, town, and district.",
    ),
    town: str | None = Query(default=None, description="Filter by town name."),
    district: str | None = Query(default=None, description="Filter by district name."),
    accommodation_type: list[AccommodationType] | None = Query(
        default=None,
        description="Filter by one or more accommodation types.",
    ),
    min_rent: Decimal | None = Query(
        default=None, ge=0, description="Minimum monthly rental budget in LKR."
    ),
    max_rent: Decimal | None = Query(
        default=None, ge=0, description="Maximum monthly rental budget in LKR."
    ),
    facilities: list[str] | None = Query(
        default=None,
        description="Filter listings containing all specified facilities.",
    ),
    available_only: bool = Query(
        default=False,
        description="When true, return only currently available listings.",
    ),
    is_available: bool | None = Query(
        default=None,
        description="Explicit availability filter (true/false).",
    ),
    landmark_id: int | None = Query(
        default=None,
        description="Optional reference landmark ID for PostGIS proximity search.",
    ),
    near_lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    near_lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_km: int | None = Query(
        default=None,
        description="Proximity radius in km (1, 3, 5, or 10) when searching near a landmark or coordinate.",
    ),
    sort_by: Literal["newest", "rent_asc", "rent_desc", "distance"] = Query(
        default="newest",
        description="Sort order for search results.",
    ),
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> PropertyListResponse:
    """Search public listings by town, type, budget, facilities, availability, and PostGIS radius."""
    center_landmark = None
    ref_lat = near_lat
    ref_lng = near_lng

    if landmark_id is not None:
        center_landmark = get_landmark_or_404(db, landmark_id)
        ref_lat = center_landmark.latitude
        ref_lng = center_landmark.longitude

    effective_radius = radius_km
    if (ref_lat is not None and ref_lng is not None) and effective_radius is None:
        effective_radius = 5

    effective_sort = sort_by
    if (ref_lat is not None and ref_lng is not None) and sort_by == "newest":
        effective_sort = "distance"

    items, total = list_properties(
        db,
        accommodation_types=accommodation_type,
        district=district,
        town=town,
        available_only=available_only,
        is_available=is_available,
        min_rent=min_rent,
        max_rent=max_rent,
        facilities=facilities,
        query_text=q,
        near_lat=ref_lat,
        near_lng=ref_lng,
        radius_km=effective_radius,
        sort_by=effective_sort,
        limit=limit,
        offset=offset,
    )
    return PropertyListResponse(
        items=[PropertyResponse.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
        search_center=(
            LandmarkResponse.model_validate(center_landmark)
            if center_landmark is not None
            else None
        ),
        radius_km=effective_radius,
    )


@router.get(
    "/filters",
    response_model=SearchFilterMetadataResponse,
    summary="Retrieve available search filter options",
)
def read_search_filters(
    db: Session = Depends(get_db),
) -> SearchFilterMetadataResponse:
    """Return distinct towns, districts, facilities, and rent bounds from active listings."""
    metadata = get_search_filter_metadata(db)
    return SearchFilterMetadataResponse(**metadata)
