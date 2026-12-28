from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.user import User
from app.schemas.user import AdminUserCreateRequest, UserResponse
from app.services.auth_service import create_user_by_admin

router = APIRouter(prefix="/api/v1/admin", tags=["Admin"])


@router.get(
    "/overview",
    summary="Administrator role verification endpoint",
)
def admin_overview(
    current_admin: User = Depends(require_admin),
) -> dict[str, str]:
    """Verify administrator role access."""
    return {
        "message": f"Admin console ready for {current_admin.full_name}.",
        "role": current_admin.role.value,
    }


@router.get(
    "/users",
    response_model=list[UserResponse],
    summary="List platform users (Admin only)",
)
def list_users(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[User]:
    """Return all registered users ordered by newest first."""
    return list(db.execute(select(User).order_by(User.id.desc())).scalars().all())


@router.post(
    "/users",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a user with any role (Admin only)",
)
def admin_create_user(
    payload: AdminUserCreateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> User:
    """Allow an administrator to provision a customer, owner, or admin account."""
    return create_user_by_admin(db, payload)
