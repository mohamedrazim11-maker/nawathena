import enum

from sqlalchemy import Enum as SAEnum, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin


class ContactMethod(str, enum.Enum):
    """Contact action initiated through a property listing."""

    CALL = "call"
    SECONDARY_CALL = "secondary_call"
    WHATSAPP = "whatsapp"


class ContactInteraction(Base, TimestampMixin):
    """A visitor's request to call or message a property owner."""

    __tablename__ = "contact_interactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    property_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    visitor_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    method: Mapped[ContactMethod] = mapped_column(
        SAEnum(
            ContactMethod,
            name="contact_method",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
    )
    target_phone: Mapped[str] = mapped_column(String(20), nullable=False)
