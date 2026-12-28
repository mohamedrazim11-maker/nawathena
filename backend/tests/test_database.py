import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from geoalchemy2 import Geography
from geoalchemy2.elements import WKTElement
from geoalchemy2.functions import ST_Distance, ST_DWithin
from sqlalchemy import cast, inspect, select
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.database.connection import SessionLocal, check_db_connection, engine, get_db
from app.main import database_health_check, health_check
from app.models import (
    AccommodationType,
    Favourite,
    Inquiry,
    InquiryStatus,
    Landmark,
    LandmarkCategory,
    Property,
    PropertyImage,
    PropertyStatus,
    Subscription,
    SubscriptionPlan,
    SubscriptionStatus,
    User,
    UserRole,
)


class TestDatabaseSetup(unittest.TestCase):
    """Integration tests for PostgreSQL, PostGIS, SQLAlchemy models, and Alembic schema."""

    def test_settings_database_uri(self) -> None:
        uri = settings.sqlalchemy_database_uri
        self.assertTrue(uri.startswith("postgresql+psycopg://"))
        self.assertIn(settings.POSTGRES_DB, uri)

    def test_database_and_postgis_connection(self) -> None:
        result = check_db_connection()
        self.assertEqual(result["status"], "connected")
        self.assertTrue(len(result["postgis_version"]) > 0)

    def test_get_db_dependency_yields_session(self) -> None:
        generator = get_db()
        db = next(generator)
        try:
            value = db.execute(select(1)).scalar_one()
            self.assertEqual(value, 1)
        finally:
            generator.close()

    def test_health_endpoints(self) -> None:
        app_health = health_check()
        self.assertEqual(app_health["status"], "ok")
        self.assertEqual(app_health["app"], settings.APP_NAME)

        db_health = database_health_check()
        self.assertEqual(db_health["status"], "connected")
        self.assertIn("postgis_version", db_health)

    def test_expected_tables_and_spatial_indexes_exist(self) -> None:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names(schema="public"))
        expected_tables = {
            "alembic_version",
            "users",
            "properties",
            "property_images",
            "landmarks",
            "favourites",
            "inquiries",
            "contact_interactions",
            "subscriptions",
        }
        self.assertTrue(
            expected_tables.issubset(tables),
            f"Missing tables: {expected_tables - tables}",
        )

        property_indexes = {
            idx["name"] for idx in inspector.get_indexes("properties", schema="public")
        }
        landmark_indexes = {
            idx["name"] for idx in inspector.get_indexes("landmarks", schema="public")
        }
        self.assertIn("idx_properties_location", property_indexes)
        self.assertIn("idx_landmarks_location", landmark_indexes)

    def test_models_crud_and_postgis_spatial_query(self) -> None:
        connection = engine.connect()
        transaction = connection.begin()
        db = SessionLocal(bind=connection)

        try:
            owner = User(
                full_name="Test Property Owner",
                email="owner.test@nawathena.lk",
                phone="+94771234567",
                hashed_password="hashed-password-placeholder",
                role=UserRole.OWNER,
                is_active=True,
                is_verified=True,
            )
            seeker = User(
                full_name="Test Seeker",
                email="seeker.test@nawathena.lk",
                phone="+94777654321",
                hashed_password="hashed-password-placeholder",
                role=UserRole.CUSTOMER,
            )
            db.add_all([owner, seeker])
            db.flush()

            # Colombo coordinates (lon, lat)
            prop = Property(
                owner_id=owner.id,
                title="Cozy Student Boarding Near UoC",
                description="Quiet single room with Wi-Fi and study desk.",
                accommodation_type=AccommodationType.STUDENT_BOARDING,
                monthly_rent=Decimal("25000.00"),
                security_deposit=Decimal("25000.00"),
                district="Colombo",
                town="Cinnamon Gardens",
                address="42 Reid Avenue, Colombo 07",
                latitude=6.9022,
                longitude=79.8607,
                location=WKTElement("POINT(79.8607 6.9022)", srid=4326),
                facilities=["wifi", "study_desk", "attached_bathroom"],
                max_occupants=1,
                is_available=True,
                status=PropertyStatus.APPROVED,
            )
            landmark = Landmark(
                name="University of Colombo",
                category=LandmarkCategory.UNIVERSITY,
                district="Colombo",
                town="Colombo 07",
                latitude=6.9000,
                longitude=79.8588,
                location=WKTElement("POINT(79.8588 6.9000)", srid=4326),
            )
            db.add_all([prop, landmark])
            db.flush()

            image = PropertyImage(
                property_id=prop.id,
                image_url="https://res.cloudinary.com/demo/image/upload/sample.jpg",
                public_id="sample",
                is_primary=True,
                display_order=0,
            )
            favourite = Favourite(user_id=seeker.id, property_id=prop.id)
            inquiry = Inquiry(
                property_id=prop.id,
                sender_id=seeker.id,
                sender_name=seeker.full_name,
                sender_email=seeker.email,
                sender_phone=seeker.phone or "+94777654321",
                message="Is this room available from next month?",
                status=InquiryStatus.NEW,
            )
            now = datetime.now(timezone.utc)
            subscription = Subscription(
                owner_id=owner.id,
                property_id=prop.id,
                plan_type=SubscriptionPlan.FREE_TRIAL,
                status=SubscriptionStatus.ACTIVE,
                amount_lkr=Decimal("0.00"),
                starts_at=now,
                ends_at=now + timedelta(days=90),
            )
            db.add_all([image, favourite, inquiry, subscription])
            db.flush()

            # Verify PostGIS proximity query using geography cast (meters)
            distance_meters = db.execute(
                select(
                    ST_Distance(
                        cast(Property.location, Geography),
                        cast(Landmark.location, Geography),
                    )
                )
                .select_from(Property)
                .join(Landmark, Landmark.id == landmark.id)
                .where(Property.id == prop.id)
            ).scalar_one()
            self.assertGreater(distance_meters, 0)
            self.assertLess(distance_meters, 1000)

            nearby = db.execute(
                select(Property.id)
                .select_from(Property)
                .join(Landmark, Landmark.id == landmark.id)
                .where(
                    Property.id == prop.id,
                    ST_DWithin(
                        cast(Property.location, Geography),
                        cast(Landmark.location, Geography),
                        1000,
                    ),
                )
            ).scalar_one_or_none()
            self.assertEqual(nearby, prop.id)

            # Verify duplicate favourite raises IntegrityError
            savepoint = db.begin_nested()
            duplicate_fav = Favourite(user_id=seeker.id, property_id=prop.id)
            db.add(duplicate_fav)
            with self.assertRaises(IntegrityError):
                db.flush()
            savepoint.rollback()
        finally:
            db.close()
            transaction.rollback()
            connection.close()


if __name__ == "__main__":
    unittest.main()
