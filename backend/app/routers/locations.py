from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.landmark import LandmarkCategory
from app.models.property import AccommodationType
from app.models.user import User
from app.schemas.landmark import (
    DistanceComparisonResponse,
    LandmarkCreateRequest,
    LandmarkListResponse,
    LandmarkResponse,
)
from app.schemas.property import PropertyListResponse, PropertyResponse
from app.services.location_service import (
    compute_distance_comparison,
    create_landmark,
    get_landmark_or_404,
    list_landmarks,
)
from app.services.property_service import list_properties

router = APIRouter(prefix="/api/v1/locations", tags=["Locations & Maps"])


@router.get(
    "/landmarks",
    response_model=LandmarkListResponse,
    summary="List Sri Lankan landmarks for proximity search",
)
def read_landmarks(
    category: list[LandmarkCategory] | None = Query(
        default=None,
        description="Filter by landmark category (university, hospital, workplace, railway_station, bus_terminal, other, etc.).",
    ),
    district: str | None = Query(default=None),
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> LandmarkListResponse:
    """Return reference landmarks across Sri Lanka, seeding defaults on first run."""
    items = list_landmarks(
        db,
        categories=category,
        district=district,
        query_text=q,
    )
    return LandmarkListResponse(
        items=[LandmarkResponse.model_validate(item) for item in items],
        total=len(items),
    )


@router.post(
    "/landmarks",
    response_model=LandmarkResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new reference landmark (Admin only)",
)
def add_landmark(
    payload: LandmarkCreateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> LandmarkResponse:
    """Add a new geolocated landmark (Admin only)."""
    landmark = create_landmark(db, payload)
    return LandmarkResponse.model_validate(landmark)


@router.get(
    "/nearby-properties",
    response_model=PropertyListResponse,
    summary="Find properties within 1, 3, 5, or 10 km of a landmark or coordinate",
)
def find_nearby_properties(
    landmark_id: int | None = Query(default=None),
    latitude: float | None = Query(default=None, ge=-90.0, le=90.0),
    longitude: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_km: int = Query(
        default=5,
        description="Search radius in kilometers (1, 3, 5, or 10).",
    ),
    accommodation_type: list[AccommodationType] | None = Query(default=None),
    min_rent: Decimal | None = Query(default=None, ge=0),
    max_rent: Decimal | None = Query(default=None, ge=0),
    facilities: list[str] | None = Query(default=None),
    available_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> PropertyListResponse:
    """Perform a PostGIS ST_DWithin radius search ordered by straight-line distance."""
    center_landmark = None
    ref_lat = latitude
    ref_lng = longitude

    if landmark_id is not None:
        center_landmark = get_landmark_or_404(db, landmark_id)
        ref_lat = center_landmark.latitude
        ref_lng = center_landmark.longitude
    elif ref_lat is None or ref_lng is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either landmark_id or both latitude and longitude.",
        )

    items, total = list_properties(
        db,
        accommodation_types=accommodation_type,
        available_only=available_only,
        min_rent=min_rent,
        max_rent=max_rent,
        facilities=facilities,
        near_lat=ref_lat,
        near_lng=ref_lng,
        radius_km=radius_km,
        sort_by="distance",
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
        radius_km=radius_km,
    )


@router.get(
    "/route",
    response_model=DistanceComparisonResponse,
    summary="Compare straight-line PostGIS distance with actual OSRM road route distance",
)
def get_route_distance(
    origin_lat: float = Query(..., ge=-90.0, le=90.0),
    origin_lon: float = Query(..., ge=-180.0, le=180.0),
    dest_lat: float = Query(..., ge=-90.0, le=90.0),
    dest_lon: float = Query(..., ge=-180.0, le=180.0),
    profile: Literal["driving", "walking", "cycling"] = Query(default="driving"),
    db: Session = Depends(get_db),
) -> DistanceComparisonResponse:
    """Compute both straight-line geodesic distance and actual OpenStreetMap road route distance."""
    return compute_distance_comparison(
        db,
        origin_lat=origin_lat,
        origin_lon=origin_lon,
        dest_lat=dest_lat,
        dest_lon=dest_lon,
        profile=profile,
    )
