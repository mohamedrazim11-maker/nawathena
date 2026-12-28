"""Interactively create the first administrator account."""

from secrets import token_urlsafe
from sys import stderr

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select

from app.core.security import hash_password
from app.database.connection import SessionLocal
from app.models.user import User, UserRole


def main() -> int:
    """Create an admin without storing credentials in source or environment files."""
    try:
        email = str(
            TypeAdapter(EmailStr).validate_python(
                input("Admin profile email (not used to sign in): ")
                .strip()
                .lower()
            )
        )
    except ValidationError:
        print("Enter a valid email address.", file=stderr)
        return 1

    full_name = input("Admin full name [Nawathena Administrator]: ").strip()
    if not full_name:
        full_name = "Nawathena Administrator"
    if len(full_name) < 2 or len(full_name) > 120:
        print("Full name must be between 2 and 120 characters.", file=stderr)
        return 1

    with SessionLocal() as db:
        existing = db.execute(
            select(User.id).where(User.email == email)
        ).scalar_one_or_none()
        if existing is not None:
            print("An account with that email already exists.", file=stderr)
            return 1

        db.add(
            User(
                full_name=full_name,
                email=email,
                hashed_password=hash_password(token_urlsafe(48)),
                role=UserRole.ADMIN,
                is_active=True,
                is_verified=True,
            )
        )
        db.commit()

    print(f"Administrator account created for {email}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
