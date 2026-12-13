"""Phase 7 (v3.5.0) regression tests: exact decimal shorthand rupiah, Telegram transfer NLP, atomic budget transfer (Roll with the Punches), guilt-free insights, and FinPlan/iOS frontend modularity."""
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Budget, Category, Transaction, UserSettings
from app.services.calculations import rupiah
from app.services.telegram import handle_webhook_update

OWNER = "00000000-0000-4000-8000-000000000001"
HEADERS = {"X-Dev-Token": "phase7-token"}
TG_SECRET = "phase7-tg-secret"
REPO_ROOT = Path(__file__).resolve().parents[2]


def _setup_client(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "phase7-token")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "bot-phase7-token")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", TG_SECRET)
    monkeypatch.setenv("TELEGRAM_USER_ID", "777007")

    with Session(engine) as db:
        db.add_all(
            [
                Account(
                    id="acc-bca",
                    owner_id=OWNER,
                    code="BCA",
                    name="myBCA",
                    kind="bank",
                    opening_date=date(2025, 1, 1),
                    opening_balance=10_000_000,
                ),
                Account(
                    id="acc-gopay",
                    owner_id=OWNER,
                    code="GOPAY",
                    name="GoPay",
                    kind="ewallet",
                    opening_date=date(2025, 1, 1),
                    opening_balance=500_000,
                ),
                Account(
                    id="acc-cash",
                    owner_id=OWNER,
                    code="TUNAI",
                    name="Tunai",
                    kind="cash",
                    opening_date=date(2025, 1, 1),
                    opening_balance=200_000,
                ),
                Category(id="cat-food", owner_id=OWNER, code="MAKAN", name="Makan & minum", kind="expense"),
                Category(id="cat-fun", owner_id=OWNER, code="HIBURAN", name="Hiburan", kind="expense"),
                Category(id="cat-shop", owner_id=OWNER, code="BELANJA", name="Belanja", kind="expense"),
                Category(id="cat-arch", owner_id=OWNER, code="ARSIP", name="Arsip", kind="expense", archived=True),
                Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"),
                UserSettings(owner_id=OWNER, monthly_start_day=1, weekly_start_day=1, default_account_id="acc-bca"),
            ]
        )
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine


def test_rupiah_exact_decimal_shorthand():
    assert rupiah("1,5jt") == 1_500_000
    assert rupiah("1.5jt") == 1_500_000
    assert rupiah("1.25jt") == 1_250_000
    assert rupiah("2,5rb") == 2_500
    assert rupiah("2.5k") == 2_500
    assert rupiah("Rp 1,5jt") == 1_500_000
    assert rupiah("1.2345k") is None
    assert rupiah("1500,50") is None


