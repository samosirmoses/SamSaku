"""Tests for Antigravity CLI integration, Admin setup routes, OCR provider routing, and Telegram AI fallback."""
from io import BytesIO
from types import SimpleNamespace

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.auth import clear_user_session_guards
from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Category, Transaction
from app.services import antigravity as agy_svc
from app.services import antigravity_ai as agy_ai
from app.services import ocr as ocr_svc
from app.services import telegram as tg_svc


def _make_sample_jpeg() -> bytes:
    im = Image.new("RGB", (64, 64), color=(240, 235, 220))
    buf = BytesIO()
    im.save(buf, format="JPEG")
    return buf.getvalue()


def _make_env(monkeypatch, tmp_path):
    clear_user_session_guards()
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    owner_id = "00000000-0000-4000-8000-000000000001"
    monkeypatch.setenv("OWNER_ID", owner_id)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "setup-secret-123")
    monkeypatch.setenv("SAMSAKU_AI_CONFIG_PATH", str(tmp_path / "samsaku-ai.json"))
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "tg-secret")
    monkeypatch.setenv("TELEGRAM_USER_ID", "777001")

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine, owner_id


def _create_admin_and_member(client: TestClient):
    setup = client.post(
        "/v1/auth/setup-admin",
        json={
            "display_name": "Admin Utama",
            "email": "admin@samsaku.test",
            "username": "adminutama",
            "password": "AdminPassword123",
            "setup_token": "setup-secret-123",
        },
    )
    assert setup.status_code == 201
    admin_cookie = setup.cookies.get("samsaku_session")
    assert admin_cookie

    inv = client.post("/v1/auth/invites", json={"note": "anggota", "expires_days": 7})
    assert inv.status_code == 201
    code = inv.json()["code"]

    reg = client.post(
        "/v1/auth/register",
        json={
            "invite_code": code,
            "display_name": "Anggota Biasa",
            "email": "member@samsaku.test",
            "username": "anggotabiasa",
            "password": "MemberPassword123",
        },
    )
    assert reg.status_code == 201
    member_cookie = reg.cookies.get("samsaku_session")
    assert member_cookie
    return admin_cookie, member_cookie


def test_antigravity_routes_enforce_admin_only_and_persist_config(tmp_path, monkeypatch):
    _make_env(monkeypatch, tmp_path)
    monkeypatch.setattr(agy_svc, "find_agy_bin", lambda: "/usr/local/bin/agy")
    monkeypatch.setattr(agy_svc, "check_login_status", lambda *a, **kw: False)
    try:
        client = TestClient(app)
        admin_cookie, member_cookie = _create_admin_and_member(client)

        # Non-admin member is blocked from all Antigravity admin routes.
        client.cookies.set("samsaku_session", member_cookie)
        assert client.get("/v1/admin/antigravity/status").status_code == 403
        assert client.patch("/v1/admin/antigravity/config", json={"provider": "antigravity"}).status_code == 403
        assert client.post("/v1/admin/antigravity/install").status_code == 403
        assert client.post("/v1/admin/antigravity/login/start").status_code == 403
        assert client.post("/v1/admin/antigravity/login/code", json={"code": "123456"}).status_code == 403
        assert client.post("/v1/admin/antigravity/logout").status_code == 403
        assert client.post("/v1/admin/antigravity/test").status_code == 403

        # Admin can inspect default status and update config.
        client.cookies.set("samsaku_session", admin_cookie)
        res = client.get("/v1/admin/antigravity/status")
        assert res.status_code == 200
        body = res.json()
        assert body["installed"] is True
        assert body["authenticated"] is False
        assert body["provider"] == "auto"
        assert body["model"] == "gemini-4-hydrogen"
        assert body["telegram_text_fallback"] is True

        upd = client.patch(
            "/v1/admin/antigravity/config",
            json={"provider": "antigravity", "model": "gemini-4-hydrogen", "telegram_text_fallback": False},
        )
        assert upd.status_code == 200
        assert upd.json()["provider"] == "antigravity"
        assert upd.json()["model"] == "gemini-4-hydrogen"
        assert upd.json()["telegram_text_fallback"] is False

        bad_model = client.patch("/v1/admin/antigravity/config", json={"model": "bad model!@#"})
        assert bad_model.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_antigravity_test_connection_and_json_unwrapping(tmp_path, monkeypatch):
    _make_env(monkeypatch, tmp_path)
    monkeypatch.setattr(agy_svc, "find_agy_bin", lambda: "/usr/local/bin/agy")
    monkeypatch.setattr(agy_svc, "check_login_status", lambda *a, **kw: True)
    monkeypatch.setattr(agy_ai, "find_agy_bin", lambda: "/usr/local/bin/agy")
    monkeypatch.setattr(agy_ai, "is_antigravity_ready", lambda *a, **kw: True)

    wrapped = agy_ai._unwrap_agy_payload({"result": '```json\n{"ok": true}\n```'}, {"ok"})
    assert wrapped == {"ok": True}
    assert (
        agy_svc._extract_auth_url("Open https://accounts.google.com/o/oauth2/v2/auth?client_id=123 to continue")
        == "https://accounts.google.com/o/oauth2/v2/auth?client_id=123"
    )

    try:
        client = TestClient(app)
        admin_cookie, _ = _create_admin_and_member(client)
        client.cookies.set("samsaku_session", admin_cookie)

        monkeypatch.setattr(
            agy_ai.subprocess,
            "run",
            lambda *a, **kw: SimpleNamespace(returncode=0, stdout='{"result": "{\\"ok\\": true}"}', stderr=""),
        )
        ping = client.post("/v1/admin/antigravity/test")
        assert ping.status_code == 200
        assert ping.json()["ok"] is True
        assert ping.json()["model"] == "gemini-4-hydrogen"
        assert isinstance(ping.json()["latency_ms"], int)
    finally:
        app.dependency_overrides.clear()


