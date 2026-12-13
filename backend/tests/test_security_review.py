"""Security review regressions: revoked sessions after restart, backup gzip bomb, cross-owner restore references."""
import gzip
import json
import os
import zlib

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import clear_user_session_guards
from app.core.rate_limit import reset_rate_limiters
from app.main import app
from app.models import Account, Transaction
from app.services.backup_export import (
    BACKUP_MAGIC,
    MAX_SNAPSHOT_JSON_BYTES,
    _bounded_gunzip,
    _derive_key,
    encrypt_snapshot_bytes,
)
from tests.test_multi_user_auth import _make_client

PASSPHRASE = "uji-keamanan-2026"


def _admin_and_member(admin: TestClient, member: TestClient) -> str:
    ok = admin.post(
        "/v1/auth/setup-admin",
        json={
            "display_name": "Admin",
            "email": "admin@example.com",
            "username": "admin1",
            "password": "password123",
            "setup_token": "setup-secret-123",
        },
    )
    assert ok.status_code == 201, ok.text
    code = admin.post("/v1/auth/invites", json={"note": "uji", "expires_days": 7}).json()["code"]
    reg = member.post(
        "/v1/auth/register",
        json={
            "invite_code": code,
            "display_name": "Member",
            "email": "member@example.com",
            "username": "member1",
            "password": "memberpass123",
        },
    )
    assert reg.status_code == 201, reg.text
    return reg.json()["user"]["id"]


@pytest.fixture
def two_users(monkeypatch):
    reset_rate_limiters()
    engine, owner_id = _make_client(monkeypatch)
    try:
        with TestClient(app) as admin, TestClient(app) as member:
            member_id = _admin_and_member(admin, member)
            yield engine, owner_id, admin, member, member_id
    finally:
        app.dependency_overrides.clear()
        clear_user_session_guards()
        reset_rate_limiters()
        engine.dispose()


def test_deactivated_member_stays_out_after_api_restart(two_users):
    _engine, _owner_id, admin, member, member_id = two_users
    assert admin.patch(f"/v1/auth/users/{member_id}", json={"active": False}).status_code == 200
    assert member.get("/v1/accounts").status_code == 401

    clear_user_session_guards()  # API restart: in-memory guard cache is empty again

    assert member.get("/v1/accounts").status_code == 401
    assert member.get("/v1/auth/me").status_code == 401


def test_old_cookie_after_password_change_stays_revoked_after_restart(two_users):
    _engine, _owner_id, _admin, member, _member_id = two_users
    stolen = member.cookies.get("samsaku_session")
    changed = member.patch(
        "/v1/auth/me", json={"current_password": "memberpass123", "new_password": "memberpass456"}
    )
    assert changed.status_code == 200 and changed.json()["password_changed"] is True

    clear_user_session_guards()

    with TestClient(app) as thief:
        thief.cookies.set("samsaku_session", stolen, path="/v1")
        assert thief.get("/v1/accounts").status_code == 401
    # The member's fresh cookie still works after the restart.
    assert member.get("/v1/accounts").status_code == 200


def test_active_sessions_survive_api_restart(two_users):
    _engine, _owner_id, admin, member, _member_id = two_users
    clear_user_session_guards()
    assert admin.get("/v1/accounts").status_code == 200
    assert member.get("/v1/accounts").status_code == 200
    assert member.get("/v1/auth/session").json()["authenticated"] is True


def _encrypt_raw(compressed: bytes) -> bytes:
    salt, nonce = os.urandom(16), os.urandom(12)
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    return BACKUP_MAGIC + salt + nonce + AESGCM(_derive_key(PASSPHRASE, salt)).encrypt(nonce, compressed, BACKUP_MAGIC)


def test_bounded_gunzip_rejects_oversized_and_truncated_payloads():
    payload = b"x" * 10_000
    assert _bounded_gunzip(gzip.compress(payload), 10_000) == payload
    with pytest.raises(ValueError):
        _bounded_gunzip(gzip.compress(payload), 9_999)
    with pytest.raises(ValueError):
        _bounded_gunzip(gzip.compress(payload)[:-12], 10_000)


def test_backup_gzip_bomb_is_rejected_without_inflating(two_users):
    _engine, _owner_id, _admin, member, _member_id = two_users
    deflater = zlib.compressobj(9, zlib.DEFLATED, 16 + zlib.MAX_WBITS)
    chunk = b"\0" * (1024 * 1024)
    parts = [deflater.compress(chunk) for _ in range(MAX_SNAPSHOT_JSON_BYTES // len(chunk) + 8)]
    bomb = _encrypt_raw(b"".join(parts) + deflater.flush())
    assert len(bomb) < 1024 * 1024  # tiny upload that would inflate past the limit

    res = member.post(
        "/v1/backups/verify",
        data={"passphrase": PASSPHRASE},
        files={"file": ("bomb.samsaku.enc", bomb, "application/octet-stream")},
    )
    assert res.status_code == 422
    assert "melebihi batas" in res.json()["detail"]


def test_restore_rejects_references_to_another_users_rows(two_users):
    engine, owner_id, _admin, member, member_id = two_users
    with Session(engine) as db:
        victim_account = db.scalar(select(Account.id).where(Account.owner_id == owner_id))
        cat_rows = member.get("/v1/categories").json()
    expense_cat = next(c["id"] for c in cat_rows if c["kind"] == "expense")
    snapshot = {
        "format": "samsaku-ledger-snapshot",
        "version": "3.3.0",
        "owner_id": member_id,
        "data": {
            "categories": [{"id": expense_cat, "code": "EXP-X", "name": "X", "kind": "expense"}],
            "transactions": [
                {
                    "id": "tx-foreign-ref",
                    "date": "2026-04-01",
                    "kind": "expense",
                    "account_id": victim_account,
                    "amount": 1000,
                    "category_id": expense_cat,
                    "description": "nyasar",
                }
            ],
        },
    }
    blob = encrypt_snapshot_bytes(json.loads(json.dumps(snapshot)), PASSPHRASE)
    res = member.post(
        "/v1/backups/restore",
        data={"passphrase": PASSPHRASE, "confirmation": "PULIHKAN DATA"},
        files={"file": ("x.samsaku.enc", blob, "application/octet-stream")},
    )
    assert res.status_code == 422
    assert "transactions.account_id" in res.json()["detail"]
    with Session(engine) as db:
        assert db.get(Transaction, "tx-foreign-ref") is None
        # Member's own ledger was not wiped by the rejected restore.
        assert db.scalar(select(Account.id).where(Account.owner_id == member_id)) is not None
