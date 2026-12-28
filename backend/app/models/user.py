import enum
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Enum as SAEnum, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.favourite import Favourite
    from app.models.inquiry import Inquiry
    from app.models.property import Property
    from app.models.subscription import Subscription


class UserRole(str, enum.Enum):
    """Supported user account roles."""

    CUSTOMER = "customer"
    OWNER = "owner"
    ADMIN = "admin"


class User(Base, TimestampMixin):
    """Registered platform user (accommodation seeker, owner, or admin)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    secondary_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    whatsapp_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        SAEnum(
            UserRole,
            name="user_role",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        default=UserRole.CUSTOMER,
        server_default=UserRole.CUSTOMER.value,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )
    is_verified: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )

    properties: Mapped[list["Property"]] = relationship(
        back_populates="owner",
        cascade="all, delete-orphan",
    )
    favourites: Mapped[list["Favourite"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    inquiries: Mapped[list["Inquiry"]] = relationship(
        back_populates="sender",
    )
    subscriptions: Mapped[list["Subscription"]] = relationship(
        back_populates="owner",
        cascade="all, delete-orphan",
    )

    @property
    def has_mobile_number(self) -> bool:
        return bool(self.phone)

    @property
    def has_secondary_number(self) -> bool:
        return bool(self.secondary_phone)

    @property
    def has_whatsapp_number(self) -> bool:
        return bool(self.whatsapp_phone)
