"""Phase 1 (v2.9.0) tests: hybrid goals + target_date, cross-cycle search, 2-mode reconcile, and /v1/events rate-limit."""
from datetime import date
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.core.rate_limit import reset_rate_limiters
from app.main import app
from app.models import Account, Allocation, Category, Goal, Reserve, Scheme, Transaction
from app.schemas import SplitIn, TransactionIn
from app.services.transactions import post_transaction

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_app_client(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    owner_id = str(uuid4())
    monkeypatch.setenv("OWNER_ID", owner_id)
    monkeypatch.setenv("SAMSAKU_ENV", "development")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "p1-token")
    reset_rate_limiters()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine, owner_id, {"X-Dev-Token": "p1-token"}


def test_hybrid_goals_target_date_allocate_release_and_scheme_delete(monkeypatch):
    engine, owner_id, headers = _make_app_client(monkeypatch)
    try:
        with Session(engine) as db:
            db.add(
                Account(
                    id="acc-bca",
                    owner_id=owner_id,
                    code="BCA",
                    name="myBCA",
                    kind="bank",
                    opening_date=date(2026, 1, 1),
                    opening_balance=3_000_000,
                )
            )
            db.commit()

        with TestClient(app) as client:
            # Create goal with target_date persisted
            create = client.post(
                "/v1/goals",
                headers=headers,
                json={"name": "Dana Darurat", "target": 6_000_000, "target_date": "2027-06-30"},
            )
            assert create.status_code == 201
            goal = create.json()
            assert goal["target_date"] == "2027-06-30"
            assert goal["monthly_suggestion"] is not None and goal["monthly_suggestion"] > 0
            goal_id = goal["id"]

            # Direct allocate 1_200_000 from myBCA free balance
            alloc = client.post(
                f"/v1/goals/{goal_id}/allocate",
                headers=headers,
                json={"account_id": "acc-bca", "amount": 1_200_000},
            )
            assert alloc.status_code == 200
            body = alloc.json()
            assert body["reserved"] == 1_200_000
            assert body["remaining_target"] == 4_800_000
            assert body["percent"] == 20
            assert body["allocations"] == [{"account_id": "acc-bca", "account_name": "myBCA", "amount": 1_200_000}]

            # Bootstrap wealth_overview reflects reserved & free_liquid_balance accurately
            boot = client.get("/v1/bootstrap", params={"month": "2026-02"}, headers=headers).json()
            assert boot["wealth_overview"]["liquid_balance"] == 3_000_000
            assert boot["wealth_overview"]["reserved_balance"] == 1_200_000
            assert boot["wealth_overview"]["free_liquid_balance"] == 1_800_000

            # Over-allocating beyond free balance (1_800_000) fails cleanly with 422
            too_much = client.post(
                f"/v1/goals/{goal_id}/allocate",
                headers=headers,
                json={"account_id": "acc-bca", "amount": 2_000_000},
            )
            assert too_much.status_code == 422

            # Direct release 400_000 back to free balance
            rel = client.post(
                f"/v1/goals/{goal_id}/release",
                headers=headers,
                json={"account_id": "acc-bca", "amount": 400_000},
            )
            assert rel.status_code == 200
            assert rel.json()["reserved"] == 800_000

            # Releasing more than remaining fails cleanly
            bad_rel = client.post(
                f"/v1/goals/{goal_id}/release",
                headers=headers,
                json={"account_id": "acc-bca", "amount": 900_000},
            )
            assert bad_rel.status_code == 422

            # Update goal name, target & clear target_date
            upd = client.patch(
                f"/v1/goals/{goal_id}",
                headers=headers,
                json={"name": "Dana Darurat Utama", "target": 8_000_000, "clear_target_date": True},
            )
            assert upd.status_code == 200
            assert upd.json()["name"] == "Dana Darurat Utama"
            assert upd.json()["target"] == 8_000_000
            assert upd.json()["target_date"] is None
            assert upd.json()["monthly_suggestion"] is None

            # Delete goal releases direct reserves back to wallet free balance (reserved -> 0)
            assert client.delete(f"/v1/goals/{goal_id}", headers=headers).status_code == 204
            accs = client.get("/v1/accounts", headers=headers).json()
            assert accs[0]["reserved"] == 0
            assert accs[0]["free_balance"] == 3_000_000

            # Scheme deletion: allowed when unused, blocked with 409 when already applied
            sch_res = client.post(
                "/v1/schemes",
                headers=headers,
                json={"name": "Skema Hapus", "cycle_day": 1, "rules": [{"name": "Sisa", "mode": "remainder"}]},
            )
            assert sch_res.status_code == 201
            sch_id = sch_res.json()["id"]
            assert client.delete(f"/v1/schemes/{sch_id}", headers=headers).status_code == 204

            sch2 = client.post(
                "/v1/schemes",
                headers=headers,
                json={"name": "Skema Terpakai", "cycle_day": 1, "rules": [{"name": "Sisa", "mode": "remainder"}]},
            ).json()["id"]
            with Session(engine) as db:
                db.add(
                    Allocation(
                        owner_id=owner_id,
                        scheme_id=sch2,
                        request_id="req-lock",
                        date=date(2026, 2, 1),
                        cycle_start=date(2026, 2, 1),
                        snapshot={},
                    )
                )
                db.commit()
            assert client.delete(f"/v1/schemes/{sch2}", headers=headers).status_code == 409
    finally:
        reset_rate_limiters()
        app.dependency_overrides.clear()
        engine.dispose()


