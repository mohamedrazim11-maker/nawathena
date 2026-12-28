import enum

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import Enum as SAEnum, Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin


class LandmarkCategory(str, enum.Enum):
    """Categories for nearby reference landmarks across Sri Lanka."""

    UNIVERSITY = "university"
    SCHOOL = "school"
    HOSPITAL = "hospital"
    WORKPLACE = "workplace"
    RAILWAY_STATION = "railway_station"
    BUS_TERMINAL = "bus_terminal"
    TRANSPORT_HUB = "transport_hub"
    OTHER = "other"


class Landmark(Base, TimestampMixin):
    """Geolocated landmark for proximity-based accommodation search."""

    __tablename__ = "landmarks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    category: Mapped[LandmarkCategory] = mapped_column(
        SAEnum(
            LandmarkCategory,
            name="landmark_category",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        index=True,
    )
    district: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    town: Mapped[str | None] = mapped_column(String(100), nullable=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    location: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=False,
    )
