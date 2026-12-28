import io
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import settings
from app.database.connection import SessionLocal, engine, get_db
from app.main import app


def _make_test_image_bytes(fmt: str = "PNG", color: tuple[int, int, int] = (15, 118, 110)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (64, 48), color=color)
    img.save(buf, format=fmt)
    return buf.getvalue()


class TestPropertyImageUploads(unittest.TestCase):
    """Integration tests for Cloudinary multi-image uploads, validation, and management."""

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

        self.owner1_token = self._register("Owner One", "img.owner1@nawathena.lk", "OwnerPass1", "owner")
        self.owner2_token = self._register("Owner Two", "img.owner2@nawathena.lk", "OwnerPass2", "owner")
        self.customer_token = self._register("Customer One", "img.cust@nawathena.lk", "CustPass1", "customer")

        prop_res = self.client.post(
            "/api/v1/properties",
            headers={"Authorization": f"Bearer {self.owner1_token}"},
            json={
                "title": "Modern Annex with Garden",
                "description": "Bright annex with private entrance.",
                "accommodation_type": "annex",
                "monthly_rent": "35000.00",
                "district": "Colombo",
                "town": "Nugegoda",
                "address": "12 High Level Road, Nugegoda",
                "latitude": 6.8649,
                "longitude": 79.8997,
                "facilities": ["Wi-Fi", "Separate Entrance"],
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

    def _register(self, full_name: str, email: str, password: str, role: str) -> str:
        res = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": full_name,
                "email": email,
                "password": password,
                "role": role,
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()["access_token"]

    def test_upload_multiple_images_set_primary_reorder_and_delete(self) -> None:
        png_bytes = _make_test_image_bytes("PNG", (15, 118, 110))
        jpeg_bytes = _make_test_image_bytes("JPEG", (180, 83, 9))
        webp_bytes = _make_test_image_bytes("WEBP", (109, 40, 217))

        upload_counter = 0

        def fake_upload(file_bytes, **kwargs):
            nonlocal upload_counter
            upload_counter += 1
            folder = kwargs.get("folder", "nawathena/properties")
            public_id = f"{folder}/photo_{upload_counter}"
            return {
                "secure_url": f"https://res.cloudinary.com/demo/image/upload/v1/{public_id}.jpg",
                "public_id": public_id,
            }

        with (
            patch.object(settings, "CLOUDINARY_CLOUD_NAME", "demo"),
            patch.object(settings, "CLOUDINARY_API_KEY", "test-key"),
            patch.object(settings, "CLOUDINARY_API_SECRET", "test-secret"),
            patch("cloudinary.uploader.upload", side_effect=fake_upload) as mock_upload,
            patch("cloudinary.uploader.destroy", return_value={"result": "ok"}) as mock_destroy,
        ):
            res = self.client.post(
                f"/api/v1/properties/{self.property_id}/images",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
                files=[
                    ("files", ("front.png", png_bytes, "image/png")),
                    ("files", ("bedroom.jpg", jpeg_bytes, "image/jpeg")),
                    ("files", ("garden.webp", webp_bytes, "image/webp")),
                ],
            )
            self.assertEqual(res.status_code, 201, res.text)
            self.assertEqual(mock_upload.call_count, 3)

            images = res.json()["images"]
            self.assertEqual(len(images), 3)
            self.assertTrue(images[0]["is_primary"])
            self.assertFalse(images[1]["is_primary"])
            self.assertEqual([img["display_order"] for img in images], [0, 1, 2])

            # Verify property detail exposes uploaded images
            detail = self.client.get(f"/api/v1/properties/{self.property_id}")
            self.assertEqual(detail.status_code, 200)
            self.assertEqual(len(detail.json()["images"]), 3)

            # Promote second image to primary
            second_id = images[1]["id"]
            primary_res = self.client.patch(
                f"/api/v1/properties/{self.property_id}/images/{second_id}/primary",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
            )
            self.assertEqual(primary_res.status_code, 200, primary_res.text)
            updated_images = primary_res.json()["images"]
            self.assertEqual(updated_images[0]["id"], second_id)
            self.assertTrue(updated_images[0]["is_primary"])

            # Reorder images
            reversed_ids = [img["id"] for img in reversed(updated_images)]
            reorder_res = self.client.put(
                f"/api/v1/properties/{self.property_id}/images/reorder",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
                json={"image_ids": reversed_ids},
            )
            self.assertEqual(reorder_res.status_code, 200, reorder_res.text)

            # Delete current primary image and verify next image is promoted
            del_res = self.client.delete(
                f"/api/v1/properties/{self.property_id}/images/{second_id}",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
            )
            self.assertEqual(del_res.status_code, 200, del_res.text)
            mock_destroy.assert_called_once()
            remaining = del_res.json()["images"]
            self.assertEqual(len(remaining), 2)
            self.assertTrue(any(img["is_primary"] for img in remaining))

    def test_file_type_and_size_validation(self) -> None:
        with (
            patch.object(settings, "CLOUDINARY_CLOUD_NAME", "demo"),
            patch.object(settings, "CLOUDINARY_API_KEY", "test-key"),
            patch.object(settings, "CLOUDINARY_API_SECRET", "test-secret"),
        ):
            # Disallowed extension / MIME type
            bad_type = self.client.post(
                f"/api/v1/properties/{self.property_id}/images",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
                files=[("files", ("document.pdf", b"%PDF-1.4", "application/pdf"))],
            )
            self.assertEqual(bad_type.status_code, 400)
            self.assertIn("Unsupported file type", bad_type.json()["detail"])

            # Spoofed extension with invalid image bytes
            spoofed = self.client.post(
                f"/api/v1/properties/{self.property_id}/images",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
                files=[("files", ("fake.png", b"not-really-a-png", "image/png"))],
            )
            self.assertEqual(spoofed.status_code, 400)

            # Empty file rejected
            empty_res = self.client.post(
                f"/api/v1/properties/{self.property_id}/images",
                headers={"Authorization": f"Bearer {self.owner1_token}"},
                files=[("files", ("empty.png", b"", "image/png"))],
            )
            self.assertEqual(empty_res.status_code, 400)

            # Oversized file rejected with 413
            valid_png = _make_test_image_bytes("PNG")
            with patch.object(settings, "MAX_IMAGE_SIZE_MB", 0):
                oversized = self.client.post(
                    f"/api/v1/properties/{self.property_id}/images",
                    headers={"Authorization": f"Bearer {self.owner1_token}"},
                    files=[("files", ("big.png", valid_png, "image/png"))],
                )
                self.assertEqual(oversized.status_code, 413)

    def test_only_property_owner_can_upload_or_manage_images(self) -> None:
        valid_png = _make_test_image_bytes("PNG")
        for token in (self.owner2_token, self.customer_token):
            res = self.client.post(
                f"/api/v1/properties/{self.property_id}/images",
                headers={"Authorization": f"Bearer {token}"},
                files=[("files", ("room.png", valid_png, "image/png"))],
            )
            self.assertEqual(res.status_code, 403)


if __name__ == "__main__":
    unittest.main()
