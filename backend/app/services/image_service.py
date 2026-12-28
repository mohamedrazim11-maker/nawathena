import cloudinary
import cloudinary.uploader
from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.property_image import PropertyImage
from app.models.user import User
from app.services.property_service import (
    ensure_property_ownership,
    get_property_or_404,
)
from app.utils.validators import validate_image_file


def _configure_cloudinary() -> None:
    """Configure Cloudinary SDK credentials or fail with 503 if unconfigured."""
    if not settings.cloudinary_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Cloudinary image storage is not configured. "
                "Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
            ),
        )
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME.strip(),
        api_key=settings.CLOUDINARY_API_KEY.strip(),
        api_secret=settings.CLOUDINARY_API_SECRET.strip(),
        secure=True,
    )


def list_property_images(db: Session, property_id: int) -> list[PropertyImage]:
    """Return ordered images for an existing property listing."""
    get_property_or_404(db, property_id)
    stmt = (
        select(PropertyImage)
        .where(PropertyImage.property_id == property_id)
        .order_by(
            PropertyImage.is_primary.desc(),
            PropertyImage.display_order.asc(),
            PropertyImage.id.asc(),
        )
    )
    return list(db.execute(stmt).scalars().all())


def _get_owned_image(
    db: Session,
    owner: User,
    property_id: int,
    image_id: int,
) -> PropertyImage:
    prop = get_property_or_404(db, property_id)
    ensure_property_ownership(prop, owner)

    image = db.execute(
        select(PropertyImage).where(
            PropertyImage.id == image_id,
            PropertyImage.property_id == property_id,
        )
    ).scalar_one_or_none()
    if image is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Image {image_id} was not found for property {property_id}.",
        )
    return image


async def upload_property_images(
    db: Session,
    owner: User,
    property_id: int,
    files: list[UploadFile],
) -> list[PropertyImage]:
    """Validate and upload one or more images to Cloudinary for an owned property."""
    prop = get_property_or_404(db, property_id)
    ensure_property_ownership(prop, owner)

    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please select at least one image file to upload.",
        )

    existing_images = list_property_images(db, property_id)
    if len(existing_images) + len(files) > settings.MAX_IMAGES_PER_PROPERTY:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"A property can have at most {settings.MAX_IMAGES_PER_PROPERTY} images "
                f"(currently {len(existing_images)})."
            ),
        )

    validated_payloads: list[tuple[str, bytes]] = []
    max_bytes = settings.max_image_size_bytes

    for upload_file in files:
        file_bytes = await upload_file.read()
        try:
            validate_image_file(
                filename=upload_file.filename,
                content_type=upload_file.content_type,
                file_bytes=file_bytes,
                max_size_bytes=max_bytes,
            )
        except ValueError as exc:
            status_code = (
                status.HTTP_413_CONTENT_TOO_LARGE
                if len(file_bytes) > max_bytes
                else status.HTTP_400_BAD_REQUEST
            )
            raise HTTPException(status_code=status_code, detail=str(exc)) from exc
        validated_payloads.append((upload_file.filename or "image", file_bytes))

    _configure_cloudinary()

    uploaded_results: list[dict[str, str]] = []
    target_folder = f"{settings.CLOUDINARY_UPLOAD_FOLDER.strip('/')}/{property_id}"

    try:
        for _filename, file_bytes in validated_payloads:
            result = cloudinary.uploader.upload(
                file_bytes,
                folder=target_folder,
                resource_type="image",
                unique_filename=True,
                overwrite=False,
            )
            secure_url = result.get("secure_url") or result.get("url")
            public_id = result.get("public_id")
            if not secure_url or not public_id:
                raise RuntimeError("Cloudinary upload response missing URL or public_id.")
            uploaded_results.append(
                {"secure_url": str(secure_url), "public_id": str(public_id)}
            )
    except HTTPException:
        raise
    except Exception as exc:
        for uploaded in uploaded_results:
            try:
                cloudinary.uploader.destroy(
                    uploaded["public_id"], resource_type="image", invalidate=True
                )
            except Exception:
                pass
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to upload image(s) to Cloudinary: {exc}",
        ) from exc

    has_primary = any(img.is_primary for img in existing_images)
    next_order = (
        max((img.display_order for img in existing_images), default=-1) + 1
    )

    for index, uploaded in enumerate(uploaded_results):
        is_primary = not has_primary and index == 0
        image = PropertyImage(
            property_id=property_id,
            image_url=uploaded["secure_url"],
            public_id=uploaded["public_id"],
            is_primary=is_primary,
            display_order=next_order + index,
        )
        db.add(image)

    db.commit()
    return list_property_images(db, property_id)


def set_primary_property_image(
    db: Session,
    owner: User,
    property_id: int,
    image_id: int,
) -> list[PropertyImage]:
    """Mark one of the property's images as the primary cover photo."""
    target_image = _get_owned_image(db, owner, property_id, image_id)
    images = list_property_images(db, property_id)

    for img in images:
        img.is_primary = img.id == target_image.id
        db.add(img)

    db.commit()
    return list_property_images(db, property_id)


def reorder_property_images(
    db: Session,
    owner: User,
    property_id: int,
    image_ids: list[int],
) -> list[PropertyImage]:
    """Update display_order for all images belonging to an owned property."""
    prop = get_property_or_404(db, property_id)
    ensure_property_ownership(prop, owner)

    existing_images = list_property_images(db, property_id)
    existing_by_id = {img.id: img for img in existing_images}

    if len(image_ids) != len(existing_by_id) or set(image_ids) != set(existing_by_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="image_ids must include every image belonging to this property exactly once.",
        )

    for position, img_id in enumerate(image_ids):
        existing_by_id[img_id].display_order = position
        db.add(existing_by_id[img_id])

    db.commit()
    return list_property_images(db, property_id)


def delete_property_image(
    db: Session,
    owner: User,
    property_id: int,
    image_id: int,
) -> list[PropertyImage]:
    """Delete an image from Cloudinary (if present) and PostgreSQL."""
    image = _get_owned_image(db, owner, property_id, image_id)
    was_primary = image.is_primary

    if image.public_id and settings.cloudinary_configured:
        _configure_cloudinary()
        try:
            cloudinary.uploader.destroy(
                image.public_id, resource_type="image", invalidate=True
            )
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Failed to delete image from Cloudinary: {exc}",
            ) from exc

    db.delete(image)
    db.flush()

    remaining = list_property_images(db, property_id)
    if was_primary and remaining:
        remaining[0].is_primary = True
    for index, img in enumerate(remaining):
        img.display_order = index
        db.add(img)

    db.commit()
    return list_property_images(db, property_id)


def destroy_cloudinary_assets(public_ids: list[str]) -> None:
    """Best-effort cleanup of Cloudinary assets when deleting an entire property."""
    valid_ids = [pid for pid in public_ids if pid]
    if not valid_ids or not settings.cloudinary_configured:
        return
    try:
        _configure_cloudinary()
        for pid in valid_ids:
            try:
                cloudinary.uploader.destroy(pid, resource_type="image", invalidate=True)
            except Exception:
                pass
    except Exception:
        pass
