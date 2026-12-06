"""v3.3.0 & v3.4.0 regression tests: HttpOnly cookie auth, WS rate-limit/Origin, encrypted backup verify & atomic restore, 9-sheet Excel archive, reserve/summary/bill/account integrity, Telegram anti-retry-storm & OCR lease recovery, and PWA/ops invariants."""
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook
import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from starlette.websockets import WebSocketDisconnect

from app.core.auth import SESSION_COOKIE_NAME
from app.core.config import JAKARTA
from app.core.db import Base, get_db
from app.core.rate_limit import reset_rate_limiters
from app.main import app
from app.models import (
    Account,
    Alias,
    AssetValuation,
    Budget,
    Category,
    Evidence,
    FileJob,
    Goal,
    Merchant,
    RecurringBill,
    Reserve,
    ReserveMovement,
    Scheme,
    Transaction,
)
from app.services.backup_export import encrypt_owner_snapshot
from app.services.bills import count_unpaid_occurrences_in_cycle
from app.services.ocr import _scan_with_gemini, process_receipt
from app.services.scheduler import run_scheduled_cycle
from app.services.summary import compute_cycle_pacing
from app.services.telegram_api import normalize_public_base_url, redact_secret_text

OWNER = "00000000-0000-4000-8000-000000000033"
TOKEN = "v33-hardening-secret-token"
HEADERS = {"X-Dev-Token": TOKEN}
REPO_ROOT = Path(__file__).resolve().parents[2]


