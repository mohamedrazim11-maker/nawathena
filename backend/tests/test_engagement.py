import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.database.connection import SessionLocal, engine, get_db
from app.main import app
from app.models.contact_interaction import ContactInteraction
from app.models.subscription import Subscription
from app.models.user import User, UserRole


class TestEngagementDashboardsAndSubscriptions(unittest.TestCase):
    """Integration tests for favourites, inquiries, owner/admin dashboards, reports, and subscriptions."""

    def setUp(self) -> None:
        self.original_admin_username = settings.ADMIN_USERNAME
        self.original_admin_password_hash = settings.ADMIN_PASSWORD_HASH
        settings.ADMIN_USERNAME = "admin"
        settings.ADMIN_PASSWORD_HASH = hash_password("AdminPass123")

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

        self.owner_token = self._register(
            "Owner One", "eng.owner@nawathena.lk", "+94771111111", "OwnerPass1", "owner"
        )
        self.other_owner_token = self._register(
            "Owner Two", "eng.owner2@nawathena.lk", "+94772222222", "OwnerPass2", "owner"
        )
        self.customer1_token = self._register(
            "Customer One", "eng.cust1@nawathena.lk", "+94773333333", "CustPass1", "customer"
        )
        self.customer2_token = self._register(
            "Customer Two", "eng.cust2@nawathena.lk", "+94774444444", "CustPass2", "customer"
        )

        admin = User(
            full_name="Platform Admin",
            email="eng.admin@nawathena.lk",
            phone="+94112223344",
            hashed_password=hash_password("AdminPass123"),
            role=UserRole.ADMIN,
            is_active=True,
            is_verified=True,
        )
        self.db.add(admin)
        self.db.commit()
        admin_login = self.client.post(
            "/api/v1/auth/admin/login",
            json={"username": "admin", "password": "AdminPass123"},
        )
        self.admin_token = admin_login.json()["access_token"]

        prop_res = self.client.post(
            "/api/v1/properties",
            headers={"Authorization": f"Bearer {self.owner_token}"},
            json={
                "title": "Kandy Lakeview Boarding",
                "description": "Clean boarding room near Kandy town.",
                "accommodation_type": "student_boarding",
                "monthly_rent": "20000.00",
                "district": "Kandy",
                "town": "Kandy",
                "address": "20 Sangaraja Mawatha, Kandy",
                "latitude": 7.2914,
                "longitude": 80.6410,
                "facilities": ["Wi-Fi", "Hot Water"],
                "is_available": True,
            },
        )
        self.assertEqual(prop_res.status_code, 201, prop_res.text)
        self.property_id = prop_res.json()["id"]

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()
        settings.ADMIN_USERNAME = self.original_admin_username
        settings.ADMIN_PASSWORD_HASH = self.original_admin_password_hash

    def _register(
        self, full_name: str, email: str, phone: str, password: str, role: str
    ) -> str:
        res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": full_name,
                "email": email,
                "phone": phone,
                "password": password,
                "role": role,
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()["access_token"]

    def test_favourites_and_inquiries_privacy_and_workflow(self) -> None:
        # Customer 1 adds and views favourite
        fav_res = self.client.post(
            f"/api/v1/favourites/{self.property_id}",
            headers={"Authorization": f"Bearer {self.customer1_token}"},
        )
        self.assertEqual(fav_res.status_code, 201, fav_res.text)

        ids_res = self.client.get(
            "/api/v1/favourites/ids",
            headers={"Authorization": f"Bearer {self.customer1_token}"},
        )
        self.assertEqual(ids_res.json()["property_ids"], [self.property_id])

        # Customer 2 cannot see Customer 1's favourites
        cust2_favs = self.client.get(
            "/api/v1/favourites",
            headers={"Authorization": f"Bearer {self.customer2_token}"},
        )
        self.assertEqual(cust2_favs.status_code, 200)
        self.assertEqual(cust2_favs.json(), [])

        # Customer 1 sends inquiry
        inq_res = self.client.post(
            "/api/v1/inquiries",
            headers={"Authorization": f"Bearer {self.customer1_token}"},
            json={
                "property_id": self.property_id,
                "message": "Is this room available starting next Monday?",
            },
        )
        self.assertEqual(inq_res.status_code, 201, inq_res.text)
        inquiry_id = inq_res.json()["id"]
        self.assertEqual(inq_res.json()["status"], "new")

        # Customer 1 sees their inquiry; Customer 2 does not
        c1_hist = self.client.get(
            "/api/v1/inquiries/mine",
            headers={"Authorization": f"Bearer {self.customer1_token}"},
        )
        self.assertEqual(len(c1_hist.json()), 1)

        c2_hist = self.client.get(
            "/api/v1/inquiries/mine",
            headers={"Authorization": f"Bearer {self.customer2_token}"},
        )
        self.assertEqual(c2_hist.json(), [])

        # Owner sees received inquiry; other owner does not
        owner_inq = self.client.get(
            "/api/v1/inquiries/received",
            headers={"Authorization": f"Bearer {self.owner_token}"},
        )
        self.assertEqual(len(owner_inq.json()), 1)

        other_owner_inq = self.client.get(
            "/api/v1/inquiries/received",
            headers={"Authorization": f"Bearer {self.other_owner_token}"},
        )
        self.assertEqual(other_owner_inq.json(), [])

        # Other owner cannot update status
        forbidden_status = self.client.patch(
            f"/api/v1/inquiries/{inquiry_id}/status",
            headers={"Authorization": f"Bearer {self.other_owner_token}"},
            json={"status": "replied"},
        )
        self.assertEqual(forbidden_status.status_code, 403)

        # Owner marks inquiry as replied
        replied_res = self.client.patch(
            f"/api/v1/inquiries/{inquiry_id}/status",
            headers={"Authorization": f"Bearer {self.owner_token}"},
            json={"status": "replied"},
        )
        self.assertEqual(replied_res.status_code, 200)
        self.assertEqual(replied_res.json()["status"], "replied")

        # Remove favourite
        del_fav = self.client.delete(
            f"/api/v1/favourites/{self.property_id}",
            headers={"Authorization": f"Bearer {self.customer1_token}"},
        )
        self.assertEqual(del_fav.status_code, 204)

    def test_owner_contact_methods_are_logged_before_redirect(self) -> None:
        owner = self.db.execute(
            select(User).where(User.email == "eng.owner@nawathena.lk")
        ).scalar_one()
        owner.secondary_phone = "+94779999999"
        owner.whatsapp_phone = "0761234567"
        self.db.add(owner)
        self.db.commit()

        whatsapp_res = self.client.post(
            f"/api/v1/properties/{self.property_id}/contact",
            json={"method": "whatsapp"},
        )
        self.assertEqual(whatsapp_res.status_code, 201, whatsapp_res.text)
        self.assertIn("https://wa.me/94761234567?", whatsapp_res.json()["url"])
        self.assertIn("Nawathena", whatsapp_res.json()["url"])

        call_res = self.client.post(
            f"/api/v1/properties/{self.property_id}/contact",
            headers={"Authorization": f"Bearer {self.customer1_token}"},
            json={"method": "call"},
        )
        self.assertEqual(call_res.status_code, 201, call_res.text)
        self.assertEqual(call_res.json()["url"], "tel:+94771111111")

        secondary_call_res = self.client.post(
            f"/api/v1/properties/{self.property_id}/contact",
            json={"method": "secondary_call"},
        )
        self.assertEqual(secondary_call_res.status_code, 201)
        self.assertEqual(secondary_call_res.json()["url"], "tel:+94779999999")

        interactions = list(
            self.db.execute(
                select(ContactInteraction)
                .where(ContactInteraction.property_id == self.property_id)
                .order_by(ContactInteraction.id)
            ).scalars()
        )
        self.assertEqual([item.method.value for item in interactions], [
            "whatsapp",
            "call",
            "secondary_call",
        ])
        self.assertEqual(interactions[0].visitor_id, None)
        self.assertIsNotNone(interactions[1].visitor_id)
        self.assertEqual(interactions[0].target_phone, "0761234567")

        invalid_method = self.client.post(
            f"/api/v1/properties/{self.property_id}/contact",
            json={"method": "email"},
        )
        self.assertEqual(invalid_method.status_code, 422)

    def test_subscription_trial_renewal_expiry_and_owner_dashboard(self) -> None:
        # Newly created property automatically gets a 3-month free trial
        history = self.client.get(
            "/api/v1/subscriptions/history",
            headers={"Authorization": f"Bearer {self.owner_token}"},
        )
        self.assertEqual(history.status_code, 200)
        subs = history.json()
        self.assertEqual(len(subs), 1)
        self.assertEqual(subs[0]["plan_type"], "free_trial")
        self.assertEqual(subs[0]["display_status"], "trial")
        self.assertEqual(Decimal(str(subs[0]["amount_lkr"])), Decimal("0.00"))
        trial_sub_id = subs[0]["id"]

        # Owner dashboard summary reflects 1 active property & 1 trial subscription
        summary = self.client.get(
            "/api/v1/properties/owner/summary",
            headers={"Authorization": f"Bearer {self.owner_token}"},
        )
        self.assertEqual(summary.status_code, 200, summary.text)
        summary_data = summary.json()
        self.assertEqual(summary_data["total_properties"], 1)
        self.assertEqual(summary_data["active_properties"], 1)
        self.assertEqual(summary_data["subscription_summary"]["trial"], 1)

        # Owner initiates 2-month standard renewal (LKR 200 * 2 = LKR 400)
        renew = self.client.post(
            "/api/v1/subscriptions/renew",
            headers={"Authorization": f"Bearer {self.owner_token}"},
            json={"property_id": self.property_id, "months": 2},
        )
        self.assertEqual(renew.status_code, 201, renew.text)
        renew_data = renew.json()
        self.assertEqual(Decimal(str(renew_data["monthly_price_lkr"])), Decimal("200.00"))
        self.assertEqual(Decimal(str(renew_data["total_amount_lkr"])), Decimal("400.00"))
        self.assertEqual(renew_data["subscription"]["display_status"], "pending_payment")
        self.assertFalse(renew_data["payment_gateway_ready"])
        renew_sub_id = renew_data["subscription"]["id"]

        # Admin confirms pending payment -> active
        confirm = self.client.patch(
            f"/api/v1/admin/subscriptions/{renew_sub_id}/status",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={"status": "active", "payment_reference": "TEST-RECEIPT-001"},
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(confirm.json()["display_status"], "active")

        # Simulate expired subscriptions -> hidden from public search
        past = datetime.now(timezone.utc) - timedelta(days=5)
        for sub_id in (trial_sub_id, renew_sub_id):
            sub_row = self.db.execute(
                select(Subscription).where(Subscription.id == sub_id)
            ).scalar_one()
            sub_row.ends_at = past
            self.db.add(sub_row)
        self.db.commit()

        search_res = self.client.get(
            "/api/v1/search/properties",
            params={"town": "Kandy"},
        )
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual(search_res.json()["total"], 0)

    def test_admin_dashboard_moderation_and_reports(self) -> None:
        # Non-admin denied access
        self.assertEqual(
            self.client.get(
                "/api/v1/admin/stats",
                headers={"Authorization": f"Bearer {self.owner_token}"},
            ).status_code,
            403,
        )

        # Customer reports property
        report_res = self.client.post(
            f"/api/v1/properties/{self.property_id}/report",
            headers={"Authorization": f"Bearer {self.customer1_token}"},
            json={"reason": "Incorrect pricing", "details": "Owner asked for extra deposit."},
        )
        self.assertEqual(report_res.status_code, 201, report_res.text)
        report_id = report_res.json()["id"]

        # Admin stats
        stats = self.client.get(
            "/api/v1/admin/stats",
            headers={"Authorization": f"Bearer {self.admin_token}"},
        )
        self.assertEqual(stats.status_code, 200, stats.text)
        stats_data = stats.json()
        self.assertGreaterEqual(stats_data["total_users"], 5)
        self.assertGreaterEqual(stats_data["total_owners"], 2)
        self.assertGreaterEqual(stats_data["total_properties"], 1)
        self.assertEqual(stats_data["open_reports"], 1)

        # Admin resolves report & rejects listing
        resolve = self.client.patch(
            f"/api/v1/admin/reports/{report_id}",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "status": "resolved",
                "admin_notes": "Listing rejected pending verification.",
                "property_status": "rejected",
            },
        )
        self.assertEqual(resolve.status_code, 200, resolve.text)
        self.assertEqual(resolve.json()["status"], "resolved")

        # Rejected property no longer appears in public search
        search_res = self.client.get("/api/v1/search/properties")
        self.assertEqual(
            [item["id"] for item in search_res.json()["items"] if item["id"] == self.property_id],
            [],
        )

        # Admin re-approves listing
        approve = self.client.patch(
            f"/api/v1/admin/properties/{self.property_id}/moderate",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={"status": "approved"},
        )
        self.assertEqual(approve.status_code, 200)
        self.assertEqual(approve.json()["status"], "approved")

    def test_admin_can_manage_profiles_and_property_availability(self) -> None:
        admin_headers = {"Authorization": f"Bearer {self.admin_token}"}
        owner = self.db.execute(
            select(User).where(User.email == "eng.owner@nawathena.lk")
        ).scalar_one()

        updated_profile = self.client.patch(
            f"/api/v1/admin/users/{owner.id}",
            headers=admin_headers,
            json={
                "full_name": "Updated Property Owner",
                "email": "eng.owner.updated@nawathena.lk",
                "phone": "+94775555555",
                "secondary_phone": "+94776666666",
                "whatsapp_phone": "+94777777777",
            },
        )
        self.assertEqual(updated_profile.status_code, 200, updated_profile.text)
        self.assertEqual(updated_profile.json()["full_name"], "Updated Property Owner")
        self.assertEqual(updated_profile.json()["email"], "eng.owner.updated@nawathena.lk")
        self.assertEqual(updated_profile.json()["whatsapp_phone"], "+94777777777")

        invalid_owner_contact = self.client.patch(
            f"/api/v1/admin/users/{owner.id}",
            headers=admin_headers,
            json={"phone": None},
        )
        self.assertEqual(invalid_owner_contact.status_code, 422)

        availability = self.client.patch(
            f"/api/v1/admin/properties/{self.property_id}/availability",
            headers=admin_headers,
            json={"is_available": False},
        )
        self.assertEqual(availability.status_code, 200, availability.text)
        self.assertFalse(availability.json()["is_available"])

        owner_forbidden = self.client.patch(
            f"/api/v1/admin/properties/{self.property_id}/availability",
            headers={"Authorization": f"Bearer {self.owner_token}"},
            json={"is_available": True},
        )
        self.assertEqual(owner_forbidden.status_code, 403)

        self_deactivate = self.client.patch(
            f"/api/v1/admin/users/{self.db.execute(select(User).where(User.email == 'eng.admin@nawathena.lk')).scalar_one().id}",
            headers=admin_headers,
            json={"is_active": False},
        )
        self.assertEqual(self_deactivate.status_code, 400)

    def test_admin_login_requires_an_administrator_account(self) -> None:
        admin_login = self.client.post(
            "/api/v1/auth/admin/login",
            json={"username": "admin", "password": "AdminPass123"},
        )
        self.assertEqual(admin_login.status_code, 200, admin_login.text)
        self.assertEqual(admin_login.json()["user"]["role"], "admin")

        owner_login = self.client.post(
            "/api/v1/auth/admin/login",
            json={"username": "eng.owner@nawathena.lk", "password": "OwnerPass1"},
        )
        self.assertEqual(owner_login.status_code, 401)


if __name__ == "__main__":
    unittest.main()