def test_ocr_prefers_antigravity_in_auto_mode_and_respects_disabled(tmp_path, monkeypatch):
    _make_env(monkeypatch, tmp_path)
    jpeg = _make_sample_jpeg()
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(ocr_svc, "is_antigravity_ready", lambda *a, **kw: True)
    monkeypatch.setattr(
        ocr_svc,
        "scan_receipt_with_antigravity",
        lambda *a, **kw: {
            "transaction_type": "QRIS",
            "direction": "expense",
            "merchant": "Kopi Kenangan",
            "note": None,
            "items": ["Kopi Susu"],
            "amount": 28000,
            "fee": 0,
            "total_amount": 28000,
            "amount_options": [28000],
            "date": "2026-12-15",
            "category_hint": "Makan & Minum",
            "account_hint": None,
            "source_bank": None,
            "source_account_no": None,
            "target_bank": None,
            "target_account_no": None,
            "engine": "antigravity",
            "raw_text": "QRIS Kopi Kenangan Kopi Susu",
        },
    )
    try:
        client = TestClient(app)
        res = client.post(
            "/v1/receipts/scan",
            headers={"X-Dev-Token": "setup-secret-123"},
            files={"file": ("struk.jpg", jpeg, "image/jpeg")},
        )
        assert res.status_code == 200
        payload = res.json()
        assert payload["engine"] == "antigravity"
        assert payload["amount"] == 28000
        assert "Kopi Kenangan" in payload["merchant"]

        agy_svc.update_ai_config(provider="disabled")
        disabled_res = client.post(
            "/v1/receipts/scan",
            headers={"X-Dev-Token": "setup-secret-123"},
            files={"file": ("struk.jpg", jpeg, "image/jpeg")},
        )
        assert disabled_res.status_code == 503
    finally:
        app.dependency_overrides.clear()


def test_telegram_ambiguous_text_falls_back_to_antigravity_while_clear_text_stays_regex(tmp_path, monkeypatch):
    engine, owner_id = _make_env(monkeypatch, tmp_path)
    with Session(engine) as db:
        acc = Account(owner_id=owner_id, code="TUNAI", name="Tunai", kind="cash", currency="IDR")
        cat = Category(owner_id=owner_id, code="MAKAN", name="Makan & Minum", kind="expense", archived=False)
        db.add_all([acc, cat])
        db.commit()

    ai_calls: list[str] = []

    def _fake_parse(text, ev_date, **kwargs):
        ai_calls.append(text)
        return {
            "kind": "expense",
            "amount": 42000,
            "fee": 0,
            "date": ev_date.isoformat(),
            "description": "Kopi bareng teman",
            "category_hint": "Makan & Minum",
            "account_hint": "Tunai",
            "to_account_hint": None,
            "engine": "antigravity",
        }

    monkeypatch.setattr(tg_svc, "parse_telegram_text_with_antigravity", _fake_parse)
    try:
        client = TestClient(app)

        # 1. Clear text ("kopi 35k tunai") -> handled purely by regex, 0 AI calls.
        r1 = client.post(
            "/v1/webhooks/telegram",
            headers={"X-Telegram-Bot-Api-Secret-Token": "tg-secret"},
            json={
                "update_id": 900101,
                "message": {
                    "date": 1765771200,
                    "chat": {"id": 777001, "type": "private"},
                    "from": {"id": 777001},
                    "text": "kopi 35k tunai",
                },
            },
        )
        assert r1.status_code == 200
        assert ai_calls == []
        assert "Tercatat" in r1.json().get("text", "")

        # 2. Ambiguous natural-language text (no numeric amount for regex) -> calls Antigravity fallback and autosaves!
        r2 = client.post(
            "/v1/webhooks/telegram",
            headers={"X-Telegram-Bot-Api-Secret-Token": "tg-secret"},
            json={
                "update_id": 900102,
                "message": {
                    "date": 1765771260,
                    "chat": {"id": 777001, "type": "private"},
                    "from": {"id": 777001},
                    "text": "tadi ngopi bareng temen habis empat puluh dua ribu bayar tunai",
                },
            },
        )
        assert r2.status_code == 200
        assert len(ai_calls) == 1
        reply_text = r2.json().get("text", "")
        assert "Tercatat" in reply_text
        assert "(Antigravity AI)" in reply_text
        assert "Kopi bareng teman" in reply_text

        with Session(engine) as db:
            txs = db.query(Transaction).order_by(Transaction.amount.asc()).all()
            assert [tx.amount for tx in txs] == [35000, 42000]
    finally:
        app.dependency_overrides.clear()
