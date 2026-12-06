"""Tests for self-hosted multi-user auth, first-admin setup, invite codes, isolation, category icons, and Telegram pairing."""
from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.auth import clear_user_session_guards
from app.core.db import Base, get_db
from app.main import app
from app.models import Account
from app.services.telegram import handle_webhook_update
from app.services.users import resolve_owner_telegram_chat_id


def _make_client(monkeypatch):
    clear_user_session_guards()
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    owner_id = "00000000-0000-4000-8000-000000000001"
    monkeypatch.setenv("OWNER_ID", owner_id)
    monkeypatch.setenv("SAMSAKU_ENV", "development")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "setup-secret-123")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123456:ABCDEF-test-token")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "wh-secret")

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine, owner_id


def test_multi_user_setup_invite_isolation_and_category_icon(monkeypatch):
    engine, owner_id = _make_client(monkeypatch)
    try:
        # Seed a legacy account before Admin setup to prove 100% inheritance
        with Session(engine) as db:
            db.add(
                Account(
                    owner_id=owner_id,
                    code="LEGACY-BCA",
                    name="BCA Lama",
                    kind="bank",
                    opening_date=date(2026, 1, 1),
                    opening_balance=5_000_000,
                )
            )
            db.commit()

        with TestClient(app) as admin_client, TestClient(app) as member_client:
            # 1. Before setup: needs_setup is True
            s0 = admin_client.get("/v1/auth/session")
            assert s0.status_code == 200
            assert s0.json()["needs_setup"] is True
            assert s0.json()["authenticated"] is False

            # Wrong setup token rejected
            bad = admin_client.post(
                "/v1/auth/setup-admin",
                json={
                    "display_name": "Moses",
                    "email": "moses@example.com",
                    "username": "moses",
                    "password": "password123",
                    "setup_token": "wrong-token",
                },
            )
            assert bad.status_code == 401

            # 2. First Admin activation succeeds and inherits legacy account
            ok = admin_client.post(
                "/v1/auth/setup-admin",
                json={
                    "display_name": "Moses",
                    "email": "moses@example.com",
                    "username": "moses",
                    "password": "password123",
                    "setup_token": "setup-secret-123",
                },
            )
            assert ok.status_code == 201
            assert ok.json()["user"]["role"] == "admin"
            assert ok.json()["user"]["id"] == owner_id

            # Verify legacy account is visible to Admin
            accs = admin_client.get("/v1/accounts")
            assert accs.status_code == 200
            assert any(a["code"] == "LEGACY-BCA" for a in accs.json())

            # Create custom category with icon
            cat_res = admin_client.post(
                "/v1/categories",
                json={"name": "Ngopi Pagi", "kind": "expense", "icon": "coffee"},
            )
            assert cat_res.status_code == 201
            assert cat_res.json()["icon"] == "coffee"
            cat_id = cat_res.json()["id"]

            # Edit category icon
            edit_res = admin_client.patch(f"/v1/categories/{cat_id}", json={"icon": "food"})
            assert edit_res.status_code == 200
            assert edit_res.json()["icon"] == "food"

            # 3. Admin creates invite code
            inv_res = admin_client.post("/v1/auth/invites", json={"note": "Untuk Istri", "expires_days": 7})
            assert inv_res.status_code == 201
            invite_code = inv_res.json()["code"]
            assert invite_code.startswith("SAKU-")

            # 4. Member registers with invite code
            reg = member_client.post(
                "/v1/auth/register",
                json={
                    "invite_code": invite_code,
                    "display_name": "Sari",
                    "email": "sari@example.com",
                    "username": "sari",
                    "password": "memberpass123",
                },
            )
            assert reg.status_code == 201
            member_id = reg.json()["user"]["id"]
            assert member_id != owner_id
            assert reg.json()["user"]["role"] == "member"

            # Invite code cannot be reused
            reuse = member_client.post(
                "/v1/auth/register",
                json={
                    "invite_code": invite_code,
                    "display_name": "Other",
                    "email": "other@example.com",
                    "username": "other",
                    "password": "memberpass123",
                },
            )
            assert reuse.status_code == 409

            # 5. Strict Ledger Isolation: Member sees starter wallets, NEVER Admin's BCA Lama
            m_accs = member_client.get("/v1/accounts")
            assert m_accs.status_code == 200
            codes = [a["code"] for a in m_accs.json()]
            assert "LEGACY-BCA" not in codes
            assert "BANK-UTAMA" in codes
            assert "TUNAI" in codes

            # Member cannot access Admin endpoints
            assert member_client.get("/v1/auth/invites").status_code == 403
            assert member_client.get("/v1/auth/users").status_code == 403

            # 6. Per-user Telegram pairing & strict chat_id isolation
            monkeypatch.setenv("TELEGRAM_USER_ID", "999999999")
            with Session(engine) as db:
                # Before Member pairs Telegram, Member MUST NOT inherit Admin's TELEGRAM_USER_ID
                assert resolve_owner_telegram_chat_id(db, owner_id, "999999999") == "999999999"
                assert resolve_owner_telegram_chat_id(db, member_id, "999999999") == ""

            link_res = member_client.post("/v1/auth/telegram/link-code")
            assert link_res.status_code == 200
            pair_code = link_res.json()["code"]

            with Session(engine) as db:
                tg_reply = handle_webhook_update(
                    {
                        "update_id": 9001,
                        "message": {
                            "date": 1767225600,
                            "chat": {"id": 555000111, "type": "private"},
                            "from": {"id": 555000111},
                            "text": f"/start {pair_code}",
                        },
                    },
                    db,
                    secret_header="wh-secret",
                )
                assert "berhasil ditautkan" in tg_reply.get("text", "")

            me_after = member_client.get("/v1/auth/me")
            assert me_after.status_code == 200
            assert me_after.json()["user"]["has_telegram"] is True

            # 7. Admin deactivating member immediately blocks member session
            patch_m = admin_client.patch(f"/v1/auth/users/{member_id}", json={"active": False})
            assert patch_m.status_code == 200
            assert member_client.get("/v1/accounts").status_code == 401
    finally:
        app.dependency_overrides.clear()
        clear_user_session_guards()
        engine.dispose()
