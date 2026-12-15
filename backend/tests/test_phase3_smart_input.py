"""Phase 3 (v3.1.0) regression tests: auto-learn merchant dictionary, multi-line Telegram batch input, PWA Web Share Target contract, and frontend modularity."""
import json
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Alias, Category, Evidence, Merchant, Transaction, UserSettings
from app.services.telegram import handle_webhook_update

OWNER = "00000000-0000-4000-8000-000000000001"
HEADERS = {"X-Dev-Token": "phase3-token"}
TG_SECRET = "phase3-tg-secret"
REPO_ROOT = Path(__file__).resolve().parents[2]


def _setup_client(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "phase3-token")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "bot-phase3-token")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", TG_SECRET)
    monkeypatch.setenv("TELEGRAM_USER_ID", "777003")

    with Session(engine) as db:
        db.add(
            Account(
                id="acc-bca",
                owner_id=OWNER,
                code="BCA",
                name="myBCA",
                kind="bank",
                opening_date=date(2025, 1, 1),
                opening_balance=5_000_000,
            )
        )
        db.add(
            Account(
                id="acc-cash",
                owner_id=OWNER,
                code="TUNAI",
                name="Tunai",
                kind="cash",
                opening_date=date(2025, 1, 1),
                opening_balance=500_000,
            )
        )
        db.add(Category(id="cat-food", owner_id=OWNER, code="MAKAN", name="Makan & minum", kind="expense"))
        db.add(Category(id="cat-trans", owner_id=OWNER, code="TRANS", name="Transportasi", kind="expense"))
        db.add(Category(id="cat-shop", owner_id=OWNER, code="BELANJA", name="Belanja", kind="expense"))
        db.add(Category(id="cat-other", owner_id=OWNER, code="LAIN", name="Lainnya", kind="expense"))
        db.add(Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.add(UserSettings(owner_id=OWNER, monthly_start_day=1, weekly_start_day=1, default_account_id="acc-bca"))
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine


def test_auto_learn_from_telegram_reviews_and_merchant_crud(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        # 1. Unknown merchant via Telegram initially falls back to Lainnya
        msg1 = {
            "update_id": 8101,
            "message": {
                "date": 1775000000,
                "chat": {"id": 777003, "type": "private"},
                "from": {"id": 777003},
                "text": "mbak ani pojok 25k bca",
            },
        }
        with Session(engine) as db:
            r1 = handle_webhook_update(msg1, db, secret_header=TG_SECRET)
            tx1 = db.scalar(select(Transaction).where(Transaction.owner_id == OWNER, Transaction.source_ref == "8101"))
            assert tx1 is not None
            assert tx1.category_id == "cat-other"
            assert "Tercatat" in r1["text"]
            tx1_id = tx1.id

        # 2. Owner corrects category via Telegram inline button [Ganti Kategori] -> cat-food
        cb_chcat = {
            "update_id": 8102,
            "callback_query": {
                "id": "cb-sc-1",
                "from": {"id": 777003},
                "data": f"sc|{tx1_id[:24]}|cat-food",
                "message": {"message_id": 99, "chat": {"id": 777003, "type": "private"}},
            },
        }
        with Session(engine) as db:
            r_cb = handle_webhook_update(cb_chcat, db, secret_header=TG_SECRET)
            assert r_cb["method"] == "editMessageText"
            assert "Makan & minum" in r_cb["text"]

        # 3. Verify /v1/merchants & /v1/bootstrap expose learned rule & prioritized category_hints
        with TestClient(app) as client:
            rules = client.get("/v1/merchants", headers=HEADERS).json()
            assert len(rules) == 1
            assert rules[0]["default_category_id"] == "cat-food"
            assert "mbak ani pojok" in rules[0]["aliases"]

            boot = client.get("/v1/bootstrap", headers=HEADERS).json()
            assert len(boot["merchants"]) == 1
            learned_hints = [h for h in boot["category_hints"] if h.get("source") == "learned"]
            assert learned_hints and learned_hints[0]["category_id"] == "cat-food"

            # 4. Next Telegram message for the same merchant auto-classifies as cat-food immediately!
            msg2 = {
                "update_id": 8103,
                "message": {
                    "date": 1775086400,
                    "chat": {"id": 777003, "type": "private"},
                    "from": {"id": 777003},
                    "text": "mbak ani pojok 30k tunai",
                },
            }
            with Session(engine) as db:
                handle_webhook_update(msg2, db, secret_header=TG_SECRET)
                tx2 = db.scalar(select(Transaction).where(Transaction.owner_id == OWNER, Transaction.source_ref == "8103"))
                assert tx2 is not None
                assert tx2.category_id == "cat-food"

            # 5. Learned rule overrides generic static rules (e.g., "Kopi Kantor" -> Belanja beats static "kopi" -> Makan)
            r_new = client.post(
                "/v1/merchants",
                headers=HEADERS,
                json={"name": "Kopi Kantor", "default_category_id": "cat-shop", "aliases": ["kopi pantry"]},
            )
            assert r_new.status_code == 201, r_new.text
            created_rule = r_new.json()
            msg3 = {
                "update_id": 8104,
                "message": {
                    "date": 1775172800,
                    "chat": {"id": 777003, "type": "private"},
                    "from": {"id": 777003},
                    "text": "kopi pantry 45k bca",
                },
            }
            with Session(engine) as db:
                handle_webhook_update(msg3, db, secret_header=TG_SECRET)
                tx3 = db.scalar(select(Transaction).where(Transaction.owner_id == OWNER, Transaction.source_ref == "8104"))
                assert tx3 is not None
                assert tx3.category_id == "cat-shop"

            # 6. Auto-learn from Review resolution & Transaction learn_merchant flag
            with Session(engine) as db:
                ev = Evidence(
                    id="ev-learn-1",
                    owner_id=OWNER,
                    source="bca",
                    external_id="bca-ext-1",
                    digest="b" * 64,
                    text="Transfer QRIS Toko Melati",
                    status="review",
                    parsed={"merchant_name": "Toko Melati"},
                )
                db.add(ev)
                db.commit()
            r_res = client.post(
                "/v1/reviews/ev-learn-1/resolve",
                headers=HEADERS,
                json={
                    "action": "post",
                    "transaction": {
                        "date": "2026-05-01",
                        "kind": "expense",
                        "account_id": "acc-bca",
                        "amount": 75_000,
                        "category_id": "cat-shop",
                        "description": "Toko Melati",
                    },
                },
            )
            assert r_res.status_code == 200, r_res.text
            rules_after = client.get("/v1/merchants", headers=HEADERS).json()
            assert any(r["name"].lower() == "toko melati" and r["default_category_id"] == "cat-shop" for r in rules_after)

            # 7. Edit & delete merchant rule cleanly
            r_patch = client.patch(
                f"/v1/merchants/{created_rule['id']}",
                headers=HEADERS,
                json={"default_category_id": "cat-food", "aliases": ["pantry kantor"]},
            )
            assert r_patch.status_code == 200
            assert r_patch.json()["default_category_id"] == "cat-food"
            r_del = client.delete(f"/v1/merchants/{created_rule['id']}", headers=HEADERS)
            assert r_del.status_code == 204
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_telegram_multiline_batch_input_and_idempotency(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        batch_update = {
            "update_id": 8801,
            "message": {
                "date": 1775259200,
                "chat": {"id": 777003, "type": "private"},
                "from": {"id": 777003},
                "text": "parkir 5rb\nmakan siang 35k\nkopi 22k bca",
            },
        }
        with Session(engine) as db:
            rep1 = handle_webhook_update(batch_update, db, secret_header=TG_SECRET)
            txs = list(
                db.scalars(
                    select(Transaction)
                    .where(Transaction.owner_id == OWNER, Transaction.source == "telegram")
                    .order_by(Transaction.source_ref)
                ).all()
            )
            assert len(txs) == 3
            assert [t.source_ref for t in txs] == ["8801:1", "8801:2", "8801:3"]
            assert [t.amount for t in txs] == [5_000, 35_000, 22_000]
            assert txs[0].category_id == "cat-trans"
            assert txs[1].category_id == "cat-food"
            assert txs[2].category_id == "cat-food"
            assert "3 transaksi batch tercatat" in rep1["text"]
            assert "Rp62.000" in rep1["text"]

        # Replaying identical update_id must be idempotent (still 3 transactions)
        with Session(engine) as db:
            rep2 = handle_webhook_update(batch_update, db, secret_header=TG_SECRET)
            tx_count = len(db.scalars(select(Transaction).where(Transaction.owner_id == OWNER)).all())
            assert tx_count == 3
            assert "3 transaksi batch tercatat" in rep2["text"]

        # Mixed batch: 2 valid lines + 1 ambiguous line missing nominal -> 2 saved + 1 queued to review
        mixed_update = {
            "update_id": 8802,
            "message": {
                "date": 1775345600,
                "chat": {"id": 777003, "type": "private"},
                "from": {"id": 777003},
                "text": "bensin 40k tunai\nbakso 18k\nbeli cemilan sore",
            },
        }
        with Session(engine) as db:
            rep_mix = handle_webhook_update(mixed_update, db, secret_header=TG_SECRET)
            reviews = list(
                db.scalars(select(Evidence).where(Evidence.owner_id == OWNER, Evidence.status == "review")).all()
            )
            assert "2 transaksi batch tercatat" in rep_mix["text"]
            assert "1 masuk Tinjauan" in rep_mix["text"]
            assert len(reviews) == 1
            assert reviews[0].external_id == "8802:3"
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_merchants_query_budget_and_anti_n_plus_1(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        with Session(engine) as db:
            for i in range(15):
                m = Merchant(
                    id=f"m-{i}",
                    owner_id=OWNER,
                    code=f"M{i}",
                    name=f"Toko {i}",
                    default_category_id="cat-shop",
                )
                db.add(m)
                db.add(Alias(owner_id=OWNER, merchant_id=f"m-{i}", name=f"toko {i}"))
            db.commit()

        q_count = 0

        @event.listens_for(engine, "before_cursor_execute")
        def _count(*_args):
            nonlocal q_count
            q_count += 1

        with TestClient(app) as client:
            q_count = 0
            res_m = client.get("/v1/merchants", headers=HEADERS)
            assert res_m.status_code == 200
            assert len(res_m.json()) == 15
            assert q_count <= 5, f"Expected O(1) queries for /v1/merchants, got {q_count}"

            q_count = 0
            res_boot = client.get("/v1/bootstrap", headers=HEADERS)
            assert res_boot.status_code == 200
            assert len(res_boot.json()["merchants"]) == 15
            # +2 constant queries since v3.5: budget_months overrides + month_plans expected income.
            assert q_count <= 18, f"Expected bounded queries for /v1/bootstrap with 15 merchants, got {q_count}"
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_pwa_share_target_and_phase3_frontend_modularity():
    manifest = json.loads((REPO_ROOT / "web" / "public" / "manifest.webmanifest").read_text(encoding="utf-8"))
    st = manifest.get("share_target")
    assert st is not None
    assert st["action"] == "/?share-target=1"
    assert st["method"] == "POST"
    assert st["enctype"] == "multipart/form-data"
    assert st["params"]["files"][0]["name"] == "receipt"

    sw = (REPO_ROOT / "web" / "public" / "sw.js").read_text(encoding="utf-8")
    assert "share-target" in sw
    assert "samsaku-share-v1" in sw
    assert "/?shared=receipt" in sw

    for rel in (
        "web/features/masters/MerchantRulesPanel.tsx",
        "web/features/categories/CategoriesPage.tsx",
        "web/features/transactions/EntryForm.tsx",
        "web/features/transactions/useReceiptAutoFill.ts",
        "web/features/transactions/entryPayload.ts",
        "web/app/page.tsx",
        "web/components/layout/AppDialogs.tsx",
        "web/lib/shareTarget.ts",
    ):
        path = REPO_ROOT / rel
        assert path.is_file(), f"Missing {rel}"
        lines = len(path.read_text(encoding="utf-8").splitlines())
        assert lines < 400, f"{rel} exceeded 400-line limit ({lines} lines)"
