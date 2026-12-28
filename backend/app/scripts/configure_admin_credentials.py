"""Securely write administrator credentials to the local backend .env file."""

import re
from getpass import getpass
from pathlib import Path
from sys import stderr

from app.core.security import hash_password
from app.utils.validators import validate_password_strength

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"


def _update_env(username: str, password_hash: str) -> None:
    """Update only administrator settings while preserving other local config."""
    lines = ENV_PATH.read_text(encoding="utf-8").splitlines()
    values = {
        "ADMIN_USERNAME": username,
        "ADMIN_PASSWORD_HASH": password_hash,
    }
    written: set[str] = set()
    updated_lines: list[str] = []
    for line in lines:
        key = line.partition("=")[0].strip()
        if key in values:
            if key not in written:
                updated_lines.append(f"{key}={values[key]}")
                written.add(key)
        else:
            updated_lines.append(line)

    for key, value in values.items():
        if key not in written:
            updated_lines.append(f"{key}={value}")

    ENV_PATH.write_text("\n".join(updated_lines) + "\n", encoding="utf-8")


def main() -> int:
    """Prompt for admin credentials and save a password hash to backend/.env."""
    if not ENV_PATH.exists():
        print(
            "backend/.env is missing. Copy .env.example to .env, then retry.",
            file=stderr,
        )
        return 1

    username = input("Admin username [admin]: ").strip() or "admin"
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,120}", username):
        print(
            "Username must be 1-120 letters, digits, dots, underscores, or hyphens.",
            file=stderr,
        )
        return 1

    password = getpass("Admin password (minimum 8 characters, mixed case and a digit): ")
    if password != getpass("Confirm admin password: "):
        print("Passwords do not match.", file=stderr)
        return 1
    try:
        validate_password_strength(password)
    except ValueError as exc:
        print(str(exc), file=stderr)
        return 1

    _update_env(username, hash_password(password))
    print("Administrator credentials saved to backend/.env. Restart the backend.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
