from hashlib import sha256
from io import BytesIO
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import text

from app.api.dependencies import CurrentIdentity
from app.core.config import get_settings
from app.repositories.phase_c import ensure_profile, get_row
from app.services.database import transaction
from app.services.storage import StorageUnavailable, signed_read_url, upload_private_object

router = APIRouter(tags=["private media"])
# Operational memory guard only. Product file-size/count policy remains pending.
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000


def _sanitize_image(raw: bytes) -> tuple[bytes, int, int]:
    try:
        with Image.open(BytesIO(raw)) as opened:
            opened.verify()
        with Image.open(BytesIO(raw)) as opened:
            if opened.width * opened.height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="image_exceeds_operational_dimension_guard")
            image = ImageOps.exif_transpose(opened).convert("RGB")
            width, height = image.size
            output = BytesIO()
            image.save(output, format="JPEG", quality=88, optimize=True)
            sanitized = output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(status_code=422, detail="invalid_image_content") from exc
    if not sanitized or len(sanitized) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="image_exceeds_operational_upload_guard")
    return sanitized, width, height


def _store_image(raw: bytes, file_name: str, donation_id, allocation_id,
                 organization_id, purpose: str, identity: CurrentIdentity):
    if not identity.access_token:
        raise HTTPException(503, "storage_user_token_unavailable")
    settings = get_settings()
    bucket = settings.supabase_storage_bucket
    if not bucket or not settings.supabase_url or not settings.supabase_publishable_key:
        raise HTTPException(503, "storage_not_configured")
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "image_exceeds_operational_upload_guard")
    sanitized, width, height = _sanitize_image(raw)
    media_id = uuid4()
    object_key = f"org/{organization_id}/media/{media_id}.jpg"
    clean_name = (file_name.rsplit("/", 1)[-1].rsplit("\\", 1)[-1] or "upload")[:255]

    with transaction(identity) as connection:
        ensure_profile(connection, identity.user_id, identity.email)
        metadata = connection.execute(text("""
            INSERT INTO public.media
                (id, owner_organization_id, uploaded_by_user_id, donation_id,
                 allocation_id, purpose, bucket_id, object_key, file_name)
            VALUES (:id, :org, :user, :donation, :allocation, :purpose, :bucket, :key, :name)
            RETURNING *
        """), {"id": media_id, "org": organization_id, "user": identity.user_id,
                "donation": donation_id, "allocation": allocation_id, "purpose": purpose,
                "bucket": bucket, "key": object_key, "name": clean_name}).mappings().one()

    try:
        upload_private_object(settings, identity.access_token, bucket, object_key, sanitized)
    except StorageUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc

    with transaction(identity) as connection:
        result = connection.execute(text("""
            SELECT * FROM public.verify_media_upload(
                :id, :byte_length, :checksum, :width, :height
            )
        """), {"id": media_id, "byte_length": len(sanitized),
                "checksum": sha256(sanitized).hexdigest(), "width": width, "height": height})
        row = result.mappings().first()
    if row is None:
        raise HTTPException(503, "media_validation_unavailable")
    return dict(row)


@router.post("/donations/{donation_id}/images", status_code=status.HTTP_201_CREATED)
async def upload_donation_images(donation_id: UUID, identity: CurrentIdentity,
                                 files: list[UploadFile] = File(...)):
    if not files:
        raise HTTPException(422, "at_least_one_image_required")
    if len(files) > 5:
        raise HTTPException(413, "image_count_exceeds_operational_guard")
    with transaction(identity) as connection:
        donation = get_row(connection, "donations", donation_id)
    if donation is None:
        raise HTTPException(404, "donation_not_found")
    saved = []
    for upload in files:
        raw = await upload.read(MAX_IMAGE_BYTES + 1)
        if len(raw) > MAX_IMAGE_BYTES:
            raise HTTPException(413, "image_exceeds_operational_upload_guard")
        saved.append(_store_image(raw, upload.filename or "upload", donation_id, None,
                                  donation["donor_organization_id"], "donation_image", identity))
    return saved


@router.post("/donations/{donation_id}/safety-evidence", status_code=status.HTTP_201_CREATED)
async def upload_safety_evidence(donation_id: UUID, identity: CurrentIdentity,
                                 file: UploadFile = File(...)):
    with transaction(identity) as connection:
        donation = get_row(connection, "donations", donation_id)
    if donation is None:
        raise HTTPException(404, "donation_not_found")
    raw = await file.read(MAX_IMAGE_BYTES + 1)
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "image_exceeds_operational_upload_guard")
    return _store_image(raw, file.filename or "evidence", donation_id, None,
                        donation["donor_organization_id"], "safety_evidence", identity)


@router.post("/allocations/{allocation_id}/proofs", status_code=status.HTTP_201_CREATED)
async def upload_tracking_proof(allocation_id: UUID, identity: CurrentIdentity,
                                file: UploadFile = File(...)):
    with transaction(identity) as connection:
        allocation = get_row(connection, "donation_allocations", allocation_id)
    if allocation is None:
        raise HTTPException(404, "allocation_not_found")
    raw = await file.read(MAX_IMAGE_BYTES + 1)
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "image_exceeds_operational_upload_guard")
    return _store_image(raw, file.filename or "proof", None, allocation_id,
                        allocation["recipient_organization_id"], "tracking_proof", identity)


@router.get("/media/{media_id}")
def get_media(media_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = get_row(connection, "media", media_id)
    if row is None:
        raise HTTPException(404, "media_not_found")
    return row


@router.get("/media/{media_id}/access")
def get_media_access(media_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = get_row(connection, "media", media_id)
    if row is None or row["lifecycle_status"] != "active":
        raise HTTPException(404, "media_not_found")
    if row.get("scan_status") != "clean":
        raise HTTPException(409, "media_scan_not_clean")
    try:
        url = signed_read_url(get_settings(), identity.access_token or "", row["bucket_id"], row["object_key"])
    except StorageUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    return {"media_id": media_id, "url": url, "expires_in_seconds": 60}


@router.post("/media/{media_id}/withdraw")
def withdraw_media(media_id: UUID, payload: dict, identity: CurrentIdentity):
    reason = payload.get("reason") if isinstance(payload, dict) else None
    if not isinstance(reason, str) or not reason.strip() or len(reason) > 4000:
        raise HTTPException(422, "withdrawal_reason_required")
    with transaction(identity) as connection:
        row = connection.execute(text("SELECT * FROM public.withdraw_media(:id,:reason)"),
                                 {"id": media_id, "reason": reason}).mappings().first()
    return dict(row) if row else None