def test_cross_cycle_search_filters_splits_and_query_budget(monkeypatch):
    engine, owner_id, headers = _make_app_client(monkeypatch)
    try:
        with Session(engine) as db:
            a1 = Account(id="a1", owner_id=owner_id, code="BCA", name="myBCA", kind="bank", opening_date=date(2025, 1, 1), opening_balance=10_000_000)
            a2 = Account(id="a2", owner_id=owner_id, code="GOPAY", name="GoPay", kind="ewallet", opening_date=date(2025, 1, 1), opening_balance=500_000)
            c_food = Category(id="c-food", owner_id=owner_id, code="FOOD", name="Makan", kind="expense")
            c_kopi = Category(id="c-kopi", owner_id=owner_id, code="KOPI", name="Kopi", kind="expense", parent_id="c-food")
            c_shop = Category(id="c-shop", owner_id=owner_id, code="SHOP", name="Belanja", kind="expense")
            db.add_all([a1, a2, c_food, c_kopi, c_shop])
            db.flush()

            # Transactions spanning 2025 and 2026
            post_transaction(db, owner_id, TransactionIn(date=date(2025, 6, 15), kind="expense", account_id="a2", category_id="c-kopi", amount=35_000, description="Kopi Tuku Kemang"))
            post_transaction(db, owner_id, TransactionIn(date=date(2026, 2, 10), kind="transfer", account_id="a1", to_account_id="a2", amount=500_000, fee=1_000, description="Top up bulanan"))
            post_transaction(
                db,
                owner_id,
                TransactionIn(
                    date=date(2026, 3, 5),
                    kind="expense",
                    account_id="a1",
                    amount=250_000,
                    description="Superindo campuran",
                    splits=[SplitIn(category_id="c-food", amount=100_000), SplitIn(category_id="c-shop", amount=150_000)],
                ),
            )
            db.commit()

        q_count = 0

        @event.listens_for(engine, "before_cursor_execute")
        def _count(*_args):
            nonlocal q_count
            q_count += 1

        with TestClient(app) as client:
            # 1. Cross-year search by description text
            q_count = 0
            r_text = client.get("/v1/transactions", params={"q": "tuku"}, headers=headers)
            assert r_text.status_code == 200
            assert len(r_text.json()) == 1
            assert r_text.json()[0]["date"] == "2025-06-15"
            assert q_count <= 8

            # 2. Search by numeric amount
            r_amt = client.get("/v1/transactions", params={"q": "35000"}, headers=headers)
            assert r_amt.status_code == 200
            assert len(r_amt.json()) == 1

            # 3. Category filter includes parent + subcategory + Split rows
            r_cat = client.get("/v1/transactions", params={"category_id": "c-food"}, headers=headers)
            assert r_cat.status_code == 200
            assert len(r_cat.json()) == 2  # Kopi (child of Makan) + Superindo split

            # 4. Account filter includes transfer destination account
            r_acc = client.get("/v1/transactions", params={"account_id": "a2"}, headers=headers)
            assert r_acc.status_code == 200
            assert len(r_acc.json()) == 2  # Kopi + transfer into GoPay

            # 5. Amount bounds + pagination
            r_range = client.get(
                "/v1/transactions",
                params={"min_amount": 100_000, "max_amount": 300_000, "limit": 1, "offset": 0},
                headers=headers,
            )
            assert r_range.status_code == 200
            assert len(r_range.json()) == 1
            assert r_range.json()[0]["amount"] == 250_000
    finally:
        reset_rate_limiters()
        app.dependency_overrides.clear()
        engine.dispose()


