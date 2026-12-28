from fastapi import APIRouter, Depends

from app.core.dependencies import (
    get_current_active_user,
    require_customer,
    require_owner_or_admin,
)
from app.models.user import User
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
