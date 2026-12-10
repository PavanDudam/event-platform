"""Image storage behind one interface: local disk in dev, Cloudinary in production
(free hosts have ephemeral disks, so local files would vanish on redeploy)."""

import secrets
from pathlib import Path
from typing import Protocol

from app.core.config import get_settings
from app.core.errors import ValidationFailed

MAX_IMAGE_BYTES = 2 * 1024 * 1024

# Checked against the file's first bytes, not the client-sent content type, which can lie.
_MAGIC = {
    b"\xff\xd8\xff": "jpg",
    b"\x89PNG\r\n\x1a\n": "png",
}


def detect_image_type(data: bytes) -> str | None:
    for magic, ext in _MAGIC.items():
        if data.startswith(magic):
            return ext
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def validate_image(data: bytes, field: str) -> str:
    """Return the file extension, or raise a 422 naming the form field."""
    if not data:
        raise ValidationFailed("Invalid image.", fields={field: "The file is empty."})
    if len(data) > MAX_IMAGE_BYTES:
        raise ValidationFailed("Invalid image.", fields={field: "Image must be 2 MB or smaller."})
    ext = detect_image_type(data)
    if ext is None:
        raise ValidationFailed("Invalid image.", fields={field: "Only JPEG, PNG or WebP images are allowed."})
    return ext


class Storage(Protocol):
    def upload(self, data: bytes, ext: str, folder: str) -> str: ...


class LocalStorage:
    def upload(self, data: bytes, ext: str, folder: str) -> str:
        settings = get_settings()
        name = f"{secrets.token_hex(16)}.{ext}"
        target = Path(settings.upload_dir) / folder
        target.mkdir(parents=True, exist_ok=True)
        (target / name).write_bytes(data)
        return f"{settings.public_api_url}/uploads/{folder}/{name}"


class CloudinaryStorage:
    def upload(self, data: bytes, ext: str, folder: str) -> str:
        import cloudinary.uploader  # reads CLOUDINARY_URL from the environment

        result = cloudinary.uploader.upload(data, folder=f"event-platform/{folder}", resource_type="image")
        return result["secure_url"]


def get_storage() -> Storage:
    return CloudinaryStorage() if get_settings().storage_backend == "cloudinary" else LocalStorage()


def save_image(data: bytes, field: str, folder: str) -> str:
    ext = validate_image(data, field)
    return get_storage().upload(data, ext, folder)
