"""add_owner_contact_and_interactions

Revision ID: c3d8e16a20f1
Revises: 47bf3a4495f4
Create Date: 2026-12-28 20:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c3d8e16a20f1"
down_revision: Union[str, Sequence[str], None] = "47bf3a4495f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("secondary_phone", sa.String(length=20), nullable=True))
    op.add_column("users", sa.Column("whatsapp_phone", sa.String(length=20), nullable=True))
    contact_method = sa.Enum("call", "secondary_call", "whatsapp", name="contact_method")
    contact_method.create(op.get_bind(), checkfirst=True)
    op.create_table(
        "contact_interactions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("property_id", sa.Integer(), nullable=False),
        sa.Column("visitor_id", sa.Integer(), nullable=True),
        sa.Column("method", contact_method, nullable=False),
        sa.Column("target_phone", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["property_id"],
            ["properties.id"],
            name=op.f("fk_contact_interactions_property_id_properties"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["visitor_id"],
            ["users.id"],
            name=op.f("fk_contact_interactions_visitor_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contact_interactions")),
    )
    op.create_index(
        op.f("ix_contact_interactions_id"),
        "contact_interactions",
        ["id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_contact_interactions_property_id"),
        "contact_interactions",
        ["property_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_contact_interactions_visitor_id"),
        "contact_interactions",
        ["visitor_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_contact_interactions_visitor_id"),
        table_name="contact_interactions",
    )
    op.drop_index(
        op.f("ix_contact_interactions_property_id"),
        table_name="contact_interactions",
    )
    op.drop_index(op.f("ix_contact_interactions_id"), table_name="contact_interactions")
    op.drop_table("contact_interactions")
    sa.Enum(name="contact_method").drop(op.get_bind(), checkfirst=True)
    op.drop_column("users", "whatsapp_phone")
    op.drop_column("users", "secondary_phone")
