from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.dependencies import get_current_active_user
from app.database.connection import get_db
from app.models.favourite import Favourite
from app.models.property import Property
from app.models.user import User
from app.schemas.engagement import FavouriteIdsResponse, FavouriteResponse
from app.services.property_service import get_property_or_404

router = APIRouter(prefix="/api/v1/favourites", tags=["Favourites"])


@router.get(
    "",
    response_model=list[FavouriteResponse],
    summary="List saved favourite properties for the authenticated user",
)
def list_favourites(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[Favourite]:
    """Return all favourite property listings saved by the current user."""
    stmt = (
        select(Favourite)
        .options(
            selectinload(Favourite.property).selectinload(Property.owner),
            selectinload(Favourite.property).selectinload(Property.images),
        )
        .where(Favourite.user_id == current_user.id)
        .order_by(Favourite.created_at.desc(), Favourite.id.desc())
    )
    return list(db.execute(stmt).scalars().all())


@router.get(
    "/ids",
    response_model=FavouriteIdsResponse,
    summary="List saved favourite property IDs",
)
def list_favourite_ids(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> FavouriteIdsResponse:
    """Return property IDs bookmarked by the current user."""
    ids = list(
        db.execute(
            select(Favourite.property_id).where(Favourite.user_id == current_user.id)
        )
        .scalars()
        .all()
    )
    return FavouriteIdsResponse(property_ids=ids)


@router.post(
    "/{property_id}",
    response_model=FavouriteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a property to favourites",
)
def add_favourite(
    property_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Favourite:
    """Save a property listing to the current user's favourites."""
    get_property_or_404(db, property_id)

    existing = db.execute(
        select(Favourite).where(
            Favourite.user_id == current_user.id,
            Favourite.property_id == property_id,
        )
    ).scalar_one_or_none()

    if existing is None:
        fav = Favourite(user_id=current_user.id, property_id=property_id)
        db.add(fav)
        db.commit()
        target_id = fav.id
    else:
        target_id = existing.id

    stmt = (
        select(Favourite)
        .options(
            selectinload(Favourite.property).selectinload(Property.owner),
            selectinload(Favourite.property).selectinload(Property.images),
        )
        .where(Favourite.id == target_id)
    )
    return db.execute(stmt).scalar_one()


@router.delete(
    "/{property_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a property from favourites",
)
def remove_favourite(
    property_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Response:
    """Remove a property listing from the current user's favourites."""
    existing = db.execute(
        select(Favourite).where(
            Favourite.user_id == current_user.id,
            Favourite.property_id == property_id,
        )
    ).scalar_one_or_none()
    if existing is not None:
        db.delete(existing)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
