from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.dependencies import get_current_active_user, require_owner
from app.database.connection import get_db
from app.models.inquiry import Inquiry, InquiryStatus
from app.models.property import Property
from app.models.user import User
from app.schemas.engagement import (
    InquiryCreateRequest,
    InquiryResponse,
    InquiryStatusUpdateRequest,
)
from app.services.property_service import get_property_or_404

router = APIRouter(prefix="/api/v1/inquiries", tags=["Inquiries"])


@router.post(
    "",
    response_model=InquiryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send an inquiry to a property owner",
)
def create_inquiry(
    payload: InquiryCreateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Inquiry:
    """Submit a customer inquiry for a property listing."""
    prop = get_property_or_404(db, payload.property_id)
    if prop.owner_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot send an inquiry to your own property listing.",
        )

    sender_name = (payload.sender_name or current_user.full_name).strip()
    sender_email = str(payload.sender_email or current_user.email).strip().lower()
    sender_phone = payload.sender_phone or current_user.phone
    if not sender_phone:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please provide a contact phone number so the owner can reach you.",
        )

    inquiry = Inquiry(
        property_id=prop.id,
        sender_id=current_user.id,
        sender_name=sender_name,
        sender_email=sender_email,
        sender_phone=sender_phone,
        message=payload.message,
        status=InquiryStatus.NEW,
    )
    db.add(inquiry)
    db.commit()

    stmt = (
        select(Inquiry)
        .options(selectinload(Inquiry.property))
        .where(Inquiry.id == inquiry.id)
    )
    return db.execute(stmt).scalar_one()


@router.get(
    "/mine",
    response_model=list[InquiryResponse],
    summary="View the authenticated customer's sent inquiry history",
)
def list_my_inquiries(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[Inquiry]:
    """Return inquiries sent by the currently authenticated user only."""
    stmt = (
        select(Inquiry)
        .options(selectinload(Inquiry.property))
        .where(Inquiry.sender_id == current_user.id)
        .order_by(Inquiry.created_at.desc(), Inquiry.id.desc())
    )
    return list(db.execute(stmt).scalars().all())


@router.get(
    "/received",
    response_model=list[InquiryResponse],
    summary="View inquiries received by the authenticated property owner",
)
def list_received_inquiries(
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> list[Inquiry]:
    """Return inquiries for properties owned by the authenticated property owner."""
    stmt = (
        select(Inquiry)
        .join(Property, Inquiry.property_id == Property.id)
        .options(selectinload(Inquiry.property))
        .where(Property.owner_id == current_owner.id)
        .order_by(Inquiry.created_at.desc(), Inquiry.id.desc())
    )
    return list(db.execute(stmt).scalars().all())


@router.patch(
    "/{inquiry_id}/status",
    response_model=InquiryResponse,
    summary="Update status of a received inquiry (Owner only)",
)
def update_inquiry_status(
    inquiry_id: int,
    payload: InquiryStatusUpdateRequest,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> Inquiry:
    """Allow the property owner to mark an inquiry as read, replied, or archived."""
    inquiry = db.execute(
        select(Inquiry)
        .options(selectinload(Inquiry.property))
        .where(Inquiry.id == inquiry_id)
    ).scalar_one_or_none()

    if inquiry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Inquiry {inquiry_id} was not found.",
        )

    if inquiry.property.owner_id != current_owner.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage inquiries for your own property listings.",
        )

    inquiry.status = payload.status
    db.add(inquiry)
    db.commit()
    db.refresh(inquiry)
    return inquiry
