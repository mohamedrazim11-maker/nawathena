from collections.abc import Sequence
from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import HTTPException, status
from geoalchemy2 import Geography
from geoalchemy2.elements import WKTElement
from geoalchemy2.functions import ST_DWithin, ST_Distance, ST_MakePoint, ST_SetSRID
from sqlalchemy import cast, column, exists, func, literal, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models.property import AccommodationType, Property, PropertyStatus
from app.models.subscription import Subscription, SubscriptionStatus
from app.models.user import User, UserRole
from app.schemas.property import PropertyCreateRequest, PropertyUpdateRequest
from app.services.location_service import validate_radius_km

SortOption = Literal["newest", "rent_asc", "rent_desc", "distance"]


def _make_point(longitude: float, latitude: float) -> WKTElement:
    """Build a WGS84 POINT geometry element from longitude and latitude."""
    return WKTElement(f"POINT({longitude} {latitude})", srid=4326)


def ensure_owner_role(user: User) -> None:
    """Ensure the authenticated user has the property owner role."""
    if user.role != UserRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only property owners can manage property listings.",
        )


def ensure_property_ownership(prop: Property, owner: User) -> None:
    """Ensure the authenticated property owner owns the target property."""
    ensure_owner_role(owner)
    if prop.owner_id != owner.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to modify another owner's property.",
        )


def get_property_or_404(db: Session, property_id: int) -> Property:
    """Fetch a property listing with its owner and images, or raise 404."""
    stmt = (
        select(Property)
        .options(selectinload(Property.owner), selectinload(Property.images))
        .where(Property.id == property_id)
    )
    prop = db.execute(stmt).scalar_one_or_none()
    if prop is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property with ID {property_id} was not found.",
        )
    return prop


def _normalize_facility_filters(facilities: Sequence[str] | None) -> list[str]:
    if not facilities:
        return []
    normalized: list[str] = []
    seen: set[str] = set()
    for raw in facilities:
        for part in raw.split(","):
            cleaned = " ".join(part.strip().split())
            if cleaned:
                lower = cleaned.lower()
                if lower not in seen:
                    seen.add(lower)
                    normalized.append(cleaned)
    return normalized


