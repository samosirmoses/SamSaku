"""Self-hosted multi-user authentication, invite codes, starter onboarding, and per-user Telegram pairing."""
import base64
import hashlib
import hmac
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..core.auth import (
    auth_status,
    configured_owner,
    secret_matches,
    self_hosted_dev_allowed,
    set_user_session_guard,
)
from ..models import Account, Category, InviteCode, User, UserSettings, now

PBKDF2_ITERATIONS = 260_000
_TG_PAIR_TTL_SECONDS = 600
_tg_pair_lock = threading.Lock()
_tg_pair_codes: dict[str, tuple[str, float]] = {}

STARTER_CATEGORIES: list[tuple[str, str, str, str]] = [
    ("EXP-MAKAN", "Makan & Minum", "expense", "food"),
    ("EXP-KOPI", "Kopi & Jajan", "expense", "coffee"),
    ("EXP-BELANJA", "Belanja Harian", "expense", "groceries"),
    ("EXP-TRANSPORT", "Transportasi", "expense", "transport"),
    ("EXP-BENSIN", "Bensin & Parkir", "expense", "fuel"),
    ("EXP-TAGIHAN", "Tagihan & Utilitas", "expense", "bills"),
    ("EXP-RUMAH", "Rumah & Kos", "expense", "home"),
    ("EXP-KESEHATAN", "Kesehatan", "expense", "health"),
    ("EXP-HIBURAN", "Hiburan", "expense", "entertainment"),
    ("EXP-KELUARGA", "Keluarga & Sosial", "expense", "family"),
    ("INC-GAJI", "Gaji", "income", "salary"),
    ("INC-BONUS", "Bonus & THR", "income", "bonus"),
    ("INC-FREELANCE", "Freelance & Usaha", "income", "freelance"),
]


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    s_b64 = base64.urlsafe_b64encode(salt).decode("ascii")
    h_b64 = base64.urlsafe_b64encode(dk).decode("ascii")
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${s_b64}${h_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        iterations = int(parts[1])
        salt = base64.urlsafe_b64decode(parts[2].encode("ascii"))
        expected = base64.urlsafe_b64decode(parts[3].encode("ascii"))
    except (ValueError, TypeError):
        return False
    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(computed, expected)


def serialize_user(u: User) -> dict:
    return {
        "id": u.id,
        "email": u.email,
        "username": u.username,
        "display_name": u.display_name,
        "role": u.role,
        "active": bool(u.active),
        "has_telegram": bool(u.telegram_chat_id),
        "created_at": u.created_at.isoformat() if u.created_at else None,
    }


def seed_starter_ledger(db: Session, owner_id: str) -> None:
    """Seed friendly starter wallets and curated-icon categories for brand-new users."""
    has_acc = db.scalar(select(Account.id).where(Account.owner_id == owner_id).limit(1))
    default_acc_id: str | None = None
    if not has_acc:
        bank = Account(owner_id=owner_id, code="BANK-UTAMA", name="Rekening Utama", kind="bank", currency="IDR")
        cash = Account(owner_id=owner_id, code="TUNAI", name="Tunai", kind="cash", currency="IDR")
        db.add_all([bank, cash])
        db.flush()
        default_acc_id = bank.id

    has_cat = db.scalar(select(Category.id).where(Category.owner_id == owner_id).limit(1))
    if not has_cat:
        for code, name, kind, icon in STARTER_CATEGORIES:
            db.add(Category(owner_id=owner_id, code=code, name=name, kind=kind, icon=icon, archived=False))

    has_settings = db.scalar(select(UserSettings.id).where(UserSettings.owner_id == owner_id).limit(1))
    if not has_settings:
        db.add(
            UserSettings(
                owner_id=owner_id,
                monthly_start_day=1,
                weekly_start_day=1,
                default_account_id=default_acc_id,
            )
        )
    db.flush()


def has_any_user(db: Session) -> bool:
    return db.scalar(select(User.id).limit(1)) is not None


def get_session_overview(
    db: Session,
    *,
    authorization: str = "",
    x_dev_token: str = "",
    session_cookie: str = "",
) -> dict:
    """Inspect active session and whether first-admin setup is required."""
    needs_setup = not has_any_user(db)
    status = auth_status(
        authorization=authorization,
        x_dev_token=x_dev_token,
        session_cookie=session_cookie,
        db=db,
    )
    if not status.get("authenticated"):
        return {
            "authenticated": False,
            "mode": "none",
            "needs_setup": needs_setup,
            "user": None,
        }

    owner_id = status.get("owner_id")
    user_obj = db.get(User, owner_id) if owner_id else None
    if status.get("cookie_version") == 2:
        if user_obj is None or not user_obj.active or user_obj.session_version != status.get("session_version"):
            if user_obj is not None:
                set_user_session_guard(user_obj.id, active=user_obj.active, session_version=user_obj.session_version)
            return {
                "authenticated": False,
                "mode": "none",
                "needs_setup": needs_setup,
                "user": None,
            }
        set_user_session_guard(user_obj.id, active=user_obj.active, session_version=user_obj.session_version)

    return {
        "authenticated": True,
        "mode": status["mode"],
        "needs_setup": needs_setup,
        "user": serialize_user(user_obj) if user_obj else None,
    }


def setup_first_admin(
    db: Session,
    *,
    display_name: str,
    email: str,
    username: str,
    password: str,
    setup_token: str,
) -> User:
    if has_any_user(db):
        raise HTTPException(409, "Akun Admin utama sudah diaktifkan. Silakan masuk dengan email atau username Anda.")
    if not self_hosted_dev_allowed() or not secret_matches(setup_token.strip(), "SAMSAKU_DEV_TOKEN"):
        raise HTTPException(401, "Token aktivasi server (SAMSAKU_DEV_TOKEN) tidak sesuai.")

    admin_id = configured_owner()
    user = User(
        id=admin_id,
        email=email,
        username=username,
        display_name=display_name,
        password_hash=hash_password(password),
        role="admin",
        session_version=1,
        active=True,
    )
    db.add(user)
    db.flush()
    seed_starter_ledger(db, admin_id)
    set_user_session_guard(user.id, active=True, session_version=user.session_version)
    return user


def authenticate_user(db: Session, identifier: str, password: str) -> User:
    needle = identifier.strip().lower()
    user = db.scalar(select(User).where(or_(User.email == needle, User.username == needle)))
    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(401, "Email/username atau password tidak sesuai.")
    if not user.active:
        raise HTTPException(403, "Akun Anda sedang dinonaktifkan oleh Admin.")
    set_user_session_guard(user.id, active=True, session_version=user.session_version)
    return user


def _generate_invite_code_str() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    p1 = "".join(secrets.choice(alphabet) for _ in range(4))
    p2 = "".join(secrets.choice(alphabet) for _ in range(4))
    return f"SAKU-{p1}-{p2}"


def _require_admin(db: Session, owner_id: str) -> User:
    user = db.get(User, owner_id)
    if not user or not user.active or user.role != "admin":
        raise HTTPException(403, "Akses khusus Admin.")
    return user


def require_admin(db: Session, owner_id: str) -> User:
    """Public admin role guard for admin-only routers/services."""
    return _require_admin(db, owner_id)


def create_invite_code(db: Session, admin_id: str, *, note: str = "", expires_days: int = 7) -> dict:
    _require_admin(db, admin_id)
    code_str = _generate_invite_code_str()
    for _ in range(5):
        exists = db.scalar(select(InviteCode.id).where(InviteCode.code == code_str).limit(1))
        if not exists:
            break
        code_str = _generate_invite_code_str()
    inv = InviteCode(
        code=code_str,
        created_by=admin_id,
        note=note.strip(),
        expires_at=now() + timedelta(days=expires_days),
    )
    db.add(inv)
    db.flush()
    return _serialize_invite(inv, {})


def _serialize_invite(inv: InviteCode, users_by_id: dict[str, User]) -> dict:
    used_user = users_by_id.get(inv.used_by) if inv.used_by else None
    exp = inv.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    is_expired = inv.used_at is None and exp <= datetime.now(timezone.utc)
    return {
        "id": inv.id,
        "code": inv.code,
        "note": inv.note,
        "status": "used" if inv.used_at else ("expired" if is_expired else "active"),
        "used_by_name": used_user.display_name if used_user else None,
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
        "used_at": inv.used_at.isoformat() if inv.used_at else None,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
    }


def list_invite_codes(db: Session, admin_id: str) -> list[dict]:
    _require_admin(db, admin_id)
    invites = db.scalars(select(InviteCode).order_by(InviteCode.created_at.desc()).limit(50)).all()
    user_ids = {inv.used_by for inv in invites if inv.used_by}
    users_by_id = (
        {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()} if user_ids else {}
    )
    return [_serialize_invite(inv, users_by_id) for inv in invites]


def revoke_invite_code(db: Session, admin_id: str, invite_id: str) -> None:
    _require_admin(db, admin_id)
    inv = db.get(InviteCode, invite_id)
    if not inv:
        raise HTTPException(404, "Kode undangan tidak ditemukan.")
    if inv.used_at is not None:
        raise HTTPException(409, "Kode undangan yang sudah digunakan tidak dapat dihapus.")
    db.delete(inv)
    db.flush()


def register_with_invite(
    db: Session,
    *,
    invite_code: str,
    display_name: str,
    email: str,
    username: str,
    password: str,
) -> User:
    clean_code = invite_code.strip().upper()
    inv = db.scalar(select(InviteCode).where(InviteCode.code == clean_code))
    if not inv:
        raise HTTPException(404, "Kode undangan tidak ditemukan atau tidak valid.")
    if inv.used_at is not None:
        raise HTTPException(409, "Kode undangan ini sudah pernah digunakan.")
    exp = inv.expires_at.replace(tzinfo=timezone.utc) if inv.expires_at.tzinfo is None else inv.expires_at
    if exp <= datetime.now(timezone.utc):
        raise HTTPException(410, "Kode undangan sudah kedaluwarsa. Minta kode baru ke Admin.")

    dup = db.scalar(select(User.id).where(or_(User.email == email, User.username == username)).limit(1))
    if dup:
        raise HTTPException(409, "Email atau username sudah digunakan oleh akun lain.")

    user = User(
        email=email,
        username=username,
        display_name=display_name,
        password_hash=hash_password(password),
        role="member",
        session_version=1,
        active=True,
    )
    db.add(user)
    db.flush()
    inv.used_by = user.id
    inv.used_at = now()
    seed_starter_ledger(db, user.id)
    set_user_session_guard(user.id, active=True, session_version=user.session_version)
    return user


def update_own_profile(
    db: Session,
    owner_id: str,
    *,
    display_name: str | None = None,
    current_password: str | None = None,
    new_password: str | None = None,
) -> tuple[User, bool]:
    user = db.get(User, owner_id)
    if not user:
        raise HTTPException(404, "Profil akun belum diaktifkan.")
    password_changed = False
    if display_name is not None:
        clean = display_name.strip()
        if not clean:
            raise HTTPException(422, "Nama tampilan tidak boleh kosong.")
        user.display_name = clean
    if new_password is not None:
        if not current_password or not verify_password(current_password, user.password_hash):
            raise HTTPException(401, "Password saat ini tidak sesuai.")
        user.password_hash = hash_password(new_password)
        user.session_version += 1
        password_changed = True
    db.flush()
    set_user_session_guard(user.id, active=user.active, session_version=user.session_version)
    return user, password_changed


def list_users_for_admin(db: Session, admin_id: str) -> list[dict]:
    _require_admin(db, admin_id)
    users = db.scalars(select(User).order_by(User.created_at.asc())).all()
    return [serialize_user(u) for u in users]


def patch_user_by_admin(
    db: Session,
    admin_id: str,
    target_user_id: str,
    *,
    active: bool | None = None,
    reset_password: str | None = None,
) -> dict:
    _require_admin(db, admin_id)
    target = db.get(User, target_user_id)
    if not target:
        raise HTTPException(404, "User tidak ditemukan.")
    if target.id == admin_id and active is False:
        raise HTTPException(409, "Admin tidak dapat menonaktifkan akunnya sendiri.")
    if active is not None:
        target.active = active
        if not active:
            target.session_version += 1
    if reset_password is not None:
        target.password_hash = hash_password(reset_password)
        target.session_version += 1
    db.flush()
    set_user_session_guard(target.id, active=target.active, session_version=target.session_version)
    return serialize_user(target)


def create_telegram_link_code(user_id: str) -> dict:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    code = "".join(secrets.choice(alphabet) for _ in range(6))
    expires_at = time.time() + _TG_PAIR_TTL_SECONDS
    with _tg_pair_lock:
        now_ts = time.time()
        expired = [k for k, (_, exp) in _tg_pair_codes.items() if exp <= now_ts]
        for k in expired:
            _tg_pair_codes.pop(k, None)
        _tg_pair_codes[code] = (user_id, expires_at)
    return {"code": code, "expires_in_seconds": _TG_PAIR_TTL_SECONDS}


def consume_telegram_link_code(db: Session, code: str, chat_id: str) -> User | None:
    clean = code.strip().upper()
    with _tg_pair_lock:
        item = _tg_pair_codes.get(clean)
        if not item:
            return None
        user_id, exp = item
        if exp <= time.time():
            _tg_pair_codes.pop(clean, None)
            return None
        _tg_pair_codes.pop(clean, None)

    user = db.get(User, user_id)
    if not user or not user.active:
        return None
    other = db.scalar(select(User).where(User.telegram_chat_id == chat_id, User.id != user.id))
    if other:
        other.telegram_chat_id = None
        db.flush()
    user.telegram_chat_id = chat_id
    db.flush()
    return user


def unlink_telegram(db: Session, owner_id: str) -> dict:
    user = db.get(User, owner_id)
    if not user:
        raise HTTPException(404, "Profil akun tidak ditemukan.")
    user.telegram_chat_id = None
    db.flush()
    return serialize_user(user)


def count_users(db: Session) -> int:
    return int(db.scalar(select(func.count(User.id))) or 0)


def get_user_profile(db: Session, owner_id: str) -> dict | None:
    user = db.get(User, owner_id)
    return serialize_user(user) if user else None


def resolve_owner_telegram_chat_id(db: Session, owner_id: str, env_fallback: str = "") -> str:
    """Resolve private Telegram chat_id strictly per owner_id without leaking across users."""
    user = db.get(User, owner_id)
    if user is not None and user.telegram_chat_id:
        return user.telegram_chat_id.strip()
    try:
        primary_id = configured_owner()
    except HTTPException:
        primary_id = ""
    if owner_id == primary_id:
        return env_fallback.strip()
    return ""
