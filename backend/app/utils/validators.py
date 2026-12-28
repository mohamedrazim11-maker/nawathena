import io
import os
import re

from PIL import Image, UnidentifiedImageError

PHONE_PATTERN = re.compile(r"^\+?[0-9]{9,15}$")

ALLOWED_IMAGE_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
}
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}


def validate_password_strength(password: str) -> str:
    """Validate password complexity and bcrypt byte-length limits."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(password.encode("utf-8")) > 72:
        raise ValueError("Password must not exceed 72 bytes.")
    if not any(ch.isupper() for ch in password):
        raise ValueError("Password must include at least one uppercase letter.")
    if not any(ch.islower() for ch in password):
        raise ValueError("Password must include at least one lowercase letter.")
    if not any(ch.isdigit() for ch in password):
        raise ValueError("Password must include at least one digit.")
    return password


def normalize_phone_number(phone: str | None) -> str | None:
    """Strip whitespace/hyphens and validate phone format when provided."""
    if phone is None:
        return None
    cleaned = re.sub(r"[\s\-()]+", "", phone.strip())
    if not cleaned:
        return None
    if not PHONE_PATTERN.match(cleaned):
        raise ValueError(
            "Phone number must contain 9 to 15 digits and may start with '+'."
        )
    return cleaned


def validate_image_file(
    *,
    filename: str | None,
    content_type: str | None,
    file_bytes: bytes,
    max_size_bytes: int,
) -> None:
    """Validate uploaded image filename, MIME type, size, and binary signature."""
    display_name = filename or "uploaded file"
    ext = os.path.splitext(display_name)[1].lower()

    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise ValueError(
            f"Unsupported file type for '{display_name}'. Allowed formats: JPG, JPEG, PNG, WEBP."
        )

    normalized_ct = (content_type or "").split(";")[0].strip().lower()
    if normalized_ct not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise ValueError(
            f"Invalid content type '{content_type}' for '{display_name}'. Allowed types: JPEG, PNG, WEBP."
        )

    if not file_bytes:
        raise ValueError(f"File '{display_name}' is empty.")

    if len(file_bytes) > max_size_bytes:
        max_mb = max_size_bytes / (1024 * 1024)
        raise ValueError(
            f"File '{display_name}' exceeds the maximum allowed size of {max_mb:g} MB."
        )

    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            img.verify()
            if (img.format or "").upper() not in ALLOWED_PIL_FORMATS:
                raise ValueError(
                    f"File '{display_name}' is not a valid JPEG, PNG, or WEBP image."
                )
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        if isinstance(exc, ValueError) and str(exc).startswith("File '"):
            raise
        raise ValueError(
            f"File '{display_name}' is corrupted or not a valid image."
        ) from exc
