"""Authentication helpers for Supabase JWKS JWT, self-hosted dev token, and multi-user HttpOnly session cookies."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Cookie, Depends, Header, HTTPException, Request
from jwt import PyJWKClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import DEFAULT_OWNER_ID, is_production
from .db import SessionLocal, get_db

SESSION_COOKIE_NAME = "samsaku_session"
SESSION_TTL_SECONDS = 90 * 24 * 3600  # 90 days
_SESSION_DOMAIN_SEP = b"samsaku-session-v1:"
_guard_lock = threading.Lock()
_user_guard_cache: dict[str, tuple[bool, int]] = {}


def configured_owner() -> str:
    raw = os.getenv("OWNER_ID", "").strip()
    if not raw:
        return DEFAULT_OWNER_ID
    try:
        return str(UUID(raw))
    except ValueError:
        raise HTTPException(503, "Pemilik aplikasi belum dikonfigurasi.")


def self_hosted_dev_allowed() -> bool:
    return not is_production() or not os.getenv("OWNER_ID", "").strip()


def secret_matches(actual: str, name: str) -> bool:
    expected = os.getenv(name)
    return bool(actual and expected and secrets.compare_digest(actual.encode(), expected.encode()))


def _session_signing_key() -> bytes | None:
    secret = (os.getenv("SAMSAKU_SESSION_SECRET") or os.getenv("SAMSAKU_DEV_TOKEN") or "").strip()
    if not secret:
        return None
    return _SESSION_DOMAIN_SEP + secret.encode("utf-8")


def set_user_session_guard(user_id: str, *, active: bool, session_version: int) -> None:
    with _guard_lock:
        _user_guard_cache[user_id] = (bool(active), int(session_version))


def clear_user_session_guards() -> None:
    with _guard_lock:
        _user_guard_cache.clear()


def _load_user_guard(user_id: str, db: Session | None) -> tuple[bool, int] | None:
    """Read (active, session_version) from the users table; None when the lookup itself fails."""
    from ..models import User  # lazy: models import core.db, keep core.auth import-light

    def read(session: Session) -> tuple[bool, int]:
        row = session.execute(select(User.active, User.session_version).where(User.id == user_id)).first()
        # A deleted user keeps no session: (False, 0) never matches a signed v2 cookie (sv >= 1).
        return (bool(row[0]), int(row[1])) if row else (False, 0)

    try:
        if db is not None:
            return read(db)
        with SessionLocal() as session:
            return read(session)
    except Exception:
        return None


def _check_user_guard(user_id: str, session_version: int, db: Session | None = None) -> bool:
    with _guard_lock:
        entry = _user_guard_cache.get(user_id)
    if entry is None:
        # Cache is process memory: after a restart it is empty. Never trust a v2 cookie
        # without checking the database, or revoked/deactivated sessions come back to life.
        entry = _load_user_guard(user_id, db)
        if entry is None:
            return False
        set_user_session_guard(user_id, active=entry[0], session_version=entry[1])
    active, expected_sv = entry
    return active and session_version == expected_sv


def _b64u_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode((text + pad).encode("ascii"))


def issue_session_cookie(
    owner_id: str,
    *,
    role: str = "admin",
    session_version: int = 1,
    version: int = 2,
    ttl_seconds: int = SESSION_TTL_SECONDS,
) -> str:
    """Create a stateless HMAC-SHA256 signed session cookie (v1 single-owner or v2 multi-user)."""
    key = _session_signing_key()
    if key is None:
        raise HTTPException(503, "Token akses server belum dikonfigurasi.")
    now = int(time.time())
    if version == 1:
        payload: dict = {"v": 1, "sub": owner_id, "iat": now, "exp": now + max(60, int(ttl_seconds))}
    else:
        payload = {
            "v": 2,
            "sub": owner_id,
            "role": role,
            "sv": int(session_version),
            "iat": now,
            "exp": now + max(60, int(ttl_seconds)),
        }
    body = _b64u_encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    sig = _b64u_encode(hmac.new(key, body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}.{sig}"


def verify_session_cookie_payload(cookie_value: str, db: Session | None = None) -> dict | None:
    """Validate an HttpOnly session cookie and return its decoded payload if valid, else None."""
    if not cookie_value or "." not in cookie_value:
        return None
    key = _session_signing_key()
    if key is None:
        return None
    parts = cookie_value.split(".", 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return None
    body, sig = parts
    expected_sig = _b64u_encode(hmac.new(key, body.encode("ascii"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig.encode("ascii"), expected_sig.encode("ascii")):
        return None
    try:
        data = json.loads(_b64u_decode(body).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None
    if not isinstance(data, dict):
        return None
    exp = data.get("exp")
    if not isinstance(exp, int) or exp <= int(time.time()):
        return None
    ver = data.get("v")
    sub = data.get("sub")
    if not isinstance(sub, str) or not sub:
        return None
    if ver == 1:
        if not self_hosted_dev_allowed():
            return None
        try:
            expected_owner = configured_owner()
        except HTTPException:
            return None
        if sub != expected_owner:
            return None
        return data
    if ver == 2:
        sv = data.get("sv")
        if not isinstance(sv, int) or sv < 1:
            return None
        if not _check_user_guard(sub, sv, db):
            return None
        return data
    return None


def verify_session_cookie(cookie_value: str, db: Session | None = None) -> str | None:
    """Validate an HttpOnly session cookie and return owner_id if valid, else None."""
    data = verify_session_cookie_payload(cookie_value, db)
    if not data:
        return None
    return str(data["sub"])


def request_is_https(request: Request) -> bool:
    proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    if proto == "https":
        return True
    if request.url.scheme == "https":
        return True
    return is_production()


@lru_cache(maxsize=2)
def jwks(url: str) -> PyJWKClient:
    return PyJWKClient(url + "/auth/v1/.well-known/jwks.json", timeout=5)


def verify_owner(
    authorization: str = "",
    x_dev_token: str = "",
    session_cookie: str = "",
    db: Session | None = None,
) -> str:
    cookie_owner = verify_session_cookie(session_cookie, db)
    if cookie_owner:
        return cookie_owner
    user_id = configured_owner()
    if self_hosted_dev_allowed() and secret_matches(x_dev_token, "SAMSAKU_DEV_TOKEN"):
        return user_id
    base = os.getenv("SUPABASE_URL", "").rstrip("/")
    if not authorization.startswith("Bearer ") or not base.startswith("https://"):
        raise HTTPException(401, "Silakan masuk dengan akun Anda.")
    token = authorization[7:]
    try:
        key = jwks(base).get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=base + "/auth/v1",
            options={"require": ["sub", "exp", "aud", "iss"]},
        )
    except (jwt.PyJWTError, ValueError):
        raise HTTPException(401, "Sesi kedaluwarsa atau tidak valid.")
    if claims["sub"] != user_id:
        raise HTTPException(403, "Akun ini tidak memiliki akses.")
    return user_id


def auth_status(
    authorization: str = "",
    x_dev_token: str = "",
    session_cookie: str = "",
    db: Session | None = None,
) -> dict:
    """Inspect current credentials without raising 401 (used by GET /v1/auth/session)."""
    payload = verify_session_cookie_payload(session_cookie, db)
    if payload:
        return {
            "authenticated": True,
            "mode": "cookie",
            "owner_id": payload["sub"],
            "cookie_version": payload.get("v", 1),
            "session_version": payload.get("sv"),
        }
    try:
        user_id = configured_owner()
    except HTTPException:
        return {"authenticated": False, "mode": "none"}
    if self_hosted_dev_allowed() and secret_matches(x_dev_token, "SAMSAKU_DEV_TOKEN"):
        return {"authenticated": True, "mode": "token", "owner_id": user_id}
    if authorization.startswith("Bearer "):
        try:
            verify_owner(authorization=authorization)
            return {"authenticated": True, "mode": "supabase", "owner_id": user_id}
        except HTTPException:
            return {"authenticated": False, "mode": "none"}
    return {"authenticated": False, "mode": "none"}


def owner(
    authorization: str = Header(""),
    x_dev_token: str = Header(""),
    session_cookie: str = Cookie(default="", alias=SESSION_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> str:
    cookie_val = session_cookie if isinstance(session_cookie, str) else ""
    return verify_owner(
        authorization=authorization,
        x_dev_token=x_dev_token,
        session_cookie=cookie_val,
        db=db,
    )
