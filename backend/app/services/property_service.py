from decimal import Decimal

from fastapi import HTTPException, status
from geoalchemy2.elements import WKTElement
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models.property import AccommodationType, Property, PropertyStatus
from app.models.user import User, UserRole
from app.schemas.property import PropertyCreateRequest, PropertyUpdateRequest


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


def list_properties(
    db: Session,
    *,
    accommodation_type: AccommodationType | None = None,
    district: str | None = None,
    town: str | None = None,
    available_only: bool = False,
    min_rent: Decimal | None = None,
    max_rent: Decimal | None = None,
    query_text: str | None = None,
    owner_id: int | None = None,
    include_non_public_statuses: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[Property], int]:
    """Return filtered property listings and total matching count."""
    filters = []
    if not include_non_public_statuses:
        filters.append(
            Property.status.in_([PropertyStatus.APPROVED, PropertyStatus.PENDING])
        )
    if owner_id is not None:
        filters.append(Property.owner_id == owner_id)
    if accommodation_type is not None:
        filters.append(Property.accommodation_type == accommodation_type)
    if district:
        filters.append(Property.district.ilike(f"%{district.strip()}%"))
    if town:
        filters.append(Property.town.ilike(f"%{town.strip()}%"))
    if available_only:
        filters.append(Property.is_available.is_(True))
    if min_rent is not None:
        filters.append(Property.monthly_rent >= min_rent)
    if max_rent is not None:
        filters.append(Property.monthly_rent <= max_rent)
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

    total_stmt = select(func.count(Property.id)).where(*filters)
    total = int(db.execute(total_stmt).scalar_one())

    items_stmt = (
        select(Property)
        .options(selectinload(Property.owner), selectinload(Property.images))
        .where(*filters)
        .order_by(Property.created_at.desc(), Property.id.desc())
        .limit(limit)
        .offset(offset)
    )
    items = list(db.execute(items_stmt).scalars().all())
    return items, total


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
