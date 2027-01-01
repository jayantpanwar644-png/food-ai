# FoodBridge AI — Stage 10F: Private Media Scanning Design

**Current State (`0003` + `backend/app/api/routes/media.py`):**
- Private bucket `foodbridge-private-media` (`public.foodbridge_storage_config`).
- Upload pipeline validates image bytes with Pillow (`opened.verify()`), checks `MAX_IMAGE_PIXELS = 25,000,000`, strips EXIF via `ImageOps.exif_transpose(...).convert("RGB")`, re-encodes to JPEG (`MAX_IMAGE_BYTES = 10 MiB`), and calls `verify_media_upload(...)`.
- `scan_status` remains `'not_configured'`; `GET /api/media/{id}/access` returns `409 media_scan_not_clean` and `advance_tracking` rejects proof attachments (`42501 tracking_proof_not_authorized_or_clean`).

---

## 1. Lowest-Cost (₹0/month) Scanning Architecture Evaluation

- **Recommended Option (Zero Recurring Paid Infra):** Lightweight on-demand **ClamAV (`clamd` / `clamscan`)** worker running on the backend host (or triggered asynchronously on upload) using a dedicated least-privilege database function `record_media_scan_result(p_media_id uuid, p_scan_status text, p_scanner_version text)` callable only by the trusted server/scanner role (never by client JWTs).
- **Required Fail-Closed State Machine:**
  - `not_configured` / `pending` → **Inaccessible** (`409 media_scan_not_clean`, blocked from `advance_tracking` proofs).
  - `rejected` (malicious / EICAR) → **Quarantined/Blocked** permanently from signed reads and proofs, and optionally withdrawn.
  - Scanner unavailable / timeout → **Fail-closed** (stays `pending` or `not_configured`, never marked `clean`).
  - `clean` → **Accessible** strictly via short-lived (`60s`) user-scoped signed URL (`GET /api/media/{id}/access`) under existing organization/participant RLS.

*(No scanner has been deployed and no live Storage permissions were modified in Stage 10F.)*