def _setup_env(monkeypatch, *, env: str = "test"):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    reset_rate_limiters()
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", env)
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", TOKEN)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO")
    monkeypatch.setenv("TELEGRAM_USER_ID", "777033")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "v33-tg-secret")

    with Session(engine) as db:
        db.add(
            Account(
                id="acc-bca",
                owner_id=OWNER,
                code="BCA",
                name="myBCA",
                kind="bank",
                opening_date=date(2025, 1, 1),
                opening_balance=10_000_000,
            )
        )
        db.add(
            Account(
                id="acc-gopay",
                owner_id=OWNER,
                code="GOPAY",
                name="GoPay",
                kind="ewallet",
                opening_date=date(2025, 1, 1),
                opening_balance=2_000_000,
            )
        )
        db.add(
            Account(
                id="acc-bibit",
                owner_id=OWNER,
                code="BIBIT",
                name="Reksadana Bibit",
                kind="investment",
                opening_date=date(2025, 1, 1),
                opening_balance=5_000_000,
            )
        )
        db.add(Category(id="cat-food", owner_id=OWNER, code="MAKAN", name="Makan & minum", kind="expense"))
        db.add(
            Category(
                id="cat-coffee",
                owner_id=OWNER,
                code="KOPI",
                name="Kopi",
                kind="expense",
                parent_id="cat-food",
            )
        )
        db.add(Category(id="cat-bills", owner_id=OWNER, code="TAGIH", name="Tagihan", kind="expense"))
        db.add(Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine


def test_auth_httponly_cookie_session_and_ws_cookie_auth(monkeypatch):
    engine = _setup_env(monkeypatch)
    try:
        with TestClient(app) as client:
            # Unauthenticated check
            r0 = client.get("/v1/auth/session")
            assert r0.status_code == 200
            assert r0.json()["authenticated"] is False and r0.json()["mode"] == "none"

            # Bad token rejected
            assert client.post("/v1/auth/session", json={"token": "wrong"}).status_code == 401

            # Valid token issues HttpOnly SameSite=Strict Path=/v1 cookie
            r_login = client.post("/v1/auth/session", json={"token": TOKEN})
            assert r_login.status_code == 200
            assert r_login.json() == {"authenticated": True, "mode": "cookie"}
            set_cookie = r_login.headers.get("set-cookie", "")
            assert f"{SESSION_COOKIE_NAME}=" in set_cookie
            assert "httponly" in set_cookie.lower()
            assert "samesite=strict" in set_cookie.lower()
            assert "path=/v1" in set_cookie.lower()

            # Cookie alone authenticates GET /v1/auth/session & GET /v1/accounts
            s_after = client.get("/v1/auth/session").json()
            assert s_after["authenticated"] is True and s_after["mode"] == "cookie"
            r_acc = client.get("/v1/accounts")
            assert r_acc.status_code == 200
            assert len(r_acc.json()) == 3

            # Cookie alone authenticates WebSocket /v1/ws with empty auth payload
            with client.websocket_connect("/v1/ws") as ws:
                ws.send_json({"type": "auth"})
                msg = ws.receive_json()
                assert msg["type"] == "connected"

            # Rotating SAMSAKU_DEV_TOKEN immediately invalidates issued cookie
            monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "rotated-new-token")
            s_rot = client.get("/v1/auth/session").json()
            assert s_rot["authenticated"] is False and s_rot["mode"] == "none"
            assert client.get("/v1/accounts").status_code == 401

            # Logout clears cookie
            monkeypatch.setenv("SAMSAKU_DEV_TOKEN", TOKEN)
            r_out = client.delete("/v1/auth/session")
            assert r_out.status_code == 200
            assert r_out.json() == {"authenticated": False, "mode": "none"}
            assert client.get("/v1/accounts").status_code == 401
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_ws_bruteforce_rate_limit_and_production_origin_guard(monkeypatch):
    engine = _setup_env(monkeypatch, env="production")
    monkeypatch.setenv("CORS_ORIGINS", "https://uang.example.com")
    monkeypatch.setenv("SAMSAKU_RATE_LIMIT_AUTH_FAIL_PER_MIN", "3")
    try:
        with TestClient(app) as client:
            # Missing Origin in production must be rejected with 4403
            with pytest.raises(WebSocketDisconnect) as exc_missing:
                with client.websocket_connect("/v1/ws") as ws:
                    ws.receive_json()
            assert exc_missing.value.code == 4403

            # Wrong Origin in production must be rejected with 4403
            with pytest.raises(WebSocketDisconnect) as exc_bad_origin:
                with client.websocket_connect("/v1/ws", headers={"Origin": "https://evil.example"}) as ws:
                    ws.receive_json()
            assert exc_bad_origin.value.code == 4403

            # Repeated failed WS auth frames trigger auth_fail_limiter -> 4429
            good_origin = {"Origin": "https://uang.example.com"}
            for _ in range(3):
                with pytest.raises(WebSocketDisconnect) as exc_auth:
                    with client.websocket_connect("/v1/ws", headers=good_origin) as ws:
                        ws.send_json({"type": "auth", "dev_token": "wrong-guess"})
                        ws.receive_json()
                assert exc_auth.value.code == 4401

            with pytest.raises(WebSocketDisconnect) as exc_rl:
                with client.websocket_connect("/v1/ws", headers=good_origin) as ws:
                    ws.send_json({"type": "auth", "dev_token": TOKEN})
                    ws.receive_json()
            assert exc_rl.value.code == 4429
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_encrypted_snapshot_verify_and_atomic_roundtrip_restore(monkeypatch, tmp_path):
    engine = _setup_env(monkeypatch)
    passphrase = "samsaku-restore-pass-2026"
    try:
        with TestClient(app) as client:
            # Seed rich relational data: split expense, refund, valuation, goal+reserve, bill, merchant, evidence
            r_exp = client.post(
                "/v1/transactions",
                headers=HEADERS,
                json={
                    "date": "2026-04-05",
                    "kind": "expense",
                    "account_id": "acc-bca",
                    "amount": 200_000,
                    "description": "Kopi Tuku + cemilan",
                    "splits": [
                        {"category_id": "cat-coffee", "amount": 80_000},
                        {"category_id": "cat-food", "amount": 120_000},
                    ],
                },
            )
            assert r_exp.status_code == 201, r_exp.text
            exp_id = r_exp.json()["id"]

            r_ref = client.post(
                "/v1/transactions",
                headers=HEADERS,
                json={
                    "date": "2026-04-06",
                    "kind": "refund",
                    "account_id": "acc-bca",
                    "amount": 50_000,
                    "original_id": exp_id,
                    "description": "Refund sebagian",
                },
            )
            assert r_ref.status_code == 201, r_ref.text

            assert (
                client.post(
                    "/v1/accounts/acc-bibit/valuations",
                    headers=HEADERS,
                    json={"valued_at": "2026-04-10", "market_value": 5_750_000, "note": "NAB April"},
                ).status_code
                == 201
            )
            r_goal = client.post(
                "/v1/goals",
                headers=HEADERS,
                json={"name": "Dana Darurat", "target": 20_000_000, "target_date": "2027-01-01"},
            )
            assert r_goal.status_code == 201
            assert (
                client.post(
                    f"/v1/goals/{r_goal.json()['id']}/allocate",
                    headers=HEADERS,
                    json={"account_id": "acc-bca", "amount": 1_500_000},
                ).status_code
                == 200
            )
            assert (
                client.post(
                    "/v1/recurring-bills",
                    headers=HEADERS,
                    json={
                        "name": "Internet Rumah",
                        "amount": 350_000,
                        "frequency": "monthly",
                        "due_day": 15,
                        "next_due_date": "2026-04-15",
                        "account_id": "acc-bca",
                        "category_id": "cat-bills",
                    },
                ).status_code
                == 201
            )
            with Session(engine) as db:
                db.add(
                    Merchant(
                        id="m-tuku",
                        owner_id=OWNER,
                        code="TUKU",
                        name="Kopi Tuku",
                        default_category_id="cat-coffee",
                    )
                )
                db.add(Alias(id="al-tuku", owner_id=OWNER, merchant_id="m-tuku", name="kopi tuku"))
                db.add(
                    Evidence(
                        id="ev-1",
                        owner_id=OWNER,
                        source="telegram",
                        external_id="tg:1",
                        digest="abc123",
                        text="kopi 35k",
                        status="posted",
                        transaction_id=exp_id,
                    )
                )
                db.commit()

            # Export encrypted snapshot
            r_enc = client.post("/v1/backups/encrypted", headers=HEADERS, json={"passphrase": passphrase})
            assert r_enc.status_code == 200
            blob = r_enc.content

            # Verify valid archive & wrong passphrase
            r_ver = client.post(
                "/v1/backups/verify",
                headers=HEADERS,
                data={"passphrase": passphrase},
                files={"file": ("backup.samsaku.enc", blob, "application/octet-stream")},
            )
            assert r_ver.status_code == 200, r_ver.text
            ver_data = r_ver.json()
            assert ver_data["valid"] is True
            assert ver_data["version"] == "3.3.0"
            assert ver_data["counts"]["transactions"] == 2
            assert ver_data["counts"]["source_events"] == 1
            assert ver_data["counts"]["asset_valuations"] == 1
            assert ver_data["counts"]["reserves"] == 1

            r_bad_pw = client.post(
                "/v1/backups/verify",
                headers=HEADERS,
                data={"passphrase": "wrong-passphrase-123"},
                files={"file": ("backup.samsaku.enc", blob, "application/octet-stream")},
            )
            assert r_bad_pw.status_code == 422

            # Mutate DB (add extra tx, delete valuation) so we prove restore brings exact snapshot back
            r_extra = client.post(
                "/v1/transactions",
                headers=HEADERS,
                json={
                    "date": "2026-04-12",
                    "kind": "expense",
                    "account_id": "acc-gopay",
                    "amount": 999_000,
                    "category_id": "cat-food",
                    "description": "Harus hilang setelah restore",
                },
            )
            assert r_extra.status_code == 201

            # Bad confirmation phrase must be rejected and leave current DB untouched
            r_bad_confirm = client.post(
                "/v1/backups/restore",
                headers=HEADERS,
                data={"passphrase": passphrase, "confirmation": "SALAH"},
                files={"file": ("backup.samsaku.enc", blob, "application/octet-stream")},
            )
            assert r_bad_confirm.status_code == 422
            assert len(client.get("/v1/transactions", headers=HEADERS).json()) == 3

            # Corrupt file must fail BEFORE touching existing data
            r_corrupt = client.post(
                "/v1/backups/restore",
                headers=HEADERS,
                data={"passphrase": passphrase, "confirmation": "PULIHKAN DATA"},
                files={"file": ("bad.samsaku.enc", b"not-a-valid-backup-file", "application/octet-stream")},
            )
            assert r_corrupt.status_code == 422
            assert len(client.get("/v1/transactions", headers=HEADERS).json()) == 3

            # Valid atomic restore brings exact snapshot state back!
            r_res = client.post(
                "/v1/backups/restore",
                headers=HEADERS,
                data={"passphrase": passphrase, "confirmation": "PULIHKAN DATA"},
                files={"file": ("backup.samsaku.enc", blob, "application/octet-stream")},
            )
            assert r_res.status_code == 200, r_res.text
            assert r_res.json()["restored"] is True
            assert r_res.json()["counts"]["transactions"] == 2

            txs_after = client.get("/v1/transactions", headers=HEADERS).json()
            assert len(txs_after) == 2
            accs_after = {a["id"]: a for a in client.get("/v1/accounts", headers=HEADERS).json()}
            assert accs_after["acc-bca"]["balance"] == 9_850_000
            assert accs_after["acc-bca"]["reserved"] == 1_500_000
            assert accs_after["acc-gopay"]["balance"] == 2_000_000
            assert accs_after["acc-bibit"]["market_value"] == 5_750_000

            # Also verify standalone ops/restore_snapshot.py verify command works
            enc_file = tmp_path / "test.samsaku.enc"
            enc_file.write_bytes(blob)
            import importlib.util
            from io import StringIO

            spec = importlib.util.spec_from_file_location("restore_snapshot", REPO_ROOT / "ops" / "restore_snapshot.py")
            mod = importlib.util.module_from_spec(spec)
            assert spec and spec.loader
            spec.loader.exec_module(mod)
            monkeypatch.setattr("sys.stdin", StringIO(passphrase + "\n"))
            assert mod.main(["verify", str(enc_file), "--passphrase-stdin"]) == 0
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_excel_archive_9_sheets_and_asset_kind_import(monkeypatch):
    engine = _setup_env(monkeypatch)
    try:
        with TestClient(app) as client:
            assert (
                client.post(
                    "/v1/transactions",
                    headers=HEADERS,
                    json={
                        "date": "2026-04-05",
                        "kind": "expense",
                        "account_id": "acc-bca",
                        "amount": 150_000,
                        "description": "Belanja split",
                        "splits": [
                            {"category_id": "cat-coffee", "amount": 50_000},
                            {"category_id": "cat-food", "amount": 100_000},
                        ],
                    },
                ).status_code
                == 201
            )
            with Session(engine) as db:
                db.add(
                    Merchant(
                        id="m-kopi",
                        owner_id=OWNER,
                        code="KOPI",
                        name="Kopi Kenangan",
                        default_category_id="cat-coffee",
                    )
                )
                db.add(Alias(id="a-kopi", owner_id=OWNER, merchant_id="m-kopi", name="kenangan"))
                db.commit()

            r_xlsx = client.get("/v1/backups/workbook", headers=HEADERS)
            assert r_xlsx.status_code == 200
            wb = load_workbook(BytesIO(r_xlsx.content))
            assert len(wb.sheetnames) == 9
            assert "Rincian_Split" in wb.sheetnames
            assert "Kamus_Merchant" in wb.sheetnames
            split_rows = list(wb["Rincian_Split"].iter_rows(min_row=2, values_only=True))
            assert len(split_rows) == 2
            merch_rows = list(wb["Kamus_Merchant"].iter_rows(min_row=2, values_only=True))
            assert any(r[0] == "KOPI" and "kenangan" in str(r[3]) for r in merch_rows)

            # Test workbook import accepts gold, deposit, and asset account kinds
            imp_wb = Workbook()
            ws = imp_wb.active
            ws.title = "Accounts"
            ws.append(["code", "name", "kind", "opening_date", "opening_balance"])
            ws.append(["EMAS", "Emas Antam", "gold", "2026-01-01", 12_000_000])
            ws.append(["DEPO", "Deposito BCA", "deposit", "2026-01-01", 25_000_000])
            ws.append(["ASET1", "Properti Mini", "asset", "2026-01-01", 50_000_000])
            buf = BytesIO()
            imp_wb.save(buf)

            r_up = client.post(
                "/v1/imports/upload",
                headers=HEADERS,
                data={"kind": "masters"},
                files={
                    "file": (
                        "assets.xlsx",
                        buf.getvalue(),
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    )
                },
            )
            assert r_up.status_code == 200, r_up.text
            job_id = r_up.json()["id"]
            r_prev = client.post(
                f"/v1/imports/{job_id}/preview",
                headers=HEADERS,
                json={
                    "sheets": [
                        {
                            "name": "Accounts",
                            "entity": "accounts",
                            "mapping": {
                                "code": "code",
                                "name": "name",
                                "kind": "kind",
                                "opening_date": "opening_date",
                                "opening_balance": "opening_balance",
                            },
                        }
                    ]
                },
            )
            assert r_prev.status_code == 200, r_prev.text
            prev_body = r_prev.json()
            assert prev_body["counts"].get("error", 0) == 0
            assert prev_body["counts"].get("new", 0) == 3
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_refund_edit_and_category_delete_preserve_exact_reserve_remaining(monkeypatch):
    engine = _setup_env(monkeypatch)
    try:
        with TestClient(app) as client:
            today_d = datetime.now(JAKARTA).date()
            cycle_first = today_d.replace(day=1).isoformat()
            today_iso = today_d.isoformat()
            # Create income + scheme + apply in the active cycle to create a Rp 1.000.000 food reserve
            r_inc = client.post(
                "/v1/transactions",
                headers=HEADERS,
                json={
                    "date": cycle_first,
                    "kind": "income",
                    "account_id": "acc-bca",
                    "amount": 5_000_000,
                    "category_id": "cat-inc",
                    "description": "Gaji Bulan Ini",
                },
            )
            assert r_inc.status_code == 201
            inc_id = r_inc.json()["id"]
            r_sch = client.post(
                "/v1/schemes",
                headers=HEADERS,
                json={
                    "code": "GAJI",
                    "name": "Alokasi Gaji",
                    "cycle_day": 1,
                    "rules": [
                        {
                            "name": "Pos Makan",
                            "mode": "fixed",
                            "value": 1_000_000,
                            "category_ids": ["cat-food"],
                            "rollover": False,
                        },
                        {
                            "name": "Sisa",
                            "mode": "remainder",
                            "value": 0,
                            "category_ids": [],
                            "rollover": True,
                        },
                    ],
                },
            )
            assert r_sch.status_code == 201, r_sch.text
            sch_id = r_sch.json()["id"]
            prev = client.post(
                f"/v1/schemes/{sch_id}/preview",
                headers=HEADERS,
                json={"income_ids": [inc_id], "request_id": "req-v33-1", "date": today_iso},
            ).json()
            assert (
                client.post(
                    f"/v1/schemes/{sch_id}/apply",
                    headers=HEADERS,
                    json={
                        "income_ids": [inc_id],
                        "date": today_iso,
                        "request_id": "req-v33-1",
                        "revision": prev["revision"],
                    },
                ).status_code
                == 200
            )

            # Expense 400k -> reserve remaining 600k; Refund 150k -> reserve remaining 750k
            r_exp = client.post(
                "/v1/transactions",
                headers=HEADERS,
                json={
                    "date": today_iso,
                    "kind": "expense",
                    "account_id": "acc-bca",
                    "amount": 400_000,
                    "category_id": "cat-food",
                    "description": "Makan tim",
                },
            )
            assert r_exp.status_code == 201
            exp_id = r_exp.json()["id"]
            assert (
                client.post(
                    "/v1/transactions",
                    headers=HEADERS,
                    json={
                        "date": today_iso,
                        "kind": "refund",
                        "account_id": "acc-bca",
                        "amount": 150_000,
                        "original_id": exp_id,
                        "description": "Patungan balik",
                    },
                ).status_code
                == 201
            )

            # Changing account_id on refunded expense must be blocked (409 Conflict)
            assert (
                client.patch(
                    f"/v1/transactions/{exp_id}",
                    headers=HEADERS,
                    json={
                        "date": today_iso,
                        "kind": "expense",
                        "account_id": "acc-gopay",
                        "amount": 400_000,
                        "category_id": "cat-food",
                    },
                ).status_code
                == 409
            )

            # Editing refunded expense amount 400k -> 500k must preserve exact invariant:
            # Reserve amount 1.000.000 - 500.000 + 150.000 = 650.000!
            r_edit = client.patch(
                f"/v1/transactions/{exp_id}",
                headers=HEADERS,
                json={
                    "date": today_iso,
                    "kind": "expense",
                    "account_id": "acc-bca",
                    "amount": 500_000,
                    "category_id": "cat-food",
                    "description": "Makan tim revisi",
                },
            )
            assert r_edit.status_code == 200, r_edit.text
            with Session(engine) as db:
                res = db.scalar(
                    select(Reserve).where(Reserve.owner_id == OWNER, Reserve.pot_name == "Pos Makan")
                )
                assert res is not None
                net_mov = db.scalar(
                    select(func.coalesce(func.sum(ReserveMovement.amount), 0)).where(
                        ReserveMovement.reserve_id == res.id
                    )
                )
                assert res.remaining == res.amount - int(net_mov)
                assert res.remaining == 650_000

            # Deleting cat-food must also recompute reserve remaining accurately (back to 1.000.000)
            r_del_cat = client.delete("/v1/categories/cat-food", headers=HEADERS)
            assert r_del_cat.status_code == 204
            with Session(engine) as db:
                res = db.scalar(
                    select(Reserve).where(Reserve.owner_id == OWNER, Reserve.pot_name == "Pos Makan")
                )
                assert res is not None
                assert res.remaining == 1_000_000
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_summary_matches_bootstrap_and_cycle_bill_alignment(monkeypatch):
    engine = _setup_env(monkeypatch)
    try:
        with TestClient(app) as client:
            # Record valuation and direct goal reserve
            assert (
                client.post(
                    "/v1/accounts/acc-bibit/valuations",
                    headers=HEADERS,
                    json={"valued_at": "2026-04-01", "market_value": 5_800_000},
                ).status_code
                == 201
            )
            g = client.post("/v1/goals", headers=HEADERS, json={"name": "Liburan", "target": 5_000_000}).json()
            client.post(
                f"/v1/goals/{g['id']}/allocate",
                headers=HEADERS,
                json={"account_id": "acc-bca", "amount": 1_000_000},
            )

            # Create a recurring bill due TODAY so active cycle unpaid_bills_cycle > 0
            today_iso = datetime.now(JAKARTA).date().isoformat()
            assert (
                client.post(
                    "/v1/recurring-bills",
                    headers=HEADERS,
                    json={
                        "name": "Listrik Bulanan",
                        "amount": 400_000,
                        "frequency": "monthly",
                        "due_day": datetime.now(JAKARTA).day,
                        "next_due_date": today_iso,
                        "account_id": "acc-bca",
                        "category_id": "cat-bills",
                    },
                ).status_code
                == 201
            )

            # Standalone /v1/summary must expose identical enriched account stats & wealth_overview as /v1/bootstrap
            sum_res = client.get("/v1/summary", headers=HEADERS).json()
            boot_now = client.get("/v1/bootstrap", headers=HEADERS).json()
            sum_accs = {a["id"]: a for a in sum_res["accounts"]}
            boot_accs = {a["id"]: a for a in boot_now["accounts"]}
            assert sum_accs["acc-bca"]["reserved"] == boot_accs["acc-bca"]["reserved"] == 1_000_000
            assert sum_accs["acc-bibit"]["market_value"] == boot_accs["acc-bibit"]["market_value"] == 5_800_000
            assert sum_accs["acc-bibit"]["unrealized_gain"] == 800_000
            assert sum_res["wealth_overview"]["net_worth"] == boot_now["wealth_overview"]["net_worth"]

            # Viewing a PAST month via /v1/bootstrap?month=2025-02 must STILL show today's unpaid_bills_cycle in wealth_overview
            boot_past = client.get("/v1/bootstrap", params={"month": "2025-02"}, headers=HEADERS).json()
            assert boot_past["wealth_overview"]["unpaid_bills_cycle"] == 400_000

            # Parent + child budgets must NOT double-count in compute_cycle_pacing
            pacing = compute_cycle_pacing(
                date(2026, 4, 1),
                date(2026, 4, 30),
                budgets=[
                    {"category_id": "cat-food", "parent_id": None, "amount": 2_000_000, "spent": 500_000, "status": "safe"},
                    {"category_id": "cat-coffee", "parent_id": "cat-food", "amount": 600_000, "spent": 200_000, "status": "safe"},
                    {"category_id": "cat-bills", "parent_id": None, "amount": 1_000_000, "spent": 300_000, "status": "safe"},
                ],
                income=10_000_000,
                expense=800_000,
                as_of=date(2026, 4, 15),
            )
            assert pacing["total_budget"] == 3_000_000
            assert pacing["total_budget_spent"] == 800_000
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_recurring_bills_idempotency_overdue_count_and_archived_cat_block(monkeypatch):
    engine = _setup_env(monkeypatch)
    try:
        with TestClient(app) as client:
            r_bill = client.post(
                "/v1/recurring-bills",
                headers=HEADERS,
                json={
                    "name": "Cicilan Motor",
                    "amount": 1_000_000,
                    "frequency": "monthly",
                    "due_day": 10,
                    "next_due_date": "2026-04-10",
                    "account_id": "acc-bca",
                    "category_id": "cat-bills",
                    "kind": "installment",
                    "total_installments": 6,
                },
            )
            assert r_bill.status_code == 201
            bill_id = r_bill.json()["id"]

            # Archiving cat-bills while used by active bill must fail (409 Conflict)
            assert (
                client.patch("/v1/categories/cat-bills", headers=HEADERS, json={"archived": True}).status_code == 409
            )

            # Archive cat-coffee (unused by bills) -> creating bill with archived category must fail (422)
            assert (
                client.patch("/v1/categories/cat-coffee", headers=HEADERS, json={"archived": True}).status_code == 200
            )
            assert (
                client.post(
                    "/v1/recurring-bills",
                    headers=HEADERS,
                    json={
                        "name": "Langganan Kopi",
                        "amount": 100_000,
                        "frequency": "monthly",
                        "due_day": 5,
                        "next_due_date": "2026-04-05",
                        "category_id": "cat-coffee",
                    },
                ).status_code
                == 422
            )

            # Pay with expected_due_date twice -> 2nd call is idempotent (no duplicate tx, paid_installments stays 1)
            r_pay1 = client.post(
                f"/v1/recurring-bills/{bill_id}/pay",
                headers=HEADERS,
                json={"expected_due_date": "2026-04-10", "paid_date": "2026-04-10"},
            )
            assert r_pay1.status_code == 200
            assert r_pay1.json()["bill"]["paid_installments"] == 1
            assert r_pay1.json()["bill"]["next_due_date"] == "2026-05-10"

            r_pay2 = client.post(
                f"/v1/recurring-bills/{bill_id}/pay",
                headers=HEADERS,
                json={"expected_due_date": "2026-04-10", "paid_date": "2026-04-10"},
            )
            assert r_pay2.status_code == 200
            assert r_pay2.json()["bill"]["paid_installments"] == 1
            assert r_pay2.json()["bill"]["next_due_date"] == "2026-05-10"
            assert len(client.get("/v1/transactions", headers=HEADERS).json()) == 1

            # Skip with expected_due_date twice -> idempotent
            r_skip1 = client.post(
                f"/v1/recurring-bills/{bill_id}/skip",
                headers=HEADERS,
                json={"expected_due_date": "2026-05-10"},
            )
            assert r_skip1.status_code == 200
            assert r_skip1.json()["bill"]["next_due_date"] == "2026-06-10"
            r_skip2 = client.post(
                f"/v1/recurring-bills/{bill_id}/skip",
                headers=HEADERS,
                json={"expected_due_date": "2026-05-10"},
            )
            assert r_skip2.status_code == 200
            assert r_skip2.json()["bill"]["next_due_date"] == "2026-06-10"

            # Multi-month overdue bill (2 months behind + current month = 3 unpaid occurrences by April end)
            overdue_bill = RecurringBill(
                owner_id=OWNER,
                name="Overdue",
                amount=250_000,
                frequency="monthly",
                due_day=10,
                next_due_date=date(2026, 2, 10),
                active=True,
                kind="bill",
                paid_installments=0,
            )
            assert count_unpaid_occurrences_in_cycle(overdue_bill, date(2026, 4, 30)) == 3
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_account_reconcile_delete_transfer_valuation_and_goal_asset_guards(monkeypatch):
    engine = _setup_env(monkeypatch)
    try:
        with TestClient(app) as client:
            # 1. Reconcile guards: future date & asset mode="transaction" rejected
            tomorrow = (datetime.now(JAKARTA).date() + timedelta(days=1)).isoformat()
            assert (
                client.post(
                    "/v1/accounts/acc-bca/reconcile",
                    headers=HEADERS,
                    json={"actual_balance": 10_000_000, "date": tomorrow, "mode": "opening_balance"},
                ).status_code
                == 422
            )
            assert (
                client.post(
                    "/v1/accounts/acc-bibit/reconcile",
                    headers=HEADERS,
                    json={"actual_balance": 5_500_000, "date": "2026-04-10", "mode": "transaction"},
                ).status_code
                == 422
            )

            # 2. Reconcile initial anchor on unconfigured account subtracts existing flows on/after anchor date
            r_new = client.post("/v1/accounts", headers=HEADERS, json={"code": "CASH", "name": "Tunai", "kind": "cash"})
            assert r_new.status_code == 201
            cash_id = r_new.json()["id"]
            assert (
                client.post(
                    "/v1/transactions",
                    headers=HEADERS,
                    json={
                        "date": "2026-04-10",
                        "kind": "expense",
                        "account_id": cash_id,
                        "amount": 100_000,
                        "category_id": "cat-food",
                        "description": "Makan tunai",
                    },
                ).status_code
                == 201
            )
            r_anchor = client.post(
                f"/v1/accounts/{cash_id}/reconcile",
                headers=HEADERS,
                json={"actual_balance": 500_000, "date": "2026-04-01", "mode": "opening_balance"},
            )
            assert r_anchor.status_code == 200, r_anchor.text
            assert r_anchor.json()["balance"] == 500_000
            cash_acc = {a["id"]: a for a in client.get("/v1/accounts", headers=HEADERS).json()}[cash_id]
            assert cash_acc["opening_balance"] == 600_000
            assert cash_acc["balance"] == 500_000

            # 3. Valuation date bounds: future and pre-opening rejected
            assert (
                client.post(
                    "/v1/accounts/acc-bibit/valuations",
                    headers=HEADERS,
                    json={"valued_at": tomorrow, "market_value": 5_500_000},
                ).status_code
                == 422
            )
            assert (
                client.post(
                    "/v1/accounts/acc-bibit/valuations",
                    headers=HEADERS,
                    json={"valued_at": "2024-12-31", "market_value": 5_500_000},
                ).status_code
                == 422
            )

            # 4. Direct goal reserve allocation on asset account rejected
            g = client.post("/v1/goals", headers=HEADERS, json={"name": "Rumah", "target": 100_000_000}).json()
            assert (
                client.post(
                    f"/v1/goals/{g['id']}/allocate",
                    headers=HEADERS,
                    json={"account_id": "acc-bibit", "amount": 1_000_000},
                ).status_code
                == 422
            )

            # 5. Deleting 0-tx account with direct goal reserve migrates reserve cleanly to transfer_to
            r_zero = client.post(
                "/v1/accounts",
                headers=HEADERS,
                json={"code": "ZERO", "name": "Dompet Kosong", "kind": "ewallet", "opening_date": "2025-01-01", "opening_balance": 1_000_000},
            )
            zero_id = r_zero.json()["id"]
            assert (
                client.post(
                    f"/v1/goals/{g['id']}/allocate",
                    headers=HEADERS,
                    json={"account_id": zero_id, "amount": 500_000},
                ).status_code
                == 200
            )
            assert client.delete(f"/v1/accounts/{zero_id}", params={"transfer_to": "acc-bca"}, headers=HEADERS).status_code == 204
            accs_after = {a["id"]: a for a in client.get("/v1/accounts", headers=HEADERS).json()}
            assert accs_after["acc-bca"]["reserved"] == 500_000

            # 6. Deleting account with intra-account transfer to transfer_to preserves target wallet balance!
            assert (
                client.post(
                    "/v1/transactions",
                    headers=HEADERS,
                    json={
                        "date": "2026-04-12",
                        "kind": "transfer",
                        "account_id": "acc-bca",
                        "to_account_id": "acc-gopay",
                        "amount": 500_000,
                        "fee": 0,
                        "description": "Topup GoPay",
                    },
                ).status_code
                == 201
            )
            # Before delete: BCA = 9.5M, GoPay = 2.5M
            assert client.delete("/v1/accounts/acc-gopay", params={"transfer_to": "acc-bca"}, headers=HEADERS).status_code == 204
            # Intra-account transfer deleted -> BCA stays 9.5M (does NOT magically jump back to 10M!)
            bca_after = {a["id"]: a for a in client.get("/v1/accounts", headers=HEADERS).json()}["acc-bca"]
            assert bca_after["balance"] == 9_500_000
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_telegram_anti_retry_storm_pii_redaction_and_ocr_lease(monkeypatch):
    engine = _setup_env(monkeypatch)
    try:
        # Helper redaction & URL normalization
        assert "123456789:AABB" not in redact_secret_text(
            "POST https://api.telegram.org/bot123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO/sendMessage failed"
        )
        assert normalize_public_base_url("https://uang.example.com/v1/") == "https://uang.example.com"
        assert normalize_public_base_url("https://uang.example.com/") == "https://uang.example.com"

        # Gemini thought part skipping via mocked HTTP response
        monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")

        class _FakeResp:
            status_code = 200
            text = ""

            def json(self):
                return {
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {"thought": True, "text": "internal chain of thought..."},
                                    {"text": '{"merchant": "Alfamart", "amount": 25000, "direction": "expense"}'},
                                ]
                            }
                        }
                    ]
                }

        class _FakeClient:
            def post(self, *args, **kwargs):
                return _FakeResp()

        from PIL import Image

        img_buf = BytesIO()
        Image.new("RGB", (8, 8), color="white").save(img_buf, format="JPEG")
        valid_jpeg = img_buf.getvalue()

        with patch("app.services.ocr.get_http_client", return_value=_FakeClient()):
            monkeypatch.setenv("SAMSAKU_ENV", "development")
            parsed = _scan_with_gemini(valid_jpeg, ["Makan & minum"])
            monkeypatch.setenv("SAMSAKU_ENV", "test")
            assert parsed is not None
            assert parsed["merchant"] == "Alfamart"
            assert parsed["amount"] == 25000

        with TestClient(app) as client:
            tg_headers = {"X-Telegram-Bot-Api-Secret-Token": "v33-tg-secret"}
            now_ts = int(datetime.now(timezone.utc).timestamp())

            # 16-digit absurd amount must return HTTP 200 + friendly reply (zero retry storm!)
            r_huge = client.post(
                "/v1/webhooks/telegram",
                headers=tg_headers,
                json={
                    "update_id": 1001,
                    "message": {
                        "message_id": 10,
                        "date": now_ts,
                        "chat": {"id": 777033, "type": "private"},
                        "from": {"id": 777033},
                        "text": "kopi 9123456789012345",
                    },
                },
            )
            assert r_huge.status_code == 200
            assert r_huge.json().get("method") == "sendMessage"

            # PII (OTP / rekening) in Telegram message must be redacted before saving Transaction.description
            r_pii = client.post(
                "/v1/webhooks/telegram",
                headers=tg_headers,
                json={
                    "update_id": 1002,
                    "message": {
                        "message_id": 11,
                        "date": now_ts,
                        "chat": {"id": 777033, "type": "private"},
                        "from": {"id": 777033},
                        "text": "Makan siang 45k bca rek 123456789012 otp 654321",
                    },
                },
            )
            assert r_pii.status_code == 200
            txs = client.get("/v1/transactions", headers=HEADERS).json()
            assert len(txs) == 1
            assert "123456789012" not in txs[0]["description"]
            assert "654321" not in txs[0]["description"]

        # Stuck FileJob.status == "processing" older than 5 min recovers instead of staying permanently 409
        with Session(engine) as db:
            stale_job = FileJob(
                id="job-stale-1",
                owner_id=OWNER,
                kind="receipt",
                filename="struk.jpg",
                digest="deadbeef",
                status="processing",
                data=valid_jpeg,
                created_at=datetime.now(timezone.utc) - timedelta(minutes=10),
                expires_at=datetime.now(timezone.utc) + timedelta(hours=2),
            )
            db.add(stale_job)
            db.commit()

            with patch(
                "app.services.ocr._scan_with_gemini",
                return_value={
                    "merchant": "Indomaret",
                    "amount": 32000,
                    "amount_options": [32000],
                    "date": "2026-04-10",
                    "direction": "expense",
                    "fee": 0,
                    "items": [],
                    "raw_summary": "Indomaret",
                },
            ):
                res = process_receipt(db, OWNER, "job-stale-1")
                assert res["status"] == "review"
                assert res["amount"] == 32000

        # Scheduler auto_post fallback: active auto_post bill WITHOUT account_id sends Telegram reminder instead of silent fail
        with Session(engine) as db:
            today_d = datetime.now(JAKARTA).date()
            db.add(
                RecurringBill(
                    owner_id=OWNER,
                    name="Iuran RT",
                    amount=50_000,
                    frequency="monthly",
                    due_day=today_d.day,
                    next_due_date=today_d,
                    account_id=None,
                    category_id="cat-bills",
                    auto_post=True,
                    active=True,
                )
            )
            db.commit()
            sent: list[str] = []
            stats = run_scheduled_cycle(
                db,
                OWNER,
                now_dt=datetime.now(JAKARTA),
                sender=lambda cid, txt, rows=None: sent.append(txt) or True,
            )
            assert len(stats["reminded"]) >= 1
            assert any("Iuran RT" in m for m in sent)
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_v34_ops_caddy_docker_pwa_and_lazy_supabase_guards():
    caddy = (REPO_ROOT / "ops" / "Caddyfile").read_text(encoding="utf-8")
    assert "Strict-Transport-Security" in caddy
    assert "@share_target" in caddy
    assert "max_size 16MB" in caddy
    assert "SAMSAKU_CSP_CONNECT_EXTRA" in caddy

    compose = (REPO_ROOT / "compose.prod.yaml").read_text(encoding="utf-8")
    assert "max-size" in compose
    assert "shm_size" in compose

    sw = (REPO_ROOT / "web" / "public" / "sw.js").read_text(encoding="utf-8")
    assert "samsaku-public-v" in sw
    assert "MAX_SHARE_BYTES" in sw

    api_ts = (REPO_ROOT / "web" / "lib" / "api.ts").read_text(encoding="utf-8")
    assert 'from "@supabase/supabase-js"' not in api_ts or "import type" in api_ts.splitlines()[0]
    assert 'import("@supabase/supabase-js")' in api_ts

    backup_card = (REPO_ROOT / "web" / "features" / "settings" / "BackupCard.tsx").read_text(encoding="utf-8")
    restore_sec = (REPO_ROOT / "web" / "features" / "settings" / "BackupRestoreSection.tsx").read_text(encoding="utf-8")
    assert len(backup_card.splitlines()) < 400
    assert len(restore_sec.splitlines()) < 400
    assert (REPO_ROOT / "web" / "tests" / "core-utils.test.ts").exists()
    assert (REPO_ROOT / "web" / "tests" / "demo-sandbox.test.ts").exists()
