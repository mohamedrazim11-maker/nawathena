import enum
from decimal import Decimal
from typing import TYPE_CHECKING

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    Boolean,
    Enum as SAEnum,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.favourite import Favourite
    from app.models.inquiry import Inquiry
    from app.models.property_image import PropertyImage
    from app.models.subscription import Subscription
    from app.models.user import User


class AccommodationType(str, enum.Enum):
    """Supported accommodation listing categories."""

    STUDENT_BOARDING = "student_boarding"
    WORKING_BOARDING = "working_boarding"
    PRIVATE_ROOM = "private_room"
    SHARED_ROOM = "shared_room"
    ANNEX = "annex"
    APARTMENT = "apartment"
    HOUSE = "house"
    HOSTEL = "hostel"
    GUEST_HOUSE = "guest_house"
    SHORT_TERM = "short_term"


class PropertyStatus(str, enum.Enum):
    """Moderation status for property listings."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    ARCHIVED = "archived"


class Property(Base, TimestampMixin):
    """Accommodation property listing with PostGIS geospatial coordinates."""

    __tablename__ = "properties"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    owner_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    accommodation_type: Mapped[AccommodationType] = mapped_column(
        SAEnum(
            AccommodationType,
            name="accommodation_type",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        index=True,
    )
    monthly_rent: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, index=True
    )
    security_deposit: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    district: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    town: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    address: Mapped[str] = mapped_column(String(255), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    location: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=False,
    )
    facilities: Mapped[list[str]] = mapped_column(
        JSONB,
        default=list,
        server_default=text("'[]'::jsonb"),
        nullable=False,
    )
    max_occupants: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_available: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False, index=True
    )
    status: Mapped[PropertyStatus] = mapped_column(
        SAEnum(
            PropertyStatus,
            name="property_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        default=PropertyStatus.PENDING,
        server_default=PropertyStatus.PENDING.value,
        nullable=False,
        index=True,
    )

    owner: Mapped["User"] = relationship(back_populates="properties")
    images: Mapped[list["PropertyImage"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
        order_by="PropertyImage.display_order",
    )
    favourites: Mapped[list["Favourite"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )
    inquiries: Mapped[list["Inquiry"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )
    subscriptions: Mapped[list["Subscription"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )
