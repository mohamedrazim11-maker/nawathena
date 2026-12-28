from collections.abc import Sequence

from fastapi import HTTPException, status
from geoalchemy2 import Geography
from geoalchemy2.elements import WKTElement
from geoalchemy2.functions import ST_Distance, ST_MakePoint, ST_SetSRID
from sqlalchemy import cast, func, or_, select
from sqlalchemy.orm import Session

from app.models.landmark import Landmark, LandmarkCategory
from app.schemas.landmark import DistanceComparisonResponse, LandmarkCreateRequest
from app.utils.distance import fetch_osrm_route

ALLOWED_RADIUS_KM: tuple[int, ...] = (1, 3, 5, 10)

DEFAULT_SRI_LANKA_LANDMARKS: list[dict] = [
    # Universities
    {
        "name": "University of Colombo",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Colombo",
        "town": "Colombo 07",
        "latitude": 6.9000,
        "longitude": 79.8588,
    },
    {
        "name": "University of Moratuwa",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Colombo",
        "town": "Moratuwa",
        "latitude": 6.7951,
        "longitude": 79.9009,
    },
    {
        "name": "University of Sri Jayewardenepura",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Colombo",
        "town": "Nugegoda",
        "latitude": 6.8528,
        "longitude": 79.9036,
    },
    {
        "name": "University of Kelaniya",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Gampaha",
        "town": "Kelaniya",
        "latitude": 6.9739,
        "longitude": 79.9154,
    },
    {
        "name": "University of Peradeniya",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Kandy",
        "town": "Peradeniya",
        "latitude": 7.2546,
        "longitude": 80.5973,
    },
    {
        "name": "University of Ruhuna",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Matara",
        "town": "Matara",
        "latitude": 5.9381,
        "longitude": 80.5761,
    },
    {
        "name": "University of Jaffna",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Jaffna",
        "town": "Jaffna",
        "latitude": 9.6849,
        "longitude": 80.0216,
    },
    {
        "name": "SLIIT Malabe Campus",
        "category": LandmarkCategory.UNIVERSITY,
        "district": "Colombo",
        "town": "Malabe",
        "latitude": 6.9147,
        "longitude": 79.9729,
    },
    # Hospitals
    {
        "name": "National Hospital of Sri Lanka",
        "category": LandmarkCategory.HOSPITAL,
        "district": "Colombo",
        "town": "Colombo 10",
        "latitude": 6.9188,
        "longitude": 79.8687,
    },
    {
        "name": "Colombo South Teaching Hospital (Kalubowila)",
        "category": LandmarkCategory.HOSPITAL,
        "district": "Colombo",
        "town": "Dehiwala",
        "latitude": 6.8669,
        "longitude": 79.8772,
    },
    {
        "name": "Teaching Hospital Peradeniya",
        "category": LandmarkCategory.HOSPITAL,
        "district": "Kandy",
        "town": "Peradeniya",
        "latitude": 7.2606,
        "longitude": 80.5994,
    },
    {
        "name": "Teaching Hospital Karapitiya",
        "category": LandmarkCategory.HOSPITAL,
        "district": "Galle",
        "town": "Galle",
        "latitude": 6.0668,
        "longitude": 80.2266,
    },
    # Workplaces & Business Districts
    {
        "name": "World Trade Center Colombo",
        "category": LandmarkCategory.WORKPLACE,
        "district": "Colombo",
        "town": "Colombo 01",
        "latitude": 6.9327,
        "longitude": 79.8438,
    },
    {
        "name": "Orion City IT Park",
        "category": LandmarkCategory.WORKPLACE,
        "district": "Colombo",
        "town": "Colombo 09",
        "latitude": 6.9403,
        "longitude": 79.8805,
    },
    {
        "name": "Trace Expert City",
        "category": LandmarkCategory.WORKPLACE,
        "district": "Colombo",
        "town": "Colombo 10",
        "latitude": 6.9296,
        "longitude": 79.8645,
    },
    {
        "name": "Katunayake Export Processing Zone",
        "category": LandmarkCategory.WORKPLACE,
        "district": "Gampaha",
        "town": "Katunayake",
        "latitude": 7.1695,
        "longitude": 79.8842,
    },
    # Railway Stations
    {
        "name": "Colombo Fort Railway Station",
        "category": LandmarkCategory.RAILWAY_STATION,
        "district": "Colombo",
        "town": "Colombo 01",
        "latitude": 6.9337,
        "longitude": 79.8501,
    },
    {
        "name": "Maradana Railway Station",
        "category": LandmarkCategory.RAILWAY_STATION,
        "district": "Colombo",
        "town": "Colombo 10",
        "latitude": 6.9293,
        "longitude": 79.8660,
    },
    {
        "name": "Mount Lavinia Railway Station",
        "category": LandmarkCategory.RAILWAY_STATION,
        "district": "Colombo",
        "town": "Mount Lavinia",
        "latitude": 6.8322,
        "longitude": 79.8622,
    },
    {
        "name": "Kandy Railway Station",
        "category": LandmarkCategory.RAILWAY_STATION,
        "district": "Kandy",
        "town": "Kandy",
        "latitude": 7.2896,
        "longitude": 80.6321,
    },
    {
        "name": "Galle Railway Station",
        "category": LandmarkCategory.RAILWAY_STATION,
        "district": "Galle",
        "town": "Galle",
        "latitude": 6.0338,
        "longitude": 80.2149,
    },
    # Bus Terminals
    {
        "name": "Pettah Central Bus Stand",
        "category": LandmarkCategory.BUS_TERMINAL,
        "district": "Colombo",
        "town": "Colombo 11",
        "latitude": 6.9355,
        "longitude": 79.8539,
    },
    {
        "name": "Maharagama Central Bus Stand",
        "category": LandmarkCategory.BUS_TERMINAL,
        "district": "Colombo",
        "town": "Maharagama",
        "latitude": 6.8473,
        "longitude": 79.9265,
    },
    {
        "name": "Kandy Goods Shed Bus Terminal",
        "category": LandmarkCategory.BUS_TERMINAL,
        "district": "Kandy",
        "town": "Kandy",
        "latitude": 7.2889,
        "longitude": 80.6329,
    },
    {
        "name": "Galle Central Bus Stand",
        "category": LandmarkCategory.BUS_TERMINAL,
        "district": "Galle",
        "town": "Galle",
        "latitude": 6.0354,
        "longitude": 80.2163,
    },
    # Other Landmarks
    {
        "name": "Galle Face Green",
        "category": LandmarkCategory.OTHER,
        "district": "Colombo",
        "town": "Colombo 03",
        "latitude": 6.9242,
        "longitude": 79.8449,
    },
    {
        "name": "Independence Square",
        "category": LandmarkCategory.OTHER,
        "district": "Colombo",
        "town": "Colombo 07",
        "latitude": 6.9036,
        "longitude": 79.8673,
    },
    {
        "name": "Temple of the Sacred Tooth Relic",
        "category": LandmarkCategory.OTHER,
        "district": "Kandy",
        "town": "Kandy",
        "latitude": 7.2936,
        "longitude": 80.6413,
    },
]


