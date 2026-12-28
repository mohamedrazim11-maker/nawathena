import unittest

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.database.connection import SessionLocal, engine, get_db
from app.main import app
from app.models.user import User, UserRole


class TestAuthentication(unittest.TestCase):
    """Integration tests for registration, login, JWT tokens, and RBAC."""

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

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()
        settings.ADMIN_USERNAME = self.original_admin_username
        settings.ADMIN_PASSWORD_HASH = self.original_admin_password_hash

    def test_password_hashing_and_jwt_round_trip(self) -> None:
        hashed = hash_password("SecurePass123")
        self.assertNotEqual(hashed, "SecurePass123")
        self.assertTrue(verify_password("SecurePass123", hashed))
        self.assertFalse(verify_password("WrongPass123", hashed))

        token = create_access_token(subject=42, role=UserRole.OWNER.value)
        payload = decode_access_token(token)
        self.assertEqual(payload["sub"], "42")
        self.assertEqual(payload["role"], "owner")
        self.assertEqual(payload["type"], "access")

    def test_register_customer_and_owner_success(self) -> None:
        customer_res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Nimal Perera",
                "email": "Nimal@Example.com",
                "phone": "+94 77 123 4567",
                "password": "Password123",
                "role": "customer",
            },
        )
        self.assertEqual(customer_res.status_code, 201, customer_res.text)
        customer_data = customer_res.json()
        self.assertEqual(customer_data["token_type"], "bearer")
        self.assertEqual(customer_data["user"]["email"], "nimal@example.com")
        self.assertEqual(customer_data["user"]["phone"], "+94771234567")
        self.assertEqual(customer_data["user"]["role"], "customer")
        self.assertNotIn("hashed_password", customer_data["user"])

        owner_res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Kamala Silva",
                "email": "kamala@example.com",
                "phone": "0712345678",
                "secondary_phone": "+94 77 987 6543",
                "whatsapp_phone": "+94 76 123 4567",
                "password": "OwnerPass123",
                "role": "owner",
            },
        )
        self.assertEqual(owner_res.status_code, 201, owner_res.text)
        owner_data = owner_res.json()
        self.assertEqual(owner_data["user"]["role"], "owner")
        self.assertEqual(owner_data["user"]["phone"], "0712345678")
        self.assertEqual(owner_data["user"]["secondary_phone"], "+94779876543")
        self.assertEqual(owner_data["user"]["whatsapp_phone"], "+94761234567")

        missing_owner_phone = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Owner Without Mobile",
                "email": "owner-no-mobile@example.com",
                "password": "OwnerPass123",
                "role": "owner",
            },
        )
        self.assertEqual(missing_owner_phone.status_code, 422)

        whatsapp_without_mobile = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Owner With WhatsApp Only",
                "email": "owner-whatsapp-only@example.com",
                "whatsapp_phone": "+94761234567",
                "password": "OwnerPass123",
                "role": "owner",
            },
        )
        self.assertEqual(whatsapp_without_mobile.status_code, 422)

        # Duplicate email rejected
        dup_res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Duplicate User",
                "email": "nimal@example.com",
                "password": "Password123",
                "role": "customer",
            },
        )
        self.assertEqual(dup_res.status_code, 409)

    def test_public_admin_registration_rejected(self) -> None:
        res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Unauthorized Admin",
                "email": "fakeadmin@example.com",
                "password": "Password123",
                "role": "admin",
            },
        )
        self.assertEqual(res.status_code, 403)

    def test_weak_password_validation(self) -> None:
        res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Weak Pass User",
                "email": "weak@example.com",
                "password": "short",
                "role": "customer",
            },
        )
        self.assertEqual(res.status_code, 422)

    def test_login_me_and_rbac_for_customer_owner_and_admin(self) -> None:
        # Register customer and owner
        self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Customer User",
                "email": "customer@nawathena.lk",
                "password": "CustomerPass1",
                "role": "customer",
            },
        )
        self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Owner User",
                "email": "owner@nawathena.lk",
                "phone": "+94771234567",
                "password": "OwnerPass1",
                "role": "owner",
            },
        )
        # Seed an admin account in DB
        admin = User(
            full_name="Platform Admin",
            email="admin@nawathena.lk",
            phone="+94112223344",
            hashed_password=hash_password("AdminPass123"),
            role=UserRole.ADMIN,
            is_active=True,
            is_verified=True,
        )
        self.db.add(admin)
        self.db.commit()

        # Standard accounts use /login; administrators use the dedicated endpoint.
        cust_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "customer@nawathena.lk", "password": "CustomerPass1"},
        )
        self.assertEqual(cust_login.status_code, 200)
        cust_token = cust_login.json()["access_token"]

        owner_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "owner@nawathena.lk", "password": "OwnerPass1"},
        )
        self.assertEqual(owner_login.status_code, 200)
        owner_token = owner_login.json()["access_token"]

        admin_token_res = self.client.post(
            "/api/v1/auth/admin/login",
            json={"username": "admin", "password": "AdminPass123"},
        )
        self.assertEqual(admin_token_res.status_code, 200)
        admin_token = admin_token_res.json()["access_token"]
        self.assertEqual(admin_token_res.json()["user"]["role"], "admin")

        regular_admin_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "admin@nawathena.lk", "password": "AdminPass123"},
        )
        self.assertEqual(regular_admin_login.status_code, 401)

        regular_admin_oauth = self.client.post(
            "/api/v1/auth/token",
            data={"username": "admin@nawathena.lk", "password": "AdminPass123"},
        )
        self.assertEqual(regular_admin_oauth.status_code, 401)

        rejected_admin_username = self.client.post(
            "/api/v1/auth/admin/login",
            json={"username": "wrong", "password": "AdminPass123"},
        )
        self.assertEqual(rejected_admin_username.status_code, 401)

        # Invalid password rejected
        bad_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "admin@nawathena.lk", "password": "WrongPassword1"},
        )
        self.assertEqual(bad_login.status_code, 401)

        # /auth/me check
        me_res = self.client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["email"], "owner@nawathena.lk")

        # Unauthenticated check
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 401)

        # RBAC checks: customer portal
        self.assertEqual(
            self.client.get(
                "/api/v1/users/customer-portal",
                headers={"Authorization": f"Bearer {cust_token}"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/users/customer-portal",
                headers={"Authorization": f"Bearer {owner_token}"},
            ).status_code,
            403,
        )

        # RBAC checks: owner portal (owner + admin allowed, customer denied)
        self.assertEqual(
            self.client.get(
                "/api/v1/users/owner-portal",
                headers={"Authorization": f"Bearer {owner_token}"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/users/owner-portal",
                headers={"Authorization": f"Bearer {admin_token}"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/users/owner-portal",
                headers={"Authorization": f"Bearer {cust_token}"},
            ).status_code,
            403,
        )

        # RBAC checks: admin endpoints
        self.assertEqual(
            self.client.get(
                "/api/v1/admin/overview",
                headers={"Authorization": f"Bearer {owner_token}"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/admin/overview",
                headers={"Authorization": f"Bearer {admin_token}"},
            ).status_code,
            200,
        )

        # Admin creates another admin
        created_admin = self.client.post(
            "/api/v1/admin/users",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "full_name": "Second Admin",
                "email": "admin2@nawathena.lk",
                "password": "AdminPass123",
                "role": "admin",
            },
        )
        self.assertEqual(created_admin.status_code, 201, created_admin.text)
        self.assertEqual(created_admin.json()["role"], "admin")

        listed = self.client.get(
            "/api/v1/admin/users",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(listed.status_code, 200)
        self.assertGreaterEqual(len(listed.json()), 4)

    def test_inactive_user_cannot_authenticate(self) -> None:
        user = User(
            full_name="Inactive User",
            email="inactive@nawathena.lk",
            hashed_password=hash_password("InactivePass1"),
            role=UserRole.CUSTOMER,
            is_active=False,
            is_verified=False,
        )
        self.db.add(user)
        self.db.commit()

        login_res = self.client.post(
            "/api/v1/auth/login",
            json={"email": "inactive@nawathena.lk", "password": "InactivePass1"},
        )
        self.assertEqual(login_res.status_code, 403)

        token = create_access_token(
            subject=self.db.execute(
                select(User.id).where(User.email == "inactive@nawathena.lk")
            ).scalar_one(),
            role=UserRole.CUSTOMER.value,
        )
        me_res = self.client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(me_res.status_code, 403)


if __name__ == "__main__":
    unittest.main()
