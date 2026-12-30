"""Small Supabase Storage REST adapter; it never accepts a service-role key."""

import json
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from app.core.config import Settings


class StorageUnavailable(RuntimeError):
    pass


def _request(settings: Settings, access_token: str, method: str, path: str,
             body: bytes | None = None, content_type: str | None = None) -> bytes:
    if not settings.supabase_url or not settings.supabase_publishable_key:
        raise StorageUnavailable("storage_not_configured")
    url = settings.supabase_url.rstrip("/") + "/storage/v1/" + path.lstrip("/")
    headers = {
        "Authorization": f"Bearer {access_token}",
        "apikey": settings.supabase_publishable_key,
    }
    if content_type:
        headers["Content-Type"] = content_type
    request = Request(url, data=body, headers=headers, method=method)
    try:
        with urlopen(request, timeout=15) as response:
            return response.read()
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        # Do not return provider text: it may contain object keys or internals.
        raise StorageUnavailable("storage_request_failed") from exc


def upload_private_object(settings: Settings, access_token: str, bucket: str,
                          object_key: str, content: bytes) -> None:
    _request(settings, access_token, "POST",
             f"object/{quote(bucket, safe='')}/{quote(object_key, safe='/')}",
             content, "image/jpeg")


def signed_read_url(settings: Settings, access_token: str, bucket: str,
                    object_key: str, expires_in: int = 60) -> str:
    body = json.dumps({"expiresIn": expires_in}, separators=(",", ":")).encode()
    raw = _request(settings, access_token, "POST",
                   f"object/sign/{quote(bucket, safe='')}/{quote(object_key, safe='/')}",
                   body, "application/json")
    try:
        result = json.loads(raw)
        signed = result.get("signedURL") or result.get("signedUrl")
        if not isinstance(signed, str) or not signed:
            raise ValueError("missing_signed_url")
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise StorageUnavailable("storage_response_invalid") from exc
    if signed.startswith("http://") or signed.startswith("https://"):
        return signed
    return settings.supabase_url.rstrip("/") + (signed if signed.startswith("/") else "/" + signed)
