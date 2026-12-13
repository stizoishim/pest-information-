import struct
from typing import Optional

from app.core.exceptions import AppError

ALLOWED_MIME_TYPES = {
    "image/jpeg": "image/jpeg",
    "image/jpg": "image/jpeg",
    "image/png": "image/png",
    "image/webp": "image/webp",
}

ALLOWED_EXTENSIONS = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


def _sniff_valid_image_mime(data: bytes) -> Optional[str]:
    """Verify magic bytes and basic structural headers for JPEG, PNG, and WebP."""
    if len(data) < 16:
        return None

    # PNG: 8-byte signature + IHDR chunk with positive width/height
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        if len(data) < 33 or data[12:16] != b"IHDR":
            return None
        width, height = struct.unpack(">II", data[16:24])
        if width == 0 or height == 0 or width > 30000 or height > 30000:
            return None
        return "image/png"

    # JPEG: starts with FF D8 FF and contains valid frame/EOI structure
    if data[:3] == b"\xff\xd8\xff":
        # Must contain either EOI marker or a Start-Of-Frame marker beyond header
        has_eoi = b"\xff\xd9" in data[2:]
        has_sof = any(
            bytes([0xFF, marker]) in data[2:]
            for marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB)
        )
        if not (has_eoi or has_sof) or len(data) < 64:
            return None
        return "image/jpeg"

    # WebP: RIFF <4-byte size> WEBP followed by VP8 / VP8L / VP8X chunk
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        if len(data) < 24 or data[12:16] not in (b"VP8 ", b"VP8L", b"VP8X"):
            return None
        return "image/webp"

    return None


def validate_uploaded_image(
    *,
    raw_bytes: bytes,
    filename: Optional[str],
    content_type: Optional[str],
    max_bytes: int,
) -> str:
    """Validate uploaded crop image format, size, and integrity. Returns canonical MIME type."""
    if not raw_bytes:
        raise AppError(
            message="The uploaded image file is empty.",
            status_code=400,
            code="empty_image",
        )

    if len(raw_bytes) > max_bytes:
        max_mb = round(max_bytes / (1024 * 1024), 1)
        raise AppError(
            message=f"Image exceeds the maximum allowed size of {max_mb} MB.",
            status_code=413,
            code="image_too_large",
        )

    normalized_ct = (content_type or "").split(";")[0].strip().lower()
    ext = ""
    if filename and "." in filename:
        ext = "." + filename.rsplit(".", 1)[-1].strip().lower()

    if normalized_ct and normalized_ct not in ALLOWED_MIME_TYPES:
        raise AppError(
            message="Unsupported image format. Please upload a JPG, JPEG, PNG, or WEBP image.",
            status_code=415,
            code="unsupported_image_format",
        )

    if ext and ext not in ALLOWED_EXTENSIONS:
        raise AppError(
            message="Unsupported file extension. Allowed formats: JPG, JPEG, PNG, and WEBP.",
            status_code=415,
            code="unsupported_image_format",
        )

    sniffed_mime = _sniff_valid_image_mime(raw_bytes)
    if sniffed_mime is None:
        raise AppError(
            message=(
                "The uploaded file is corrupted or not a valid JPG, PNG, or WEBP image."
            ),
            status_code=400,
            code="corrupted_image",
        )

    expected_mime = ALLOWED_MIME_TYPES.get(normalized_ct) or ALLOWED_EXTENSIONS.get(ext)
    if expected_mime and expected_mime != sniffed_mime:
        raise AppError(
            message=(
                f"File contents ({sniffed_mime}) do not match the declared format ({expected_mime})."
            ),
            status_code=400,
            code="corrupted_image",
        )

    return sniffed_mime
