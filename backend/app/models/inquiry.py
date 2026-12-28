import enum
from typing import TYPE_CHECKING

from sqlalchemy import Enum as SAEnum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.property import Property
    from app.models.user import User


class InquiryStatus(str, enum.Enum):
    """Lifecycle status of a customer inquiry to a property owner."""

    NEW = "new"
    READ = "read"
    REPLIED = "replied"
    ARCHIVED = "archived"


class Inquiry(Base, TimestampMixin):
    """Customer inquiry submitted for a property listing."""

    __tablename__ = "inquiries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    property_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sender_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    sender_name: Mapped[str] = mapped_column(String(120), nullable=False)
    sender_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    sender_phone: Mapped[str] = mapped_column(String(20), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[InquiryStatus] = mapped_column(
        SAEnum(
            InquiryStatus,
            name="inquiry_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        default=InquiryStatus.NEW,
        server_default=InquiryStatus.NEW.value,
        nullable=False,
    )

    property: Mapped["Property"] = relationship(back_populates="inquiries")
    sender: Mapped["User | None"] = relationship(back_populates="inquiries")
