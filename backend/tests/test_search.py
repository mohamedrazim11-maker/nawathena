import unittest
from decimal import Decimal

from fastapi.testclient import TestClient

from app.database.connection import SessionLocal, engine, get_db
from app.main import app


class TestPropertySearch(unittest.TestCase):
    """Integration tests for customer property browsing and search endpoints."""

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
                "full_name": "Search Test Owner",
                "email": "search.owner@nawathena.lk",
                "phone": "+94771234567",
                "password": "OwnerPass1",
                "role": "owner",
            },
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        self.owner_token = reg.json()["access_token"]

        listings = [
            {
                "title": "Katubedda Student Boarding",
                "description": "Walking distance to University of Moratuwa.",
                "accommodation_type": "student_boarding",
                "monthly_rent": "15000.00",
                "district": "Colombo",
                "town": "Moratuwa",
                "address": "10 Galle Road, Katubedda, Moratuwa",
                "latitude": 6.7951,
                "longitude": 79.9009,
                "facilities": ["Wi-Fi", "Study Desk", "Laundry"],
                "max_occupants": 1,
                "is_available": True,
            },
            {
                "title": "Nugegoda Private Annex",
                "description": "Quiet annex for working professionals.",
                "accommodation_type": "annex",
                "monthly_rent": "38000.00",
                "district": "Colombo",
                "town": "Nugegoda",
                "address": "25 Stanley Thilakaratne Mawatha, Nugegoda",
                "latitude": 6.8649,
                "longitude": 79.8997,
                "facilities": ["Wi-Fi", "Parking", "Separate Entrance", "Kitchen Access"],
                "max_occupants": 2,
                "is_available": True,
            },
            {
                "title": "Peradeniya Luxury Apartment",
                "description": "Air-conditioned apartment near hospital.",
                "accommodation_type": "apartment",
                "monthly_rent": "75000.00",
                "district": "Kandy",
                "town": "Peradeniya",
                "address": "88 William Gopallawa Mawatha, Peradeniya",
                "latitude": 7.2590,
                "longitude": 80.5980,
                "facilities": ["Wi-Fi", "Air Conditioning", "Parking", "Hot Water"],
                "max_occupants": 4,
                "is_available": False,
            },
            {
                "title": "Moratuwa Shared Hostel Room",
                "description": "Budget-friendly shared room near bus stand.",
                "accommodation_type": "hostel",
                "monthly_rent": "11000.00",
                "district": "Colombo",
                "town": "Moratuwa",
                "address": "5 Station Road, Moratuwa",
                "latitude": 6.7730,
                "longitude": 79.8816,
                "facilities": ["Wi-Fi", "Security / CCTV"],
                "max_occupants": 4,
                "is_available": True,
            },
            {
                "title": "Kotikawatta Private Room",
                "description": "Private room in Kotikawatta.",
                "accommodation_type": "private_room",
                "monthly_rent": "60000.00",
                "district": "Colombo",
                "town": "Kotikawatta",
                "address": "5 Main Road, Kotikawatta",
                "latitude": 6.912,
                "longitude": 79.921,
                "facilities": [],
                "max_occupants": 1,
                "is_available": True,
            },
        ]

        self.created_ids: list[int] = []
        for payload in listings:
            res = self.client.post(
                "/api/v1/properties",
                headers={"Authorization": f"Bearer {self.owner_token}"},
                json=payload,
            )
            self.assertEqual(res.status_code, 201, res.text)
            self.created_ids.append(res.json()["id"])

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def test_search_by_town_and_accommodation_type(self) -> None:
        res = self.client.get(
            "/api/v1/search/properties",
            params={"town": "moratuwa"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(data["total"], 2)
        self.assertTrue(
            all(item["town"].lower() == "moratuwa" for item in data["items"])
        )

        # Multiple accommodation types
        multi_res = self.client.get(
            "/api/v1/search/properties",
            params=[
                ("accommodation_type", "annex"),
                ("accommodation_type", "student_boarding"),
            ],
        )
        self.assertEqual(multi_res.status_code, 200)
        self.assertEqual(multi_res.json()["total"], 2)

    def test_search_by_rental_budget_and_sort(self) -> None:
        res = self.client.get(
            "/api/v1/search/properties",
            params={"min_rent": "12000", "max_rent": "40000", "sort_by": "rent_asc"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        items = res.json()["items"]
        self.assertEqual(len(items), 2)
        rents = [Decimal(str(item["monthly_rent"])) for item in items]
        self.assertEqual(rents, [Decimal("15000.00"), Decimal("38000.00")])

        # Invalid min > max returns 400
        bad_range = self.client.get(
            "/api/v1/search/properties",
            params={"min_rent": "50000", "max_rent": "20000"},
        )
        self.assertEqual(bad_range.status_code, 400)

    def test_search_by_facilities_and_availability(self) -> None:
        # Case-insensitive multi-facility AND match
        fac_res = self.client.get(
            "/api/v1/search/properties",
            params=[("facilities", "wi-fi"), ("facilities", "parking")],
        )
        self.assertEqual(fac_res.status_code, 200, fac_res.text)
        self.assertEqual(fac_res.json()["total"], 2)

        # Combine facilities with available_only=true
        avail_fac = self.client.get(
            "/api/v1/search/properties",
            params=[
                ("facilities", "Wi-Fi"),
                ("facilities", "Parking"),
                ("available_only", "true"),
            ],
        )
        self.assertEqual(avail_fac.status_code, 200)
        self.assertEqual(avail_fac.json()["total"], 1)
        self.assertEqual(avail_fac.json()["items"][0]["town"], "Nugegoda")

        # Explicitly filter unavailable listings
        unavail = self.client.get(
            "/api/v1/search/properties",
            params={"is_available": "false"},
        )
        self.assertEqual(unavail.status_code, 200)
        self.assertEqual(unavail.json()["total"], 1)
        self.assertEqual(unavail.json()["items"][0]["town"], "Peradeniya")

    def test_search_filters_metadata_and_keyword(self) -> None:
        kw_res = self.client.get(
            "/api/v1/search/properties",
            params={"q": "Moratuwa", "sort_by": "rent_desc"},
        )
        self.assertEqual(kw_res.status_code, 200)
        self.assertEqual(kw_res.json()["total"], 2)
        self.assertEqual(
            Decimal(str(kw_res.json()["items"][0]["monthly_rent"])),
            Decimal("15000.00"),
        )

        meta_res = self.client.get("/api/v1/search/filters")
        self.assertEqual(meta_res.status_code, 200, meta_res.text)
        meta = meta_res.json()
        self.assertIn("Moratuwa", meta["towns"])
        self.assertIn("Nugegoda", meta["towns"])
        self.assertIn("Peradeniya", meta["towns"])
        self.assertIn("Moratuwa", meta["towns_by_district"]["Colombo"])
        self.assertIn("Nugegoda", meta["towns_by_district"]["Colombo"])
        self.assertIn("Kotikawatta", meta["towns_by_district"]["Colombo"])
        self.assertIn("Peradeniya", meta["towns_by_district"]["Kandy"])
        self.assertEqual(
            meta["towns_by_district"]["Colombo"].count("Moratuwa"),
            1,
        )
        self.assertIn("Wi-Fi", meta["facilities"])
        self.assertEqual(Decimal(str(meta["min_rent"])), Decimal("11000.00"))
        self.assertEqual(Decimal(str(meta["max_rent"])), Decimal("75000.00"))


if __name__ == "__main__":
    unittest.main()