def test_telegram_transfer_nlp_single_and_batch(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        # 1. Explicit transfer with admin fee auto-saves as kind='transfer'
        msg1 = {
            "update_id": 9701,
            "message": {
                "date": 1775000000,
                "chat": {"id": 777007, "type": "private"},
                "from": {"id": 777007},
                "text": "tf 500rb dari BCA ke GoPay admin 2500",
            },
        }
        with Session(engine) as db:
            r1 = handle_webhook_update(msg1, db, secret_header=TG_SECRET)
            tx1 = db.scalar(select(Transaction).where(Transaction.owner_id == OWNER, Transaction.source_ref == "9701"))
            assert tx1 is not None
            assert tx1.kind == "transfer"
            assert tx1.account_id == "acc-bca"
            assert tx1.to_account_id == "acc-gopay"
            assert tx1.amount == 500_000
            assert tx1.fee == 2_500
            assert "Transfer" in r1["text"]
            assert "admin Rp2.500" in r1["text"]

        # 2. Topup shorthand ("topup gopay 200rb bca") maps destination=GoPay, source=BCA
        msg2 = {
            "update_id": 9702,
            "message": {
                "date": 1775000100,
                "chat": {"id": 777007, "type": "private"},
                "from": {"id": 777007},
                "text": "topup gopay 200rb bca",
            },
        }
        with Session(engine) as db:
            handle_webhook_update(msg2, db, secret_header=TG_SECRET)
            tx2 = db.scalar(select(Transaction).where(Transaction.owner_id == OWNER, Transaction.source_ref == "9702"))
            assert tx2 is not None
            assert tx2.kind == "transfer"
            assert tx2.account_id == "acc-bca"
            assert tx2.to_account_id == "acc-gopay"
            assert tx2.amount == 200_000

        # 3. Tarik tunai ("tarik tunai 1,5jt bca") resolves cash wallet automatically
        msg3 = {
            "update_id": 9703,
            "message": {
                "date": 1775000200,
                "chat": {"id": 777007, "type": "private"},
                "from": {"id": 777007},
                "text": "tarik tunai 1,5jt bca",
            },
        }
        with Session(engine) as db:
            handle_webhook_update(msg3, db, secret_header=TG_SECRET)
            tx3 = db.scalar(select(Transaction).where(Transaction.owner_id == OWNER, Transaction.source_ref == "9703"))
            assert tx3 is not None
            assert tx3.kind == "transfer"
            assert tx3.account_id == "acc-bca"
            assert tx3.to_account_id == "acc-cash"
            assert tx3.amount == 1_500_000

        # 4. Incomplete transfer (only 1 account) must NOT mis-record as expense -> enters Tinjauan
        msg4 = {
            "update_id": 9704,
            "message": {
                "date": 1775000300,
                "chat": {"id": 777007, "type": "private"},
                "from": {"id": 777007},
                "text": "tf 100rb bca",
            },
        }
        with Session(engine) as db:
            r4 = handle_webhook_update(msg4, db, secret_header=TG_SECRET)
            tx4 = db.scalar(select(Transaction).where(Transaction.owner_id == OWNER, Transaction.source_ref == "9704"))
            assert tx4 is None
            assert "Tinjauan" in r4["text"]

        # 5. Multi-line batch mixing decimal-shorthand transfer + expense
        msg5 = {
            "update_id": 9705,
            "message": {
                "date": 1775000400,
                "chat": {"id": 777007, "type": "private"},
                "from": {"id": 777007},
                "text": "tf 2,5rb bca ke gopay\nkopi 25rb gopay",
            },
        }
        with Session(engine) as db:
            r5 = handle_webhook_update(msg5, db, secret_header=TG_SECRET)
            batch_txs = list(
                db.scalars(
                    select(Transaction)
                    .where(Transaction.owner_id == OWNER, Transaction.source_ref.like("9705:%"))
                    .order_by(Transaction.source_ref)
                ).all()
            )
            assert len(batch_txs) == 2
            assert batch_txs[0].kind == "transfer"
            assert batch_txs[0].amount == 2_500
            assert batch_txs[1].kind == "expense"
            assert batch_txs[1].amount == 25_000
            assert "2 transaksi batch tercatat" in r5["text"]
    finally:
        app.dependency_overrides.clear()


def test_budget_transfer_atomic_and_validations(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        with TestClient(app) as client:
            assert client.post("/v1/budgets", headers=HEADERS, json={"category_id": "cat-fun", "amount": 1_000_000}).status_code == 201
            assert client.post("/v1/budgets", headers=HEADERS, json={"category_id": "cat-food", "amount": 1_500_000}).status_code == 201

            # 1. Valid shift between two budgeted categories
            queries = []

            def count_sql(_conn, _cursor, statement, *_args):
                queries.append(statement)

            event.listen(engine, "before_cursor_execute", count_sql)
            try:
                res = client.post(
                    "/v1/budgets/transfer",
                    headers=HEADERS,
                    json={"from_category_id": "cat-fun", "to_category_id": "cat-food", "amount": 250_000},
                )
            finally:
                event.remove(engine, "before_cursor_execute", count_sql)

            assert res.status_code == 200, res.text
            body = res.json()
            assert body["amount"] == 250_000
            assert body["from_budget"]["amount"] == 750_000
            assert body["to_budget"]["amount"] == 1_750_000
            assert len(queries) <= 12

            # 2. Valid shift into previously unbudgeted expense category (auto-creates budget)
            res2 = client.post(
                "/v1/budgets/transfer",
                headers=HEADERS,
                json={"from_category_id": "cat-fun", "to_category_id": "cat-shop", "amount": 200_000},
            )
            assert res2.status_code == 200, res2.text
            assert res2.json()["from_budget"]["amount"] == 550_000
            assert res2.json()["to_budget"]["amount"] == 200_000

            # 3. Same category rejected (422)
            assert (
                client.post(
                    "/v1/budgets/transfer",
                    headers=HEADERS,
                    json={"from_category_id": "cat-fun", "to_category_id": "cat-fun", "amount": 50_000},
                ).status_code
                == 422
            )

            # 4. Depleting source budget completely rejected (must keep >= Rp1 for DB CHECK constraint)
            assert (
                client.post(
                    "/v1/budgets/transfer",
                    headers=HEADERS,
                    json={"from_category_id": "cat-fun", "to_category_id": "cat-food", "amount": 550_000},
                ).status_code
                == 422
            )

            # 5. Income or archived target category rejected (422)
            assert (
                client.post(
                    "/v1/budgets/transfer",
                    headers=HEADERS,
                    json={"from_category_id": "cat-fun", "to_category_id": "cat-inc", "amount": 50_000},
                ).status_code
                == 422
            )
            assert (
                client.post(
                    "/v1/budgets/transfer",
                    headers=HEADERS,
                    json={"from_category_id": "cat-fun", "to_category_id": "cat-arch", "amount": 50_000},
                ).status_code
                == 422
            )

            # Verify DB persisted exact final balances
            with Session(engine) as db:
                rows = {b.category_id: b.amount for b in db.scalars(select(Budget).where(Budget.owner_id == OWNER)).all()}
                assert rows == {"cat-fun": 550_000, "cat-food": 1_750_000, "cat-shop": 200_000}
    finally:
        app.dependency_overrides.clear()


def test_phase7_frontend_modularity_and_ios_contract():
    layout_src = (REPO_ROOT / "web/app/layout.tsx").read_text(encoding="utf-8")
    assert 'viewportFit: "cover"' in layout_src
    assert "appleWebApp" in layout_src

    all_css = "\n".join(
        p.read_text(encoding="utf-8")
        for p in sorted((REPO_ROOT / "web/styles").glob("*.css"))
    )
    assert "min-height: 44px;" in all_css
    assert "--warn-solid-bg: #9e5b12;" in all_css
    assert "var(--warn-solid-bg)" in all_css

    phase7_files = [
        "web/app/page.tsx",
        "web/hooks/usePrivacy.tsx",
        "web/lib/privacy.ts",
        "web/lib/calculator.ts",
        "web/lib/quickParse.ts",
        "web/components/ui/Money.tsx",
        "web/components/ui/EmptyState.tsx",
        "web/features/transactions/EntryForm.tsx",
        "web/features/transactions/EntryAmountBox.tsx",
        "web/features/transactions/EntryDescriptionField.tsx",
        "web/features/transactions/EntryNumpad.tsx",
        "web/features/transactions/EntryQuickTextBar.tsx",
        "web/features/transactions/useEntryCalculator.ts",
        "web/features/budgets/BudgetsView.tsx",
        "web/features/budgets/BudgetTransferModal.tsx",
        "web/features/analytics/SpendingPaceChart.tsx",
        "web/features/dashboard/DashboardView.tsx",
    ]
    for rel in phase7_files:
        lines = len((REPO_ROOT / rel).read_text(encoding="utf-8").splitlines())
        assert lines < 400, f"{rel} exceeded 400-line limit ({lines} lines)"
