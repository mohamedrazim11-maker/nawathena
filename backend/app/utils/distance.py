import math
from typing import Any

import requests

EARTH_RADIUS_KM = 6371.0088
OSRM_BASE_URL = "https://router.project-osrm.org/route/v1"


def haversine_distance_km(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
) -> float:
    """Calculate straight-line great-circle distance in kilometers."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(EARTH_RADIUS_KM * c, 3)


def fetch_osrm_route(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    *,
    profile: str = "driving",
    timeout_seconds: float = 5.0,
) -> dict[str, Any]:
    """Fetch actual road/walking route distance and geometry from OSRM (OpenStreetMap).

    Falls back gracefully with route_available=False if the external OSRM service
    is unreachable or returns no route.
    """
    allowed_profiles = {"driving", "foot", "walking", "bike", "cycling"}
    normalized_profile = profile.lower().strip()
    if normalized_profile not in allowed_profiles:
        normalized_profile = "driving"
    if normalized_profile == "walking":
        normalized_profile = "foot"
    elif normalized_profile == "cycling":
        normalized_profile = "bike"

    url = (
        f"{OSRM_BASE_URL}/{normalized_profile}/"
        f"{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
    )
    params = {
        "overview": "full",
        "geometries": "geojson",
    }

    try:
        response = requests.get(url, params=params, timeout=timeout_seconds)
        response.raise_for_status()
        payload = response.json()
        routes = payload.get("routes") or []
        if not routes:
            return {
                "route_available": False,
                "route_distance_km": None,
                "route_duration_minutes": None,
                "route_coordinates": [],
                "route_provider": "osrm",
                "profile": normalized_profile,
                "message": "No drivable/walkable route found between these coordinates.",
            }

        best_route = routes[0]
        distance_km = round(float(best_route["distance"]) / 1000.0, 3)
        duration_minutes = round(float(best_route["duration"]) / 60.0, 1)
        raw_coords = best_route.get("geometry", {}).get("coordinates", [])
        # Convert GeoJSON [lon, lat] pairs into Leaflet [lat, lon] pairs
        leaflet_coords = [[float(coord[1]), float(coord[0])] for coord in raw_coords]

        return {
            "route_available": True,
            "route_distance_km": distance_km,
            "route_duration_minutes": duration_minutes,
            "route_coordinates": leaflet_coords,
            "route_provider": "osrm",
            "profile": normalized_profile,
            "message": None,
        }
    except Exception as exc:
        return {
            "route_available": False,
            "route_distance_km": None,
            "route_duration_minutes": None,
            "route_coordinates": [],
            "route_provider": "osrm",
            "profile": normalized_profile,
            "message": f"Actual road routing unavailable right now ({exc}).",
        }
