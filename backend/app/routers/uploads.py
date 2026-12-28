from fastapi import APIRouter, Depends, File, UploadFile, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_owner
from app.database.connection import get_db
from app.models.user import User
from app.schemas.property import (
    PropertyImageReorderRequest,
    PropertyImageResponse,
    PropertyImagesResponse,
)
from app.services.image_service import (
    delete_property_image,
    list_property_images,
    reorder_property_images,
    set_primary_property_image,
    upload_property_images,
)

router = APIRouter(
    prefix="/api/v1/properties/{property_id}/images",
    tags=["Property Images"],
)


def _to_response(property_id: int, images: list) -> PropertyImagesResponse:
    return PropertyImagesResponse(
        property_id=property_id,
        images=[PropertyImageResponse.model_validate(img) for img in images],
    )


@router.get(
    "",
    response_model=PropertyImagesResponse,
    summary="List all photos for a property listing",
)
def get_property_images(
    property_id: int,
    db: Session = Depends(get_db),
) -> PropertyImagesResponse:
    """Return ordered property images."""
    images = list_property_images(db, property_id)
    return _to_response(property_id, images)


@router.post(
    "",
    response_model=PropertyImagesResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload one or more photos for an owned property listing",
)
async def upload_images(
    property_id: int,
    files: list[UploadFile] = File(...),
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyImagesResponse:
    """Validate and upload multiple property photos to Cloudinary."""
    images = await upload_property_images(db, current_owner, property_id, files)
    return _to_response(property_id, images)


@router.patch(
    "/{image_id}/primary",
    response_model=PropertyImagesResponse,
    summary="Set a property photo as the primary cover image",
)
def make_primary_image(
    property_id: int,
    image_id: int,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyImagesResponse:
    """Promote the specified image to primary cover photo (Owner only)."""
    images = set_primary_property_image(db, current_owner, property_id, image_id)
    return _to_response(property_id, images)


@router.put(
    "/reorder",
    response_model=PropertyImagesResponse,
    summary="Reorder existing property photos",
)
def reorder_images(
    property_id: int,
    payload: PropertyImageReorderRequest,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyImagesResponse:
    """Persist display order for an owned property's photos."""
    images = reorder_property_images(
        db,
        current_owner,
        property_id,
        payload.image_ids,
    )
    return _to_response(property_id, images)


@router.delete(
    "/{image_id}",
    response_model=PropertyImagesResponse,
    summary="Remove a photo from an owned property listing",
)
def remove_image(
    property_id: int,
    image_id: int,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> PropertyImagesResponse:
    """Delete an image from Cloudinary and PostgreSQL (Owner only)."""
    images = delete_property_image(db, current_owner, property_id, image_id)
    return _to_response(property_id, images)
