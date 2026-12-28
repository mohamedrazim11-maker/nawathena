from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User, UserRole
from app.schemas.user import (
    AdminUserCreateRequest,
    TokenResponse,
    UserRegisterRequest,
    UserResponse,
)

PUBLIC_REGISTRATION_ROLES = {UserRole.CUSTOMER, UserRole.OWNER}


def get_user_by_email(db: Session, email: str) -> User | None:
    """Fetch a user by normalized lowercase email address."""
    normalized_email = email.strip().lower()
    return db.execute(
        select(User).where(User.email == normalized_email)
    ).scalar_one_or_none()


def register_user(db: Session, payload: UserRegisterRequest) -> User:
    """Register a new customer or property owner account."""
    if payload.role not in PUBLIC_REGISTRATION_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin accounts cannot be created via public registration.",
        )

    if get_user_by_email(db, payload.email) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        secondary_phone=payload.secondary_phone,
        whatsapp_phone=payload.whatsapp_phone,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        is_active=True,
        is_verified=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def create_user_by_admin(db: Session, payload: AdminUserCreateRequest) -> User:
    """Create a user account of any role (customer, owner, or admin)."""
    if get_user_by_email(db, payload.email) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        secondary_phone=payload.secondary_phone,
        whatsapp_phone=payload.whatsapp_phone,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        is_active=payload.is_active,
        is_verified=payload.is_verified,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate_user(db: Session, email: str, password: str) -> User:
    """Verify user credentials and ensure the account is active."""
    user = get_user_by_email(db, email)
    if user is None or not verify_password(password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This user account has been deactivated.",
        )

    return user


def build_token_response(user: User) -> TokenResponse:
    """Issue a JWT access token response for the given user."""
    access_token = create_access_token(
        subject=user.id,
        role=user.role.value,
    )
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserResponse.model_validate(user),
    )
