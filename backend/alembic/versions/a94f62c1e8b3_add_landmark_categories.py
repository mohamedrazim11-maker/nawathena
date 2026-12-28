"""add_landmark_categories

Revision ID: a94f62c1e8b3
Revises: 8f3524302c0c
Create Date: 2026-12-28 08:31:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a94f62c1e8b3"
down_revision: Union[str, Sequence[str], None] = "8f3524302c0c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add railway_station and bus_terminal values to landmark_category enum."""
    with op.get_context().autocommit_block():
        op.execute(
            "ALTER TYPE landmark_category ADD VALUE IF NOT EXISTS 'railway_station'"
        )
        op.execute(
            "ALTER TYPE landmark_category ADD VALUE IF NOT EXISTS 'bus_terminal'"
        )


def downgrade() -> None:
    """PostgreSQL does not support dropping individual enum values directly."""
    pass
