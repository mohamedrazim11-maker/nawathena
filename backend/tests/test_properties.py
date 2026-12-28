import unittest
from decimal import Decimal

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import hash_password
from app.database.connection import SessionLocal, engine, get_db
from app.main import app
from app.models.property import AccommodationType
from app.models.user import User, UserRole


class TestPropertyManagement(unittest.TestCase):
    """Integration tests for property CRUD, filtering, and owner-only authorization."""

    def setUp(self) -> None:
        self.original_admin_username = settings.ADMIN_USERNAME
        self.original_admin_password_hash = settings.ADMIN_PASSWORD_HASH
        settings.ADMIN_USERNAME = "admin"
        settings.ADMIN_PASSWORD_HASH = hash_password("AdminPass1")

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

        self.owner1_token = self._register_and_get_token(
            "Owner One", "owner1@nawathena.lk", "OwnerPass1", "owner"
        )
        self.owner2_token = self._register_and_get_token(
            "Owner Two", "owner2@nawathena.lk", "OwnerPass2", "owner"
        )
        self.customer_token = self._register_and_get_token(
            "Customer One", "customer1@nawathena.lk", "CustomerPass1", "customer"
        )

        admin = User(
            full_name="Admin User",
            email="admin.prop@nawathena.lk",
            hashed_password=hash_password("AdminPass1"),
            role=UserRole.ADMIN,
            is_active=True,
            is_verified=True,
        )
        self.db.add(admin)
        self.db.commit()
        admin_login = self.client.post(
            "/api/v1/auth/admin/login",
            json={"username": "admin", "password": "AdminPass1"},
        )
        self.admin_token = admin_login.json()["access_token"]

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()
        settings.ADMIN_USERNAME = self.original_admin_username
        settings.ADMIN_PASSWORD_HASH = self.original_admin_password_hash

    def _register_and_get_token(
        self, full_name: str, email: str, password: str, role: str
    ) -> str:
        res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": full_name,
                "email": email,
                "phone": "+94771234567" if role == "owner" else None,
                "password": password,
                "role": role,
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()["access_token"]

    def _sample_payload(
        self,
        accommodation_type: str = "student_boarding",
        title: str = "Quiet Boarding Near Peradeniya",
    ) -> dict:
        return {
            "title": title,
            "description": "Furnished room with study desk and high-speed Wi-Fi.",
            "accommodation_type": accommodation_type,
            "monthly_rent": "18500.00",
            "security_deposit": "18500.00",
            "district": "Kandy",
            "town": "Peradeniya",
            "address": "15 Galaha Road, Peradeniya",
            "latitude": 7.2546,
            "longitude": 80.5973,
            "facilities": ["Wi-Fi", "Study Desk", "Attached Bathroom", "wi-fi"],
            "max_occupants": 2,
            "is_available": True,
        }

    def test_create_all_supported_accommodation_types(self) -> None:
        expected_types = [
            AccommodationType.STUDENT_BOARDING.value,
            AccommodationType.WORKING_BOARDING.value,
            AccommodationType.PRIVATE_ROOM.value,
            AccommodationType.SHARED_ROOM.value,
            AccommodationType.ANNEX.value,
            AccommodationType.APARTMENT.value,
            AccommodationType.HOUSE.value,
            AccommodationType.HOSTEL.value,
            AccommodationType.GUEST_HOUSE.value,
            AccommodationType.SHORT_TERM.value,
        ]
        for acc_type in expected_types:
            res = self.client.post(
                "/api/v1/properties",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
                json=self._sample_payload(
                    accommodation_type=acc_type,
                    title=f"Listing for {acc_type}",
                ),
            )
            self.assertEqual(res.status_code, 201, f"{acc_type}: {res.text}")
            data = res.json()
            self.assertEqual(data["accommodation_type"], acc_type)
            # Duplicate "wi-fi" should be normalized out
            self.assertEqual(
                data["facilities"], ["Wi-Fi", "Study Desk", "Attached Bathroom"]
            )

        mine_res = self.client.get(
            "/api/v1/properties/mine",
            headers={"Authorization": f"Bearer {self.owner1_token}"},
        )
        self.assertEqual(mine_res.status_code, 200)
        self.assertEqual(mine_res.json()["total"], len(expected_types))

    def test_only_owners_can_create_edit_or_delete(self) -> None:
        # Customer and Admin cannot create listings
        for token in (self.customer_token, self.admin_token):
            res = self.client.post(
                "/api/v1/properties",
                headers={"Authorization": f"Bearer {token}"},
                json=self._sample_payload(),
            )
            self.assertEqual(res.status_code, 403, res.text)

        # Unauthenticated cannot create listings
        self.assertEqual(
            self.client.post(
                "/api/v1/properties", json=self._sample_payload()
            ).status_code,
            401,
        )

        # Owner 1 creates a listing
        created = self.client.post(
            "/api/v1/properties",
            headers={"Authorization": f"Bearer {self.owner1_token}"},
            json=self._sample_payload(accommodation_type="annex"),
        )
        self.assertEqual(created.status_code, 201)
        prop_id = created.json()["id"]

        # Public viewing works without authentication
        public_list = self.client.get("/api/v1/properties")
        self.assertEqual(public_list.status_code, 200)
        self.assertGreaterEqual(public_list.json()["total"], 1)

        public_detail = self.client.get(f"/api/v1/properties/{prop_id}")
        self.assertEqual(public_detail.status_code, 200)
        self.assertEqual(
            Decimal(str(public_detail.json()["monthly_rent"])),
            Decimal("18500.00"),
        )

        # Owner 2, Customer, and Admin cannot update or delete Owner 1's property
        for token in (self.owner2_token, self.customer_token, self.admin_token):
            edit_res = self.client.patch(
                f"/api/v1/properties/{prop_id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"title": "Hijacked Title"},
            )
            self.assertEqual(edit_res.status_code, 403)

            avail_res = self.client.patch(
                f"/api/v1/properties/{prop_id}/availability",
                headers={"Authorization": f"Bearer {token}"},
                json={"is_available": False},
            )
            self.assertEqual(avail_res.status_code, 403)

            del_res = self.client.delete(
                f"/api/v1/properties/{prop_id}",
                headers={"Authorization": f"Bearer {token}"},
            )
            self.assertEqual(del_res.status_code, 403)

    def test_owner_edit_availability_filter_and_delete(self) -> None:
        created = self.client.post(
            "/api/v1/properties",
            headers={"Authorization": f"Bearer {self.owner1_token}"},
            json=self._sample_payload(
                accommodation_type="apartment",
                title="Colombo 05 Modern Apartment",
            ),
        )
        self.assertEqual(created.status_code, 201)
        prop_id = created.json()["id"]

        # Owner updates title, rent, facilities, and address
        updated = self.client.patch(
            f"/api/v1/properties/{prop_id}",
            headers={"Authorization": f"Bearer {self.owner1_token}"},
            json={
                "title": "Colombo 05 Two-Bedroom Apartment",
                "monthly_rent": "85000.00",
                "district": "Colombo",
                "town": "Havelock Town",
                "address": "88 Havelock Road, Colombo 05",
                "facilities": ["Air Conditioning", "Parking", "Wi-Fi", "Elevator"],
                "is_available": True,
            },
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        updated_data = updated.json()
        self.assertEqual(updated_data["title"], "Colombo 05 Two-Bedroom Apartment")
        self.assertEqual(Decimal(str(updated_data["monthly_rent"])), Decimal("85000.00"))
        self.assertEqual(updated_data["district"], "Colombo")
        self.assertIn("Parking", updated_data["facilities"])

        # Filter by accommodation_type and district
        filtered = self.client.get(
            "/api/v1/properties",
            params={"accommodation_type": "apartment", "district": "Colombo"},
        )
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(filtered.json()["total"], 1)
        self.assertEqual(filtered.json()["items"][0]["id"], prop_id)

        # Toggle availability to False
        toggled = self.client.patch(
            f"/api/v1/properties/{prop_id}/availability",
            headers={"Authorization": f"Bearer {self.owner1_token}"},
            json={"is_available": False},
        )
        self.assertEqual(toggled.status_code, 200)
        self.assertFalse(toggled.json()["is_available"])

        # available_only=true excludes unavailable listing
        avail_filtered = self.client.get(
            "/api/v1/properties",
            params={"available_only": "true", "district": "Colombo"},
        )
        self.assertEqual(avail_filtered.status_code, 200)
        self.assertEqual(avail_filtered.json()["total"], 0)

        # Owner deletes listing
        deleted = self.client.delete(
            f"/api/v1/properties/{prop_id}",
            headers={"Authorization": f"Bearer {self.owner1_token}"},
        )
        self.assertEqual(deleted.status_code, 204)

        # Viewing deleted listing returns 404
        after_del = self.client.get(f"/api/v1/properties/{prop_id}")
        self.assertEqual(after_del.status_code, 404)


if __name__ == "__main__":
    unittest.main()