def list_properties(
    db: Session,
    *,
    accommodation_type: AccommodationType | None = None,
    accommodation_types: Sequence[AccommodationType] | None = None,
    district: str | None = None,
    town: str | None = None,
    available_only: bool = False,
    is_available: bool | None = None,
    min_rent: Decimal | None = None,
    max_rent: Decimal | None = None,
    facilities: Sequence[str] | None = None,
    query_text: str | None = None,
    near_lat: float | None = None,
    near_lng: float | None = None,
    radius_km: float | None = None,
    sort_by: SortOption = "newest",
    owner_id: int | None = None,
    include_non_public_statuses: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[Property], int]:
    """Return filtered property listings and total matching count."""
    if min_rent is not None and max_rent is not None and min_rent > max_rent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Minimum rent cannot exceed maximum rent.",
        )

    validated_radius_km = validate_radius_km(radius_km)
    has_geo_origin = near_lat is not None and near_lng is not None
    if (near_lat is None) != (near_lng is None):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Both near_lat and near_lng must be provided together.",
        )
    if validated_radius_km is not None and not has_geo_origin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a landmark_id or coordinates when specifying radius_km.",
        )

    filters = []
    if not include_non_public_statuses:
        now = datetime.now(timezone.utc)
        filters.append(
            Property.status.in_([PropertyStatus.APPROVED, PropertyStatus.PENDING])
        )
        # Hide listings whose subscriptions have expired without an active renewal.
        has_active_sub = exists(
            select(literal(1)).where(
                Subscription.property_id == Property.id,
                Subscription.status == SubscriptionStatus.ACTIVE,
                Subscription.ends_at >= now,
            )
        )
        has_any_sub = exists(
            select(literal(1)).where(Subscription.property_id == Property.id)
        )
        filters.append(or_(has_active_sub, ~has_any_sub))
    if owner_id is not None:
        filters.append(Property.owner_id == owner_id)

    type_values = list(accommodation_types) if accommodation_types else []
    if accommodation_type is not None and accommodation_type not in type_values:
        type_values.append(accommodation_type)
    if len(type_values) == 1:
        filters.append(Property.accommodation_type == type_values[0])
    elif len(type_values) > 1:
        filters.append(Property.accommodation_type.in_(type_values))

    if district and district.strip():
        filters.append(Property.district.ilike(f"%{district.strip()}%"))
    if town and town.strip():
        filters.append(Property.town.ilike(f"%{town.strip()}%"))

    if is_available is not None:
        filters.append(Property.is_available.is_(is_available))
    elif available_only:
        filters.append(Property.is_available.is_(True))

    if min_rent is not None:
        filters.append(Property.monthly_rent >= min_rent)
    if max_rent is not None:
        filters.append(Property.monthly_rent <= max_rent)

    for facility in _normalize_facility_filters(facilities):
        facility_table = func.jsonb_array_elements_text(Property.facilities).alias(
            "facility_item"
        )
        filters.append(
            exists(
                select(literal(1))
                .select_from(facility_table)
                .where(func.lower(column("facility_item")) == facility.lower())
            )
        )

    if query_text and query_text.strip():
        pattern = f"%{query_text.strip()}%"
        filters.append(
            or_(
                Property.title.ilike(pattern),
                Property.description.ilike(pattern),
                Property.address.ilike(pattern),
                Property.town.ilike(pattern),
                Property.district.ilike(pattern),
            )
        )

    distance_expr = None
    if has_geo_origin:
        ref_geog = cast(ST_SetSRID(ST_MakePoint(near_lng, near_lat), 4326), Geography)
        prop_geog = cast(Property.location, Geography)
        distance_expr = ST_Distance(prop_geog, ref_geog).label("distance_meters")
        if validated_radius_km is not None:
            filters.append(
                ST_DWithin(prop_geog, ref_geog, validated_radius_km * 1000.0)
            )

    total_stmt = select(func.count(Property.id)).where(*filters)
    total = int(db.execute(total_stmt).scalar_one())

    if sort_by == "rent_asc":
        order_clauses = (Property.monthly_rent.asc(), Property.id.desc())
    elif sort_by == "rent_desc":
        order_clauses = (Property.monthly_rent.desc(), Property.id.desc())
    elif sort_by == "distance" and distance_expr is not None:
        order_clauses = (distance_expr.asc(), Property.id.desc())
    elif distance_expr is not None and sort_by == "newest":
        order_clauses = (Property.created_at.desc(), Property.id.desc())
    else:
        order_clauses = (Property.created_at.desc(), Property.id.desc())

    if distance_expr is not None:
        items_stmt = (
            select(Property, distance_expr)
            .options(selectinload(Property.owner), selectinload(Property.images))
            .where(*filters)
            .order_by(*order_clauses)
            .limit(limit)
            .offset(offset)
        )
        rows = db.execute(items_stmt).all()
        items: list[Property] = []
        for prop, distance_meters in rows:
            prop.straight_line_distance_km = (
                round(float(distance_meters) / 1000.0, 3)
                if distance_meters is not None
                else None
            )
            items.append(prop)
        return items, total

    items_stmt = (
        select(Property)
        .options(selectinload(Property.owner), selectinload(Property.images))
        .where(*filters)
        .order_by(*order_clauses)
        .limit(limit)
        .offset(offset)
    )
    items = list(db.execute(items_stmt).scalars().all())
    return items, total


