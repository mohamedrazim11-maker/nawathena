from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import (
    get_current_active_user,
    require_customer,
    require_owner_or_admin,
)
from app.database.connection import get_db
from app.models.user import User
from app.schemas.engagement import UserProfileUpdateRequest
from app.schemas.user import UserResponse

router = APIRouter(prefix="/api/v1/users", tags=["Users"])


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get authenticated user profile",
)
def read_current_user(
    current_user: User = Depends(get_current_active_user),
) -> User:
    """Return the authenticated user's account details."""
    return current_user


@router.patch(
    "/me",
    response_model=UserResponse,
    summary="Update authenticated user's profile details",
)
def update_current_user(
    payload: UserProfileUpdateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> User:
    """Allow any authenticated user to update their name and contact numbers."""
    update_data = payload.model_dump(exclude_unset=True)
    effective_phone = update_data.get("phone", current_user.phone)
    if current_user.role.value == "owner" and not effective_phone:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Property owners must provide a mobile number.",
        )
    for field_name, value in update_data.items():
        setattr(current_user, field_name, value)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.get(
    "/customer-portal",
    summary="Customer role access check",
)
def customer_portal_access(
    current_user: User = Depends(require_customer),
) -> dict[str, str]:
    """Verify customer role access."""
    return {
        "message": f"Welcome to the customer portal, {current_user.full_name}.",
        "role": current_user.role.value,
    }


@router.get(
    "/owner-portal",
    summary="Property owner or admin role access check",
)
def owner_portal_access(
    current_user: User = Depends(require_owner_or_admin),
) -> dict[str, str]:
    """Verify property owner (or admin) role access."""
    return {
        "message": f"Welcome to the property owner portal, {current_user.full_name}.",
        "role": current_user.role.value,
    }
