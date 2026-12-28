from hmac import compare_digest

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_active_user
from app.core.security import verify_password
from app.database.connection import get_db
from app.models.user import User, UserRole
from app.schemas.user import (
    AdminLoginRequest,
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
)
from app.services.auth_service import (
    authenticate_user,
    build_token_response,
    register_user,
)

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


def _authenticate_non_admin_user(db: Session, email: str, password: str) -> User:
    """Keep regular sign-in endpoints separate from the administrator portal."""
    user = authenticate_user(db, email, password)
    if user.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new customer or property owner account",
)
def register(
    payload: UserRegisterRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Create a new user account and return a JWT access token."""
    user = register_user(db, payload)
    return build_token_response(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate a customer or property owner",
)
def login(
    payload: UserLoginRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate non-administrator users with email and password."""
    user = _authenticate_non_admin_user(db, payload.email, payload.password)
    return build_token_response(user)


@router.post(
    "/admin/login",
    response_model=TokenResponse,
    summary="Authenticate an administrator",
)
def admin_login(
    payload: AdminLoginRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate via configured admin credentials and issue an admin JWT."""
    username = settings.ADMIN_USERNAME.strip()
    password_hash = settings.ADMIN_PASSWORD_HASH.strip()
    if not username or not password_hash:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Administrator login is not configured on the server.",
        )

    username_matches = compare_digest(payload.username, username)
    password_matches = verify_password(payload.password, password_hash)
    if not (username_matches and password_matches):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid administrator credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.execute(
        select(User)
        .where(User.role == UserRole.ADMIN, User.is_active.is_(True))
        .order_by(User.id.asc())
        .limit(1)
    ).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No active administrator account is available.",
        )
    return build_token_response(user)


@router.post(
    "/token",
    response_model=TokenResponse,
    summary="OAuth2 password flow token endpoint",
)
def login_for_access_token(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate via OAuth2 form data (username=email, password) for Swagger/OAuth2 clients."""
    user = _authenticate_non_admin_user(db, form_data.username, form_data.password)
    return build_token_response(user)


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get the currently authenticated user's profile",
)
def get_me(
    current_user: User = Depends(get_current_active_user),
) -> User:
    """Return profile details for the authenticated user."""
    return current_user


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Log out the current user",
)
def logout(
    current_user: User = Depends(get_current_active_user),
) -> dict[str, str]:
    """Acknowledge client-side JWT logout for an authenticated session."""
    return {
        "message": "Logged out successfully.",
        "email": current_user.email,
    }