def _make_point(longitude: float, latitude: float) -> WKTElement:
    return WKTElement(f"POINT({longitude} {latitude})", srid=4326)


def validate_radius_km(radius_km: int | float | None) -> float | None:
    """Validate that proximity radius matches supported 1, 3, 5, or 10 km options."""
    if radius_km is None:
        return None
    numeric = float(radius_km)
    if numeric not in ALLOWED_RADIUS_KM:
        allowed_str = ", ".join(str(r) for r in ALLOWED_RADIUS_KM)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Radius must be one of {allowed_str} km.",
        )
    return numeric


def ensure_default_landmarks(db: Session) -> None:
    """Seed representative Sri Lankan landmarks once if the landmarks table is empty."""
    existing_count = int(db.execute(select(func.count(Landmark.id))).scalar_one())
    if existing_count > 0:
        return

    for item in DEFAULT_SRI_LANKA_LANDMARKS:
        db.add(
            Landmark(
                name=item["name"],
                category=item["category"],
                district=item["district"],
                town=item["town"],
                latitude=item["latitude"],
                longitude=item["longitude"],
                location=_make_point(item["longitude"], item["latitude"]),
            )
        )
    db.commit()


def get_landmark_or_404(db: Session, landmark_id: int) -> Landmark:
    """Fetch a landmark by ID or raise 404."""
    landmark = db.execute(
        select(Landmark).where(Landmark.id == landmark_id)
    ).scalar_one_or_none()
    if landmark is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Landmark with ID {landmark_id} was not found.",
        )
    return landmark


def list_landmarks(
    db: Session,
    *,
    categories: Sequence[LandmarkCategory] | None = None,
    district: str | None = None,
    query_text: str | None = None,
    seed_if_empty: bool = True,
) -> list[Landmark]:
    """List Sri Lankan landmarks filtered by category, district, or keyword."""
    if seed_if_empty:
        ensure_default_landmarks(db)

    filters = []
    if categories:
        cat_list = list(categories)
        if len(cat_list) == 1:
            filters.append(Landmark.category == cat_list[0])
        else:
            filters.append(Landmark.category.in_(cat_list))

    if district and district.strip():
        filters.append(Landmark.district.ilike(f"%{district.strip()}%"))

    if query_text and query_text.strip():
        pattern = f"%{query_text.strip()}%"
        filters.append(
            or_(
                Landmark.name.ilike(pattern),
                Landmark.town.ilike(pattern),
                Landmark.district.ilike(pattern),
            )
        )

    stmt = (
        select(Landmark)
        .where(*filters)
        .order_by(Landmark.category.asc(), Landmark.name.asc())
    )
    return list(db.execute(stmt).scalars().all())


def create_landmark(db: Session, payload: LandmarkCreateRequest) -> Landmark:
    """Persist a new geolocated landmark."""
    landmark = Landmark(
        name=payload.name,
        category=payload.category,
        district=payload.district,
        town=payload.town,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location=_make_point(payload.longitude, payload.latitude),
    )
    db.add(landmark)
    db.commit()
    db.refresh(landmark)
    return landmark


def compute_distance_comparison(
    db: Session,
    *,
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    profile: str = "driving",
) -> DistanceComparisonResponse:
    """Compute PostGIS geodesic straight-line distance and OSRM actual route distance."""
    origin_point = cast(ST_SetSRID(ST_MakePoint(origin_lon, origin_lat), 4326), Geography)
    dest_point = cast(ST_SetSRID(ST_MakePoint(dest_lon, dest_lat), 4326), Geography)
    meters = db.execute(select(ST_Distance(origin_point, dest_point))).scalar_one()
    straight_line_km = round(float(meters) / 1000.0, 3)

    route_info = fetch_osrm_route(
        origin_lat,
        origin_lon,
        dest_lat,
        dest_lon,
        profile=profile,
    )

    return DistanceComparisonResponse(
        origin_latitude=origin_lat,
        origin_longitude=origin_lon,
        destination_latitude=dest_lat,
        destination_longitude=dest_lon,
        straight_line_distance_km=straight_line_km,
        straight_line_coordinates=[
            [origin_lat, origin_lon],
            [dest_lat, dest_lon],
        ],
        **route_info,
    )