def test_account_reconcile_two_modes_and_events_rate_limit(monkeypatch):
    engine, owner_id, headers = _make_app_client(monkeypatch)
    monkeypatch.setenv("SAMSAKU_RATE_LIMIT_WEBHOOK_PER_MIN", "2")
    monkeypatch.setenv("BCA_TOKEN", "bca-sec")
    try:
        with Session(engine) as db:
            db.add_all(
                [
                    Account(
                        id="a-cash",
                        owner_id=owner_id,
                        code="CASH",
                        name="Tunai",
                        kind="cash",
                        opening_date=date(2026, 1, 1),
                        opening_balance=200_000,
                    ),
                    Account(id="a-new", owner_id=owner_id, code="NEW", name="Baru", kind="ewallet"),
                    Category(id="c-adj", owner_id=owner_id, code="ADJ", name="Lainnya", kind="expense"),
                ]
            )
            db.commit()

        with TestClient(app) as client:
            # 1. Zero-delta reconcile is a no-op
            noop = client.post(
                "/v1/accounts/a-cash/reconcile",
                headers=headers,
                json={"actual_balance": 200_000, "mode": "transaction"},
            )
            assert noop.status_code == 200
            assert noop.json()["changed"] is False
            assert noop.json()["transaction_id"] is None

            # 2. Mode "transaction": actual 165_000 vs 200_000 -> posts expense 35_000 (source="reconcile")
            rec_tx = client.post(
                "/v1/accounts/a-cash/reconcile",
                headers=headers,
                json={
                    "actual_balance": 165_000,
                    "mode": "transaction",
                    "date": "2026-02-15",
                    "category_id": "c-adj",
                    "description": "Selisih parkir",
                },
            )
            assert rec_tx.status_code == 200
            body = rec_tx.json()
            assert body["changed"] is True
            assert body["delta"] == -35_000
            assert body["balance"] == 165_000
            assert body["transaction_id"] is not None

            with Session(engine) as db:
                tx = db.get(Transaction, body["transaction_id"])
                assert tx is not None and tx.source == "reconcile" and tx.kind == "expense" and tx.amount == 35_000

            # 3. Mode "opening_balance": actual 195_000 vs 165_000 -> adjusts opening_balance (+30_000), ZERO new tx!
            rec_open = client.post(
                "/v1/accounts/a-cash/reconcile",
                headers=headers,
                json={"actual_balance": 195_000, "mode": "opening_balance"},
            )
            assert rec_open.status_code == 200
            assert rec_open.json()["changed"] is True
            assert rec_open.json()["delta"] == 30_000
            assert rec_open.json()["balance"] == 195_000
            assert rec_open.json()["transaction_id"] is None
            assert len(client.get("/v1/transactions", headers=headers).json()) == 1

            # 4. Unconfigured wallet requires opening_balance mode
            fail_unconf = client.post(
                "/v1/accounts/a-new/reconcile",
                headers=headers,
                json={"actual_balance": 50_000, "mode": "transaction"},
            )
            assert fail_unconf.status_code == 422
            ok_unconf = client.post(
                "/v1/accounts/a-new/reconcile",
                headers=headers,
                json={"actual_balance": 50_000, "mode": "opening_balance", "date": "2026-02-01"},
            )
            assert ok_unconf.status_code == 200
            assert ok_unconf.json()["balance"] == 50_000

            # 5. Rate-limit hardening on /v1/events/{source}
            ev_headers = {"Authorization": "Bearer bca-sec"}
            for i in range(2):
                r = client.post(
                    "/v1/events/bca",
                    headers=ev_headers,
                    json={"external_id": f"ev-{i}", "text": f"Mutasi {i}"},
                )
                assert r.status_code == 200
            blocked = client.post(
                "/v1/events/bca",
                headers=ev_headers,
                json={"external_id": "ev-3", "text": "Mutasi 3"},
            )
            assert blocked.status_code == 429
            assert int(blocked.headers["Retry-After"]) >= 1
    finally:
        reset_rate_limiters()
        app.dependency_overrides.clear()
        engine.dispose()


def test_phase1_frontend_modularity():
    for rel in (
        "web/features/budgets/GoalsPanel.tsx",
        "web/features/budgets/GoalActionModal.tsx",
        "web/features/budgets/SchemeWizardModal.tsx",
        "web/features/budgets/SchemeManageTab.tsx",
        "web/features/masters/ReconcileAccountModal.tsx",
        "web/features/transactions/TransactionsToolbar.tsx",
        "web/features/transactions/TransactionsView.tsx",
    ):
        lines = (REPO_ROOT / rel).read_text(encoding="utf-8").splitlines()
        assert len(lines) < 400, f"{rel} melebihi batas modular 400 baris ({len(lines)} baris)"
