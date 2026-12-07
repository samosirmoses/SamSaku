"""Phase 4 (v3.2.0) regression tests: 6-12 cycle trends & projection, mark-to-market asset valuations & net worth, AES-256 encrypted backups, Excel archive, scheduled Telegram backup & connector health, and frontend modularity."""
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient
from openpyxl import load_workbook
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import JAKARTA
from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Category, Evidence, RecurringBill
from app.schemas import TransactionIn
from app.services.analytics import build_trends_analytics
from app.services.backup_export import BACKUP_MAGIC, decrypt_owner_snapshot
from app.services.scheduler import run_scheduled_cycle
from app.services.transactions import post_transaction

OWNER = "00000000-0000-4000-8000-000000000001"
HEADERS = {"X-Dev-Token": "phase4-token"}
REPO_ROOT = Path(__file__).resolve().parents[2]


def _setup_client(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "phase4-token")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "bot-phase4-token")
    monkeypatch.setenv("TELEGRAM_USER_ID", "777004")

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
        db.add(Category(id="cat-bills", owner_id=OWNER, code="TAGIH", name="Tagihan", kind="expense"))
        db.add(Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine


def test_asset_valuations_mark_to_market_and_net_worth(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        with TestClient(app) as client:
            # 1. Transfer Rp 2.000.000 from BCA -> Bibit (must NOT count as expense!)
            r_tf = client.post(
                "/v1/transactions",
                headers=HEADERS,
                json={
                    "date": "2026-04-05",
                    "kind": "transfer",
                    "account_id": "acc-bca",
                    "to_account_id": "acc-bibit",
                    "amount": 2_000_000,
                    "description": "Top up Reksadana",
                },
            )
            assert r_tf.status_code == 201, r_tf.text

            # 2. Recording valuation on liquid wallet must be rejected (422)
            r_bad = client.post(
                "/v1/accounts/acc-bca/valuations",
                headers=HEADERS,
                json={"market_value": 9_000_000, "valued_at": "2026-04-10"},
            )
            assert r_bad.status_code == 422

            # 3. Record mark-to-market valuation on Bibit: 7.600.000 vs cost basis 7.000.000 -> +600.000 gain
            r_val = client.post(
                "/v1/accounts/acc-bibit/valuations",
                headers=HEADERS,
                json={"market_value": 7_600_000, "valued_at": "2026-04-10", "note": "Cek Bibit"},
            )
            assert r_val.status_code == 201, r_val.text
            val_id = r_val.json()["valuation"]["id"]

            boot = client.get("/v1/bootstrap", params={"month": "2026-04"}, headers=HEADERS).json()
            assert boot["summary"]["income"] == 0
            assert boot["summary"]["expense"] == 0
            wealth = boot["wealth_overview"]
            assert wealth["liquid_balance"] == 8_000_000
            assert wealth["asset_cost_basis"] == 7_000_000
            assert wealth["asset_balance"] == 7_600_000
            assert wealth["unrealized_gain"] == 600_000
            assert wealth["net_worth"] == 15_600_000

            # 4. Subsequent transfer (+1.000.000 on 2026-04-15) steps up effective market value to 8.600.000!
            r_tf2 = client.post(
                "/v1/transactions",
                headers=HEADERS,
                json={
                    "date": "2026-04-15",
                    "kind": "transfer",
                    "account_id": "acc-bca",
                    "to_account_id": "acc-bibit",
                    "amount": 1_000_000,
                    "description": "Top up Reksadana #2",
                },
            )
            assert r_tf2.status_code == 201
            boot2 = client.get("/v1/bootstrap", params={"month": "2026-04"}, headers=HEADERS).json()
            bibit = next(a for a in boot2["accounts"] if a["id"] == "acc-bibit")
            assert bibit["cost_basis"] == 8_000_000
            assert bibit["market_value"] == 8_600_000
            assert bibit["unrealized_gain"] == 600_000
            assert boot2["wealth_overview"]["net_worth"] == 15_600_000

            # 5. List & delete valuation cleanly
            vals = client.get("/v1/accounts/acc-bibit/valuations", headers=HEADERS).json()
            assert len(vals) == 1
            r_del = client.delete(f"/v1/accounts/acc-bibit/valuations/{val_id}", headers=HEADERS)
            assert r_del.status_code == 204
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_trends_analytics_12_cycles_projection_and_query_budget(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        with Session(engine) as db:
            for m in range(1, 13):
                post_transaction(
                    db,
                    OWNER,
                    TransactionIn(
                        date=date(2025, m, 2),
                        kind="income",
                        account_id="acc-bca",
                        category_id="cat-inc",
                        amount=10_000_000,
                        description=f"Gaji bulan {m}",
                    ),
                )
                post_transaction(
                    db,
                    OWNER,
                    TransactionIn(
                        date=date(2025, m, 10),
                        kind="expense",
                        account_id="acc-bca",
                        category_id="cat-food",
                        amount=2_000_000 + m * 100_000,
                        description=f"Makan bulan {m}",
                    ),
                )
            db.add(
                RecurringBill(
                    id="rb-p4",
                    owner_id=OWNER,
                    name="Internet",
                    amount=400_000,
                    frequency="monthly",
                    due_day=20,
                    next_due_date=date(2025, 12, 20),
                    account_id="acc-bca",
                    category_id="cat-bills",
                    kind="bill",
                    active=True,
                )
            )
            db.commit()

        q_count = 0

        @event.listens_for(engine, "before_cursor_execute")
        def _count(*_args):
            nonlocal q_count
            q_count += 1

        with TestClient(app) as client:
            q_count = 0
            res = client.get("/v1/analytics/trends", params={"cycles": 12, "month": "2025-12"}, headers=HEADERS)
            assert res.status_code == 200, res.text
            assert q_count <= 10, f"Expected O(1) queries for /v1/analytics/trends?cycles=12, got {q_count}"
            payload = res.json()
            assert len(payload["series"]) == 12
            assert len(payload["net_worth_series"]) == 12
            assert payload["series"][0]["month"] == "2025-01"
            assert payload["series"][-1]["month"] == "2025-12"
            assert payload["series"][0]["income"] == 10_000_000
            assert payload["series"][0]["expense"] == 2_100_000
            assert payload["series"][0]["saving_rate"] == 79
            assert payload["category_trends"][0]["name"] == "Makan & minum"
            # Past cycle relative to today must NOT project or attach today's unpaid bills
            assert payload["projection"]["is_current_cycle"] is False
            assert payload["projection"]["unpaid_bills_cycle"] == 0
            assert payload["projection"]["projected_expense"] == payload["series"][-1]["expense"]
            assert payload["projection"]["projected_end_liquid"] == payload["projection"]["current_liquid_balance"]

        # Verify active vs future cycle projection invariants deterministically
        with Session(engine) as db:
            active_res = build_trends_analytics(
                db, OWNER, cycles=12, anchor_month="2025-12", today_date=date(2025, 12, 15)
            )
            proj_act = active_res["projection"]
            assert proj_act["is_current_cycle"] is True
            assert proj_act["days_total"] == 31
            assert proj_act["days_elapsed"] == 15
            assert proj_act["days_remaining"] == 16
            assert proj_act["unpaid_bills_cycle"] == 400_000
            expected_rem = (3_200_000 // 15) * 16 + 400_000
            assert proj_act["projected_expense"] == 3_200_000 + expected_rem
            assert proj_act["projected_end_liquid"] == proj_act["current_liquid_balance"] - expected_rem

            future_res = build_trends_analytics(
                db, OWNER, cycles=6, anchor_month="2026-01", today_date=date(2025, 12, 15)
            )
            proj_fut = future_res["projection"]
            assert proj_fut["is_current_cycle"] is False
            assert proj_fut["days_elapsed"] == 0
            assert proj_fut["days_remaining"] == 31
            assert proj_fut["unpaid_bills_cycle"] == 0
            assert proj_fut["projected_expense"] == 0
            assert proj_fut["projected_end_liquid"] == proj_fut["current_liquid_balance"]

        # Verify nested category_trends tree: archived subcategory included + synthetic "(umum)" node matches parent total
        with Session(engine) as db:
            cat_sub = Category(id="cat-kopi", owner_id=OWNER, code="KOPI", name="Kopi", kind="expense", parent_id="cat-food")
            db.add(cat_sub)
            db.commit()
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 11, 5),
                    kind="expense",
                    account_id="acc-bca",
                    category_id="cat-kopi",
                    amount=500_000,
                    description="Kopi Nov",
                ),
            )
            cat_sub.archived = True
            db.commit()
            tree_res = build_trends_analytics(db, OWNER, cycles=6, anchor_month="2025-12", today_date=date(2025, 12, 15))
            food_node = next(n for n in tree_res["category_trends"] if n["category_id"] == "cat-food")
            child_ids = [c["category_id"] for c in food_node["children"]]
            assert "cat-kopi" in child_ids
            assert "cat-food:own" in child_ids
            # Sum of children equals parent at every cycle index
            for i in range(6):
                assert sum(c["series"][i] for c in food_node["children"]) == food_node["series"][i]
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_encrypted_backup_workbook_archive_and_scheduled_telegram_health(monkeypatch):
    engine = _setup_client(monkeypatch)
    monkeypatch.setenv("SAMSAKU_TELEGRAM_BACKUP_ENABLED", "1")
    monkeypatch.setenv("SAMSAKU_BACKUP_PASSPHRASE", "rahasia-samsaku-2026")
    monkeypatch.setenv("SAMSAKU_TELEGRAM_BACKUP_DAYS", "7")
    monkeypatch.setenv("SAMSAKU_CONNECTOR_STALE_DAYS", "7")
    try:
        with Session(engine) as db:
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2026, 4, 1),
                    kind="expense",
                    account_id="acc-bca",
                    category_id="cat-food",
                    amount=55_000,
                    description="=HYPERLINK(\"http://evil\",\"Kopi\")",
                ),
            )
            # Stale BCA connector last seen 10 days before scheduler run
            db.add(
                Evidence(
                    owner_id=OWNER,
                    source="bca",
                    external_id="bca-old-1",
                    digest="c" * 64,
                    text="Mutasi BCA lama",
                    received_at=datetime(2026, 4, 1, 10, 0, tzinfo=timezone.utc),
                    occurred_at=datetime(2026, 4, 1, 10, 0, tzinfo=timezone.utc),
                    status="posted",
                )
            )
            db.commit()

        with TestClient(app) as client:
            # 1. Self-service AES-256 encrypted backup download & round-trip decryption
            r_enc = client.post(
                "/v1/backups/encrypted",
                headers=HEADERS,
                json={"passphrase": "sandi-backup-kuat"},
            )
            assert r_enc.status_code == 200
            blob = r_enc.content
            assert blob.startswith(BACKUP_MAGIC)
            snap = decrypt_owner_snapshot(blob, "sandi-backup-kuat")
            assert snap["format"] == "samsaku-ledger-snapshot"
            assert len(snap["data"]["accounts"]) == 2
            assert len(snap["data"]["transactions"]) == 1
            with pytest.raises(Exception):
                decrypt_owner_snapshot(blob, "passphrase-salah")

            # 2. Full Excel workbook archive with formula-injection protection
            r_xlsx = client.get("/v1/backups/workbook", headers=HEADERS)
            assert r_xlsx.status_code == 200
            wb = load_workbook(BytesIO(r_xlsx.content))
            assert set(["Dompet", "Kategori", "Transaksi", "Anggaran", "Tagihan_Rutin", "Target_Tabungan", "Valuasi_Aset"]).issubset(
                set(wb.sheetnames)
            )
            tx_rows = list(wb["Transaksi"].iter_rows(values_only=True))
            assert str(tx_rows[1][7]).startswith("'")  # Neutralized formula injection

        # 3. Scheduler sends encrypted backup to Telegram + stale connector health alert (both idempotent!)
        docs_sent: list[tuple[str, str, bytes, str]] = []
        msgs_sent: list[tuple[str, str, list | None]] = []

        t_run = datetime(2026, 4, 12, 21, 5, tzinfo=JAKARTA)
        with Session(engine) as db:
            r1 = run_scheduled_cycle(
                db,
                OWNER,
                now_dt=t_run,
                sender=lambda cid, txt, btns: msgs_sent.append((cid, txt, btns)),
                document_sender=lambda cid, fn, data, cap: docs_sent.append((cid, fn, data, cap)),
            )
        assert r1["backup"]["sent"] is True
        assert len(docs_sent) == 1
        assert docs_sent[0][1].endswith(".samsaku.enc")
        decrypted = decrypt_owner_snapshot(docs_sent[0][2], "rahasia-samsaku-2026")
        assert len(decrypted["data"]["accounts"]) == 2

        assert r1["connector_health"]["sent"] is True
        assert "BCA" in r1["connector_health"]["stale"]
        assert any("BCA" in m[1] for m in msgs_sent)

        # Second run 15 min later must NOT duplicate backup or health alert
        docs_sent.clear()
        msgs_sent.clear()
        with Session(engine) as db:
            r2 = run_scheduled_cycle(
                db,
                OWNER,
                now_dt=t_run + timedelta(minutes=15),
                sender=lambda cid, txt, btns: msgs_sent.append((cid, txt, btns)),
                document_sender=lambda cid, fn, data, cap: docs_sent.append((cid, fn, data, cap)),
            )
        assert r2["backup"]["sent"] is False
        assert r2["backup"]["reason"] == "recent_backup"
        assert r2["connector_health"]["sent"] is False
        assert r2["connector_health"]["reason"] == "already_alerted"
        assert docs_sent == [] and msgs_sent == []
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_category_trends_keeps_net_negative_refund_subcategory():
    from app.services.analytics import _build_category_trends_tree

    parent = Category(id="c-shop", owner_id=OWNER, code="SHOP", name="Belanja", kind="expense")
    child_ok = Category(id="c-cloth", owner_id=OWNER, code="CLOTH", name="Pakaian", kind="expense", parent_id="c-shop")
    child_ref = Category(id="c-elec", owner_id=OWNER, code="ELEC", name="Elektronik", kind="expense", parent_id="c-shop")

    # Elektronik has net -50_000 (50k spend in cycle 0, 100k refund in cycle 1 -> total -50k <= 0)
    series_by_key = {
        "c-shop": [10_000, 0, 0],
        "c-cloth": [200_000, 100_000, 0],
        "c-elec": [50_000, -100_000, 0],
    }
    roots = _build_category_trends_tree([parent, child_ok, child_ref], series_by_key, 3)
    assert len(roots) == 1
    shop = roots[0]
    assert shop["total"] == 260_000  # 10k + 300k - 50k
    child_ids = {c["category_id"] for c in shop["children"]}
    assert child_ids == {"c-cloth", "c-elec", "c-shop:own"}
    elec = next(c for c in shop["children"] if c["category_id"] == "c-elec")
    assert elec["total"] == -50_000
    for i in range(3):
        assert sum(c["series"][i] for c in shop["children"]) == shop["series"][i]


def test_phase4_frontend_modularity():
    for rel in (
        "web/features/analytics/TrendsPanel.tsx",
        "web/features/analytics/AnalyticsView.tsx",
        "web/features/assets/ValuationModal.tsx",
        "web/features/assets/AssetsPage.tsx",
        "web/lib/demoAnalytics.ts",
        "web/features/settings/BackupCard.tsx",
        "web/features/settings/SettingsView.tsx",
        "web/features/masters/MasterForm.tsx",
        "web/features/dashboard/AccountsSection.tsx",
    ):
        path = REPO_ROOT / rel
        assert path.is_file(), f"Missing {rel}"
        lines = len(path.read_text(encoding="utf-8").splitlines())
        assert lines < 400, f"{rel} exceeded 400-line limit ({lines} lines)"
