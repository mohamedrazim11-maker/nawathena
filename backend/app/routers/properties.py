from decimal import Decimal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_owner
from app.database.connection import get_db
from app.models.property import AccommodationType
from app.models.user import User
from app.schemas.property import (
    PropertyAvailabilityUpdateRequest,
    PropertyCreateRequest,
    PropertyListResponse,
    PropertyResponse,
    PropertyUpdateRequest,
)
from app.services.property_service import (
    create_property,
    delete_property,
    get_property_or_404,
    list_properties,
    set_property_availability,
    update_property,
)

router = APIRouter(prefix="/api/v1/properties", tags=["Properties"])


@router.get(
    "",
    response_model=PropertyListResponse,
    summary="List accommodation properties for public viewing",
)
def read_properties(
    accommodation_type: AccommodationType | None = Query(default=None),
    district: str | None = Query(default=None),
    town: str | None = Query(default=None),
    available_only: bool = Query(default=False),
    min_rent: Decimal | None = Query(default=None, ge=0),
    max_rent: Decimal | None = Query(default=None, ge=0),
    q: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> PropertyListResponse:
    """Return paginated property listings with optional search and category filters."""
    items, total = list_properties(
        db,
        accommodation_type=accommodation_type,
        district=district,
        town=town,
        available_only=available_only,
        min_rent=min_rent,
        max_rent=max_rent,
        query_text=q,
        limit=limit,
        offset=offset,
    )
    return PropertyListResponse(
        items=[PropertyResponse.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/mine",
    response_model=PropertyListResponse,
    summary="List property listings owned by the authenticated owner",
)
def read_my_properties(
    accommodation_type: AccommodationType | None = Query(default=None),
    available_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyListResponse:
    """Return all property listings belonging to the currently authenticated owner."""
    items, total = list_properties(
        db,
        accommodation_type=accommodation_type,
        available_only=available_only,
        owner_id=current_owner.id,
        include_non_public_statuses=True,
        limit=limit,
        offset=offset,
    )
    return PropertyListResponse(
        items=[PropertyResponse.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{property_id}",
    response_model=PropertyResponse,
    summary="View details of a single property listing",
)
def read_property(
    property_id: int,
    db: Session = Depends(get_db),
) -> PropertyResponse:
    """Return detailed information for a specific property listing."""
    prop = get_property_or_404(db, property_id)
    return PropertyResponse.model_validate(prop)


@router.post(
    "",
    response_model=PropertyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new property listing (Property Owners only)",
)
def create_listing(
    payload: PropertyCreateRequest,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyResponse:
    """Create a new accommodation listing owned by the authenticated property owner."""
    prop = create_property(db, current_owner, payload)
    return PropertyResponse.model_validate(prop)


@router.put(
    "/{property_id}",
    response_model=PropertyResponse,
    summary="Update an existing property listing (Owner only)",
)
@router.patch(
    "/{property_id}",
    response_model=PropertyResponse,
    summary="Partially update an existing property listing (Owner only)",
)
def update_listing(
    property_id: int,
    payload: PropertyUpdateRequest,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyResponse:
    """Edit a property listing; only the owning property owner is authorized."""
    prop = update_property(db, current_owner, property_id, payload)
    return PropertyResponse.model_validate(prop)


@router.patch(
    "/{property_id}/availability",
    response_model=PropertyResponse,
    summary="Update property availability status (Owner only)",
)
def update_listing_availability(
    property_id: int,
    payload: PropertyAvailabilityUpdateRequest,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyResponse:
    """Toggle availability on an owner's own property listing."""
    prop = set_property_availability(
        db,
        current_owner,
        property_id,
        payload.is_available,
    )
    return PropertyResponse.model_validate(prop)


@router.delete(
    "/{property_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a property listing (Owner only)",
)
def delete_listing(
    property_id: int,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a property listing; only the owning property owner is authorized."""
    delete_property(db, current_owner, property_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
