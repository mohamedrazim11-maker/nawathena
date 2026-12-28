import re

PHONE_PATTERN = re.compile(r"^\+?[0-9]{9,15}$")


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
