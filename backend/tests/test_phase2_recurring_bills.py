"""Phase 2 (v3.0.0) regression tests: recurring bills, fixed-tenor installments, wealth/pacing integration, asyncio scheduler, Telegram callbacks, and frontend modularity."""
from datetime import date, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import JAKARTA
from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Budget, Category, FileJob, RecurringBill, Transaction
from app.services.bills import advance_due_date
from app.services.scheduler import run_scheduled_cycle
from app.services.telegram import handle_webhook_update

OWNER = "00000000-0000-4000-8000-000000000001"
HEADERS = {"X-Dev-Token": "phase2-token"}


def _setup_client(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "phase2-token")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "bot-phase2-token")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "phase2-tg-secret")
    monkeypatch.setenv("TELEGRAM_USER_ID", "777001")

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
        db.add(Category(id="cat-bills", owner_id=OWNER, code="TAGIHAN", name="Tagihan", kind="expense"))
        db.add(Category(id="cat-shop", owner_id=OWNER, code="BELANJA", name="Belanja", kind="expense"))
        db.add(Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.add(Budget(owner_id=OWNER, category_id="cat-bills", amount=1_500_000))
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine


def test_recurring_bill_crud_pay_skip_and_installment_completion(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        assert advance_due_date(date(2026, 1, 31), "monthly", 31) == date(2026, 2, 28)
        assert advance_due_date(date(2026, 2, 28), "monthly", 31) == date(2026, 3, 31)
        assert advance_due_date(date(2026, 4, 1), "weekly", 3) == date(2026, 4, 8)
        assert advance_due_date(date(2024, 2, 29), "yearly", 29) == date(2025, 2, 28)

        with TestClient(app) as client:
            today_wib = datetime.now(JAKARTA).date()
            due_soon = today_wib + timedelta(days=2)

            # Create a monthly bill
            r_create = client.post(
                "/v1/recurring-bills",
                headers=HEADERS,
                json={
                    "name": "Internet WiFi",
                    "amount": 350_000,
                    "frequency": "monthly",
                    "next_due_date": due_soon.isoformat(),
                    "account_id": "acc-bca",
                    "category_id": "cat-bills",
                    "remind_days_before": 3,
                },
            )
            assert r_create.status_code == 201, r_create.text
            bill = r_create.json()
            assert bill["status"] == "due_soon"
            assert bill["kind"] == "bill"

            # Create a 2-tenor installment (1 already paid)
            r_inst = client.post(
                "/v1/recurring-bills",
                headers=HEADERS,
                json={
                    "name": "Cicilan Laptop",
                    "amount": 500_000,
                    "frequency": "monthly",
                    "next_due_date": today_wib.isoformat(),
                    "account_id": "acc-bca",
                    "category_id": "cat-shop",
                    "kind": "installment",
                    "total_installments": 2,
                    "paid_installments": 1,
                },
            )
            assert r_inst.status_code == 201, r_inst.text
            inst = r_inst.json()
            assert inst["remaining_installments"] == 1

            # Check bootstrap wealth_overview, pacing, and smart_insights before paying
            boot_before = client.get("/v1/bootstrap", headers=HEADERS).json()
            unpaid_before = boot_before["wealth_overview"]["unpaid_bills_cycle"]
            assert unpaid_before >= 500_000
            free_before = boot_before["wealth_overview"]["free_liquid_balance"]
            safe_before = boot_before["summary"]["pacing"]["safe_daily_allowance"]
            insight_ids = [i["id"] for i in boot_before["smart_insights"]]
            assert "due-bills" in insight_ids

            # Pay the final installment -> must auto-complete and post expense tx
            r_pay_inst = client.post(f"/v1/recurring-bills/{inst['id']}/pay", headers=HEADERS, json={})
            assert r_pay_inst.status_code == 200, r_pay_inst.text
            pay_data = r_pay_inst.json()
            assert pay_data["completed"] is True
            assert pay_data["bill"]["active"] is False
            assert pay_data["bill"]["status"] == "completed"
            assert pay_data["bill"]["paid_installments"] == 2
            assert pay_data["transaction_id"]

            # Paying completed installment again fails cleanly with 422
            r_pay_again = client.post(f"/v1/recurring-bills/{inst['id']}/pay", headers=HEADERS, json={})
            assert r_pay_again.status_code == 422

            # After paying installment, free_liquid_balance stays invariant (liquid dropped 500k & unpaid dropped 500k)
            boot_after = client.get("/v1/bootstrap", headers=HEADERS).json()
            assert boot_after["wealth_overview"]["unpaid_bills_cycle"] == unpaid_before - 500_000
            assert boot_after["wealth_overview"]["free_liquid_balance"] == free_before
            # Paying an unbudgeted category (cat-shop) didn't shrink cat-bills budget_remaining, so safe_daily >= safe_before
            assert boot_after["summary"]["pacing"]["safe_daily_allowance"] >= safe_before

            # Skip the monthly WiFi bill -> advances next_due_date without posting a transaction
            r_skip = client.post(f"/v1/recurring-bills/{bill['id']}/skip", headers=HEADERS)
            assert r_skip.status_code == 200, r_skip.text
            skipped = r_skip.json()
            assert skipped["bill"]["next_due_date"] > due_soon.isoformat()

            # Deleting linked transaction & wallet/category FK safety
            r_del_tx = client.delete(f"/v1/transactions/{pay_data['transaction_id']}", headers=HEADERS)
            assert r_del_tx.status_code == 204
            r_del_bill = client.delete(f"/v1/recurring-bills/{bill['id']}", headers=HEADERS)
            assert r_del_bill.status_code == 204
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_scheduler_autopost_reminders_recap_and_telegram_callbacks(monkeypatch):
    engine = _setup_client(monkeypatch)
    monkeypatch.setenv("SAMSAKU_TELEGRAM_DAILY_RECAP", "1")
    monkeypatch.setenv("SAMSAKU_TELEGRAM_RECAP_HOUR", "21")
    try:
        with Session(engine) as db:
            # Auto-post bill due today
            db.add(
                RecurringBill(
                    id="bill-auto-001",
                    owner_id=OWNER,
                    name="Langganan Cloud",
                    amount=50_000,
                    frequency="monthly",
                    due_day=10,
                    next_due_date=date(2026, 5, 10),
                    account_id="acc-bca",
                    category_id="cat-bills",
                    kind="bill",
                    auto_post=True,
                    remind_days_before=1,
                    active=True,
                )
            )
            # Manual bill due in 2 days (within H-3 remind window)
            db.add(
                RecurringBill(
                    id="bill-manual-001",
                    owner_id=OWNER,
                    name="Listrik PLN",
                    amount=420_000,
                    frequency="monthly",
                    due_day=12,
                    next_due_date=date(2026, 5, 12),
                    account_id="acc-bca",
                    category_id="cat-bills",
                    kind="bill",
                    auto_post=False,
                    remind_days_before=3,
                    active=True,
                )
            )
            # Expired file job to verify cleanup
            db.add(
                FileJob(
                    id="job-expired-1",
                    owner_id=OWNER,
                    kind="receipt",
                    filename="old.jpg",
                    digest="a" * 64,
                    status="uploaded",
                    data=b"dummy-bytes",
                    expires_at=datetime(2020, 1, 1, tzinfo=JAKARTA),
                )
            )
            db.commit()

        sent_messages: list[tuple[str, str, list | None]] = []

        def fake_sender(chat_id, text, buttons):
            sent_messages.append((chat_id, text, buttons))

        # Run scheduler at 2026-05-10 21:05 WIB
        t1 = datetime(2026, 5, 10, 21, 5, tzinfo=JAKARTA)
        with Session(engine) as db:
            res1 = run_scheduled_cycle(db, OWNER, now_dt=t1, sender=fake_sender)
        assert res1["auto_posted"] == ["bill-auto-001"]
        assert res1["reminded"] == ["bill-manual-001"]
        assert res1["recap"]["sent"] is True
        assert res1["purged_jobs"] == 1

        # Verify reminder payload has 1-tap [✓ Tandai Lunas] & [Lewati] callback buttons
        reminder_msg = next(m for m in sent_messages if "Listrik PLN" in m[1] and m[2])
        cb_pay = reminder_msg[2][0][0]["callback_data"]
        cb_skip = reminder_msg[2][0][1]["callback_data"]
        assert cb_pay == "bpay|bill-manual-001|2026-05-12"
        assert cb_skip == "bskip|bill-manual-001|2026-05-12"

        # Running scheduler again 15 minutes later must be 100% idempotent (0 duplicates, 0 spam)
        sent_messages.clear()
        t2 = datetime(2026, 5, 10, 21, 20, tzinfo=JAKARTA)
        with Session(engine) as db:
            res2 = run_scheduled_cycle(db, OWNER, now_dt=t2, sender=fake_sender)
        assert res2["auto_posted"] == []
        assert res2["reminded"] == []
        assert res2["recap"]["sent"] is False
        assert res2["recap"]["reason"] == "already_sent"
        assert sent_messages == []

        # On Hari-H (2026-05-12), unpaid manual bill receives 1 final Hari-H reminder
        t_due = datetime(2026, 5, 12, 9, 0, tzinfo=JAKARTA)
        with Session(engine) as db:
            res3 = run_scheduled_cycle(db, OWNER, now_dt=t_due, sender=fake_sender)
        assert res3["reminded"] == ["bill-manual-001"]

        # Tap [✓ Tandai Lunas] via Telegram webhook callback
        cb_update = {
            "update_id": 9001,
            "callback_query": {
                "id": "cb-1",
                "from": {"id": 777001},
                "data": cb_pay,
                "message": {"message_id": 42, "chat": {"id": 777001, "type": "private"}},
            },
        }
        with Session(engine) as db:
            reply1 = handle_webhook_update(cb_update, db, secret_header="phase2-tg-secret")
        assert reply1["method"] == "editMessageText"
        assert "Tagihan lunas tercatat" in reply1["text"]
        assert "2026-06-12" in reply1["text"]

        # Tapping the same callback button a second time is cleanly idempotent (no duplicate tx)
        with Session(engine) as db:
            reply2 = handle_webhook_update(cb_update, db, secret_header="phase2-tg-secret")
            tx_count = len(db.scalars(select(Transaction).where(Transaction.owner_id == OWNER)).all())
        assert "sudah ditandai lunas" in reply2["text"]
        assert tx_count == 2  # 1 auto-post + 1 manual paid via Telegram
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_recurring_bills_query_budget_and_anti_n_plus_1(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        with Session(engine) as db:
            for i in range(15):
                db.add(
                    RecurringBill(
                        id=f"rb-{i}",
                        owner_id=OWNER,
                        name=f"Tagihan {i}",
                        amount=100_000 + i * 1_000,
                        frequency="monthly",
                        due_day=(i % 28) + 1,
                        next_due_date=date(2026, 6, (i % 28) + 1),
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
            r_list = client.get("/v1/recurring-bills", headers=HEADERS)
            assert r_list.status_code == 200
            assert len(r_list.json()) == 15
            assert q_count <= 6, f"Expected O(1) queries for /v1/recurring-bills, got {q_count}"

            q_count = 0
            r_boot = client.get("/v1/bootstrap", params={"month": "2026-06"}, headers=HEADERS)
            assert r_boot.status_code == 200
            assert len(r_boot.json()["recurring_bills"]) == 15
            # +2 constant queries since v3.5: budget_months overrides + month_plans expected income.
            assert q_count <= 18, f"Expected bounded queries for /v1/bootstrap with 15 bills, got {q_count}"
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_phase2_frontend_modularity():
    repo_root = Path(__file__).resolve().parents[2]
    checked = [
        repo_root / "web" / "features" / "budgets" / "BillsPanel.tsx",
        repo_root / "web" / "features" / "budgets" / "BillFormModal.tsx",
        repo_root / "web" / "features" / "budgets" / "BillPayModal.tsx",
        repo_root / "web" / "features" / "budgets" / "BudgetsView.tsx",
        repo_root / "web" / "features" / "dashboard" / "DashboardView.tsx",
    ]
    for path in checked:
        assert path.is_file(), f"Missing {path}"
        lines = len(path.read_text(encoding="utf-8").splitlines())
        assert lines < 400, f"{path.name} exceeded 400-line modularity limit ({lines} lines)"
