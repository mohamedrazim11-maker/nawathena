from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_active_user
from app.database.connection import get_db
from app.models.user import User
from app.schemas.user import TokenResponse, UserLoginRequest, UserRegisterRequest, UserResponse
from app.services.auth_service import (
    authenticate_user,
    build_token_response,
    register_user,
)

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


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
    summary="Authenticate user with email and password",
)
def login(
    payload: UserLoginRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate a customer, property owner, or admin using JSON credentials."""
    user = authenticate_user(db, payload.email, payload.password)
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
    user = authenticate_user(db, form_data.username, form_data.password)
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
