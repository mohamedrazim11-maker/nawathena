from decimal import Decimal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.dependencies import (
    get_current_active_user,
    get_optional_current_active_user,
    require_owner,
)
from app.database.connection import get_db
from app.models.contact_interaction import ContactInteraction, ContactMethod
from app.models.inquiry import Inquiry, InquiryStatus
from app.models.property import AccommodationType, Property, PropertyStatus
from app.models.report import PropertyReport, ReportStatus
from app.models.user import User
from app.schemas.engagement import (
    ContactInteractionRequest,
    ContactInteractionResponse,
    OwnerDashboardSummary,
    PropertyReportCreateRequest,
    PropertyReportResponse,
)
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
from app.services.subscription_service import get_owner_subscription_summary

router = APIRouter(prefix="/api/v1/properties", tags=["Properties"])


def _whatsapp_phone_digits(phone: str) -> str:
    """Convert Sri Lankan local-format numbers to WhatsApp's international format."""
    digits = "".join(character for character in phone if character.isdigit())
    if phone.startswith("+"):
        return digits
    if digits.startswith("0"):
        return f"94{digits[1:]}"
    return digits


@router.post(
    "/{property_id}/contact",
    response_model=ContactInteractionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Log and start a call or WhatsApp contact with a property owner",
)
def contact_property_owner(
    property_id: int,
    payload: ContactInteractionRequest,
    current_user: User | None = Depends(get_optional_current_active_user),
    db: Session = Depends(get_db),
) -> ContactInteractionResponse:
    """Record the visitor's chosen contact action and return its destination URL."""
    prop = get_property_or_404(db, property_id)
    if current_user is not None and current_user.id == prop.owner_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot contact yourself through your own listing.",
        )

    owner = prop.owner
    if payload.method == ContactMethod.CALL:
        target_phone = owner.phone
    elif payload.method == ContactMethod.SECONDARY_CALL:
        target_phone = owner.secondary_phone
    else:
        target_phone = owner.whatsapp_phone

    if not target_phone:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The owner has not provided that contact method.",
        )

    interaction = ContactInteraction(
        property_id=prop.id,
        visitor_id=current_user.id if current_user else None,
        method=payload.method,
        target_phone=target_phone,
    )
    db.add(interaction)
    db.commit()

    if payload.method == ContactMethod.WHATSAPP:
        message = quote(
            f"Hi, I'm interested in your listing \"{prop.title}\" on Nawathena. "
            "Is it still available?"
        )
        destination = (
            f"https://wa.me/{_whatsapp_phone_digits(target_phone)}?text={message}"
        )
    else:
        destination = f"tel:{target_phone}"

    return ContactInteractionResponse(method=payload.method, url=destination)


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
    "/owner/summary",
    response_model=OwnerDashboardSummary,
    summary="Get complete KPI summary for the authenticated property owner",
)
def read_owner_dashboard_summary(
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> OwnerDashboardSummary:
    """Aggregate property counts, inquiry counts, and subscription statuses for the owner."""
    owner_props = list(
        db.execute(select(Property).where(Property.owner_id == current_owner.id))
        .scalars()
        .all()
    )
    total_properties = len(owner_props)
    active_properties = sum(
        1
        for p in owner_props
        if p.is_available and p.status == PropertyStatus.APPROVED
    )
    pending_approval_properties = sum(
        1 for p in owner_props if p.status == PropertyStatus.PENDING
    )
    unavailable_properties = sum(1 for p in owner_props if not p.is_available)

    total_inquiries = int(
        db.execute(
            select(func.count(Inquiry.id))
            .join(Property, Inquiry.property_id == Property.id)
            .where(Property.owner_id == current_owner.id)
        ).scalar_one()
    )
    unread_inquiries = int(
        db.execute(
            select(func.count(Inquiry.id))
            .join(Property, Inquiry.property_id == Property.id)
            .where(
                Property.owner_id == current_owner.id,
                Inquiry.status == InquiryStatus.NEW,
            )
        ).scalar_one()
    )
    sub_summary = get_owner_subscription_summary(db, current_owner.id)

    return OwnerDashboardSummary(
        total_properties=total_properties,
        active_properties=active_properties,
        pending_approval_properties=pending_approval_properties,
        unavailable_properties=unavailable_properties,
        total_inquiries=total_inquiries,
        unread_inquiries=unread_inquiries,
        subscription_summary=sub_summary,
    )


@router.post(
    "/{property_id}/report",
    response_model=PropertyReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Report a property listing for administrator review",
)
def report_property(
    property_id: int,
    payload: PropertyReportCreateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> PropertyReport:
    """Allow an authenticated user to flag a property listing."""
    get_property_or_404(db, property_id)
    report = PropertyReport(
        property_id=property_id,
        reporter_id=current_user.id,
        reason=payload.reason,
        details=payload.details,
        status=ReportStatus.OPEN,
    )
    db.add(report)
    db.commit()

    stmt = (
        select(PropertyReport)
        .options(
            selectinload(PropertyReport.property),
            selectinload(PropertyReport.reporter),
        )
        .where(PropertyReport.id == report.id)
    )
    return db.execute(stmt).scalar_one()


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
    "/owner/summary",
    response_model=OwnerDashboardSummary,
    summary="Get complete KPI summary for the authenticated property owner",
)
def read_owner_dashboard_summary(
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> OwnerDashboardSummary:
    """Aggregate property counts, inquiry counts, and subscription statuses for the owner."""
    owner_props = list(
        db.execute(select(Property).where(Property.owner_id == current_owner.id))
        .scalars()
        .all()
    )
    total_properties = len(owner_props)
    active_properties = sum(
        1
        for p in owner_props
        if p.is_available and p.status == PropertyStatus.APPROVED
    )
    pending_approval_properties = sum(
        1 for p in owner_props if p.status == PropertyStatus.PENDING
    )
    unavailable_properties = sum(1 for p in owner_props if not p.is_available)

    total_inquiries = int(
        db.execute(
            select(func.count(Inquiry.id))
            .join(Property, Inquiry.property_id == Property.id)
            .where(Property.owner_id == current_owner.id)
        ).scalar_one()
    )
    unread_inquiries = int(
        db.execute(
            select(func.count(Inquiry.id))
            .join(Property, Inquiry.property_id == Property.id)
            .where(
                Property.owner_id == current_owner.id,
                Inquiry.status == InquiryStatus.NEW,
            )
        ).scalar_one()
    )
    sub_summary = get_owner_subscription_summary(db, current_owner.id)

    return OwnerDashboardSummary(
        total_properties=total_properties,
        active_properties=active_properties,
        pending_approval_properties=pending_approval_properties,
        unavailable_properties=unavailable_properties,
        total_inquiries=total_inquiries,
        unread_inquiries=unread_inquiries,
        subscription_summary=sub_summary,
    )


@router.post(
    "/{property_id}/report",
    response_model=PropertyReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Report a property listing for administrator review",
)
def report_property(
    property_id: int,
    payload: PropertyReportCreateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> PropertyReport:
    """Allow an authenticated user to flag a property listing."""
    get_property_or_404(db, property_id)
    report = PropertyReport(
        property_id=property_id,
        reporter_id=current_user.id,
        reason=payload.reason,
        details=payload.details,
        status=ReportStatus.OPEN,
    )
    db.add(report)
    db.commit()

    stmt = (
        select(PropertyReport)
        .options(
            selectinload(PropertyReport.property),
            selectinload(PropertyReport.reporter),
        )
        .where(PropertyReport.id == report.id)
    )
    return db.execute(stmt).scalar_one()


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
