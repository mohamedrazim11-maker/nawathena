import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.database.connection import SessionLocal, engine, get_db
from app.main import app


class TestLocationsAndPostGISSearch(unittest.TestCase):
    """Integration tests for landmark categories, PostGIS radius search, and distance comparison."""

    def setUp(self) -> None:
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = SessionLocal(
            bind=self.connection,
            join_transaction_mode="create_savepoint",
        )

        def override_get_db():
            try:
                yield self.db
            finally:
                pass

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)

        reg = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Map Test Owner",
                "email": "map.owner@nawathena.lk",
                "phone": "+94771234567",
                "password": "OwnerPass1",
                "role": "owner",
            },
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        owner_token = reg.json()["access_token"]

        # University of Colombo is at (6.9000, 79.8588)
        properties = [
            {
                "title": "Reid Avenue Student Room (~0.3 km)",
                "description": "Right next to University of Colombo.",
                "accommodation_type": "student_boarding",
                "monthly_rent": "24000.00",
                "district": "Colombo",
                "town": "Colombo 07",
                "address": "42 Reid Avenue, Colombo 07",
                "latitude": 6.9022,
                "longitude": 79.8607,
                "facilities": ["Wi-Fi", "Study Desk"],
                "is_available": True,
            },
            {
                "title": "Bambalapitiya Annex (~2.1 km)",
                "description": "Convenient access via Galle Road.",
                "accommodation_type": "annex",
                "monthly_rent": "42000.00",
                "district": "Colombo",
                "town": "Bambalapitiya",
                "address": "18 Lorenz Road, Colombo 04",
                "latitude": 6.8835,
                "longitude": 79.8565,
                "facilities": ["Wi-Fi", "Air Conditioning"],
                "is_available": True,
            },
            {
                "title": "Dehiwala Apartment (~4.5 km)",
                "description": "Near Dehiwala junction.",
                "accommodation_type": "apartment",
                "monthly_rent": "65000.00",
                "district": "Colombo",
                "town": "Dehiwala",
                "address": "100 Galle Road, Dehiwala",
                "latitude": 6.8560,
                "longitude": 79.8650,
                "facilities": ["Wi-Fi", "Parking"],
                "is_available": True,
            },
            {
                "title": "Mount Lavinia House (~8.3 km)",
                "description": "Spacious house near the beach.",
                "accommodation_type": "house",
                "monthly_rent": "95000.00",
                "district": "Colombo",
                "town": "Mount Lavinia",
                "address": "12 Hotel Road, Mount Lavinia",
                "latitude": 6.8325,
                "longitude": 79.8645,
                "facilities": ["Parking", "Kitchen Access"],
                "is_available": True,
            },
            {
                "title": "Moratuwa Boarding (~13 km)",
                "description": "Near University of Moratuwa.",
                "accommodation_type": "student_boarding",
                "monthly_rent": "16000.00",
                "district": "Colombo",
                "town": "Moratuwa",
                "address": "15 Katubedda, Moratuwa",
                "latitude": 6.7950,
                "longitude": 79.9010,
                "facilities": ["Wi-Fi"],
                "is_available": True,
            },
        ]

        self.created_properties: list[dict] = []
        for payload in properties:
            res = self.client.post(
                "/api/v1/properties",
                headers={"Authorization": f"Bearer {owner_token}"},
                json=payload,
            )
            self.assertEqual(res.status_code, 201, res.text)
            self.created_properties.append(res.json())

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def test_landmarks_cover_all_required_categories(self) -> None:
        res = self.client.get("/api/v1/locations/landmarks")
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertGreaterEqual(data["total"], 20)

        categories_present = {item["category"] for item in data["items"]}
        for required_cat in (
            "university",
            "hospital",
            "workplace",
            "railway_station",
            "bus_terminal",
            "other",
        ):
            self.assertIn(required_cat, categories_present)

        uni_res = self.client.get(
            "/api/v1/locations/landmarks",
            params={"category": "university", "q": "Colombo"},
        )
        self.assertEqual(uni_res.status_code, 200)
        self.assertTrue(
            any("University of Colombo" in item["name"] for item in uni_res.json()["items"])
        )

    def test_postgis_radius_searches_1_3_5_10_km(self) -> None:
        landmarks_res = self.client.get(
            "/api/v1/locations/landmarks",
            params={"category": "university", "q": "University of Colombo"},
        )
        uoc = landmarks_res.json()["items"][0]

        expected_counts = {
            1: 1,
            3: 2,
            5: 3,
            10: 4,
        }

        for radius_km, expected_total in expected_counts.items():
            res = self.client.get(
                "/api/v1/locations/nearby-properties",
                params={"landmark_id": uoc["id"], "radius_km": radius_km},
            )
            self.assertEqual(res.status_code, 200, f"{radius_km}km: {res.text}")
            body = res.json()
            self.assertEqual(body["total"], expected_total, f"radius={radius_km}km")
            self.assertEqual(body["radius_km"], radius_km)
            self.assertEqual(body["search_center"]["id"], uoc["id"])
            distances = [item["straight_line_distance_km"] for item in body["items"]]
            self.assertTrue(all(d is not None and d <= radius_km for d in distances))
            self.assertEqual(distances, sorted(distances))

        # Search endpoint integration with landmark_id + radius_km
        search_res = self.client.get(
            "/api/v1/search/properties",
            params={"landmark_id": uoc["id"], "radius_km": 3},
        )
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual(search_res.json()["total"], 2)

        # Unsupported radius rejected
        bad_radius = self.client.get(
            "/api/v1/locations/nearby-properties",
            params={"landmark_id": uoc["id"], "radius_km": 7},
        )
        self.assertEqual(bad_radius.status_code, 400)

    def test_route_distance_distinct_from_straight_line_distance(self) -> None:
        mock_osrm_payload = {
            "routes": [
                {
                    "distance": 3150.0,
                    "duration": 540.0,
                    "geometry": {
                        "coordinates": [
                            [79.8588, 6.9000],
                            [79.8575, 6.8920],
                            [79.8565, 6.8835],
                        ]
                    },
                }
            ]
        }

        class MockResponse:
            def raise_for_status(self) -> None:
                return None

            def json(self) -> dict:
                return mock_osrm_payload

        with patch("app.utils.distance.requests.get", return_value=MockResponse()):
            res = self.client.get(
                "/api/v1/locations/route",
                params={
                    "origin_lat": 6.9000,
                    "origin_lon": 79.8588,
                    "dest_lat": 6.8835,
                    "dest_lon": 79.8565,
                    "profile": "driving",
                },
            )
            self.assertEqual(res.status_code, 200, res.text)
            data = res.json()
            self.assertTrue(data["route_available"])
            self.assertIn("PostGIS", data["straight_line_method"])
            self.assertAlmostEqual(data["straight_line_distance_km"], 1.85, delta=0.1)
            self.assertEqual(data["route_distance_km"], 3.15)
            self.assertEqual(data["route_duration_minutes"], 9.0)
            self.assertGreater(
                data["route_distance_km"], data["straight_line_distance_km"]
            )
            self.assertEqual(len(data["straight_line_coordinates"]), 2)
            self.assertEqual(len(data["route_coordinates"]), 3)


if __name__ == "__main__":
    unittest.main()