def get_search_filter_metadata(db: Session) -> dict:
    """Collect distinct towns, districts, facilities, and rent bounds for public listings."""
    public_filter = Property.status.in_(
        [PropertyStatus.APPROVED, PropertyStatus.PENDING]
    )

    towns = list(
        db.execute(
            select(Property.town)
            .where(public_filter)
            .distinct()
            .order_by(Property.town.asc())
        )
        .scalars()
        .all()
    )
    districts = list(
        db.execute(
            select(Property.district)
            .where(public_filter)
            .distinct()
            .order_by(Property.district.asc())
        )
        .scalars()
        .all()
    )

    town_rows = db.execute(
        select(Property.district, Property.town)
        .where(public_filter)
        .distinct()
        .order_by(Property.district.asc(), Property.town.asc())
    ).all()
    towns_by_district: dict[str, list[str]] = {}
    for district, town in town_rows:
        towns_by_district.setdefault(district, []).append(town)

    facility_rows = (
        db.execute(select(Property.facilities).where(public_filter)).scalars().all()
    )
    facilities_map: dict[str, str] = {}
    for row in facility_rows:
        for item in row or []:
            cleaned = " ".join(str(item).strip().split())
            if cleaned and cleaned.lower() not in facilities_map:
                facilities_map[cleaned.lower()] = cleaned

    min_rent, max_rent = db.execute(
        select(func.min(Property.monthly_rent), func.max(Property.monthly_rent)).where(
            public_filter
        )
    ).one()

    return {
        "towns": towns,
        "districts": districts,
        "towns_by_district": towns_by_district,
        "facilities": sorted(facilities_map.values(), key=str.lower),
        "min_rent": min_rent,
        "max_rent": max_rent,
    }


def create_property(
    db: Session,
    owner: User,
    payload: PropertyCreateRequest,
) -> Property:
    """Create a new property listing owned by the authenticated property owner."""
    ensure_owner_role(owner)

    prop = Property(
        owner_id=owner.id,
        title=payload.title,
        description=payload.description,
        accommodation_type=payload.accommodation_type,
        monthly_rent=payload.monthly_rent,
        security_deposit=payload.security_deposit,
        district=payload.district,
        town=payload.town,
        address=payload.address,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location=_make_point(payload.longitude, payload.latitude),
        facilities=payload.facilities,
        max_occupants=payload.max_occupants,
        is_available=payload.is_available,
        status=PropertyStatus.APPROVED,
    )
    db.add(prop)
    db.commit()

    from app.services.subscription_service import create_initial_trial_subscription

    create_initial_trial_subscription(db, owner_id=owner.id, property_id=prop.id)
    return get_property_or_404(db, prop.id)


def update_property(
    db: Session,
    owner: User,
    property_id: int,
    payload: PropertyUpdateRequest,
) -> Property:
    """Update an existing property listing if owned by the authenticated owner."""
    prop = get_property_or_404(db, property_id)
    ensure_property_ownership(prop, owner)

    update_data = payload.model_dump(exclude_unset=True)
    for field_name, value in update_data.items():
        setattr(prop, field_name, value)

    if "latitude" in update_data or "longitude" in update_data:
        prop.location = _make_point(prop.longitude, prop.latitude)

    db.add(prop)
    db.commit()

    from app.services.subscription_service import create_initial_trial_subscription

    create_initial_trial_subscription(db, owner_id=owner.id, property_id=prop.id)
    return get_property_or_404(db, prop.id)


def set_property_availability(
    db: Session,
    owner: User,
    property_id: int,
    is_available: bool,
) -> Property:
    """Toggle or set the availability flag for an owner's property listing."""
    prop = get_property_or_404(db, property_id)
    ensure_property_ownership(prop, owner)
    prop.is_available = is_available
    db.add(prop)
    db.commit()

    from app.services.subscription_service import create_initial_trial_subscription

    create_initial_trial_subscription(db, owner_id=owner.id, property_id=prop.id)
    return get_property_or_404(db, prop.id)


def delete_property(
    db: Session,
    owner: User,
    property_id: int,
) -> None:
    """Delete a property listing if owned by the authenticated property owner."""
    prop = get_property_or_404(db, property_id)
    ensure_property_ownership(prop, owner)
    public_ids = [img.public_id for img in prop.images if img.public_id]
    db.delete(prop)
    db.commit()

    if public_ids and settings.cloudinary_configured:
        import cloudinary
        import cloudinary.uploader

        cloudinary.config(
            cloud_name=settings.CLOUDINARY_CLOUD_NAME.strip(),
            api_key=settings.CLOUDINARY_API_KEY.strip(),
            api_secret=settings.CLOUDINARY_API_SECRET.strip(),
            secure=True,
        )
        for pid in public_ids:
            try:
                cloudinary.uploader.destroy(pid, resource_type="image", invalidate=True)
            except Exception:
                pass
