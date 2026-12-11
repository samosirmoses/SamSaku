"""Tahap 2 regression tests: shared compute_budget_overrun, GET /v1/budgets/{category_id}/history, and summary.previous daily/category maps."""
from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Budget, BudgetMonth, Category
from app.schemas import TransactionIn
from app.services.health_budgets import compute_budget_overrun
from app.services.summary import summary as build_summary
from app.services.transactions import post_transaction

OWNER = "00000000-0000-4000-8000-000000000002"
HEADERS = {"X-Dev-Token": "tahap2-token"}


def test_compute_budget_overrun_canonical_bounds():
    # Before cycle: days_elapsed=0 -> no division by zero, no overrun_date
    st, od, proj = compute_budget_overrun(
        amount=1_000_000,
        spent=0,
        bills_paid=0,
        bills_unpaid=300_000,
        ref_date=date(2026, 5, 20),
        cycle_start=date(2026, 6, 1),
        cycle_end=date(2026, 6, 30),
    )
    assert st == "ok" and od is None and proj == 300_000

    # Active cycle: day 10 of 30 (days_elapsed=10, days_after_today=20)
    # spent=600k, bills_paid=200k -> flexible=400k (40k/day * 20 = 800k) + unpaid=100k -> 1_500k
    st, od, proj = compute_budget_overrun(
        amount=1_000_000,
        spent=600_000,
        bills_paid=200_000,
        bills_unpaid=100_000,
        ref_date=date(2026, 6, 10),
        cycle_start=date(2026, 6, 1),
        cycle_end=date(2026, 6, 30),
    )
    assert st == "will_overrun"
    assert od == "2026-06-17"  # remaining 400k - 100k unpaid = 300k; 300k*10//400k = 7 days -> June 17
    assert proj == 1_500_000

    # After cycle: no overrun_date, projected == spent
    st, od, proj = compute_budget_overrun(
        amount=1_000_000,
        spent=900_000,
        bills_paid=0,
        bills_unpaid=200_000,
        ref_date=date(2026, 7, 5),
        cycle_start=date(2026, 6, 1),
        cycle_end=date(2026, 6, 30),
    )
    assert st == "ok" and od is None and proj == 900_000


def test_budget_history_and_summary_previous_extras(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "tahap2-token")

    with Session(engine) as db:
        db.add(
            Account(
                id="acc-1",
                owner_id=OWNER,
                code="BCA",
                name="myBCA",
                kind="bank",
                opening_date=date(2026, 1, 1),
                opening_balance=10_000_000,
            )
        )
        cat_coffee = Category(id="cat-coffee", owner_id=OWNER, code="KOPI", name="Kopi", kind="expense", parent_id="cat-food")
        db.add(Category(id="cat-food", owner_id=OWNER, code="FOOD", name="Makan", kind="expense"))
        db.add(cat_coffee)
        db.add(Category(id="cat-gaji", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.add(Budget(id="b-food", owner_id=OWNER, category_id="cat-food", amount=1_000_000))
        # Override Feb 2026 ceiling to 600_000 so 700_000 counts as over
        db.add(BudgetMonth(owner_id=OWNER, category_id="cat-food", cycle_start=date(2026, 2, 1), amount=600_000))
        db.commit()

        # Jan, Feb, Mar 2026 expenses (including archived child cat-coffee) + Mar income
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 1, 5), kind="expense", account_id="acc-1", category_id="cat-food", amount=1_200_000, description="Makan Jan"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 2, 10), kind="expense", account_id="acc-1", category_id="cat-coffee", amount=700_000, description="Kopi Feb"))
        cat_coffee.archived = True
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 3, 1), kind="expense", account_id="acc-1", category_id="cat-food", amount=200_000, description="Makan Mar Tgl 1"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 3, 2), kind="expense", account_id="acc-1", category_id="cat-food", amount=300_000, description="Makan Mar Tgl 2"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 3, 1), kind="income", account_id="acc-1", category_id="cat-gaji", amount=8_000_000, description="Gaji Mar"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 4, 1), kind="expense", account_id="acc-1", category_id="cat-food", amount=400_000, description="Makan Apr Tgl 1"))
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    try:
        with TestClient(app) as client:
            # 1. GET /v1/budgets/{category_id}/history includes archived child & BudgetMonth override
            r_hist = client.get("/v1/budgets/cat-food/history", params={"start": "2026-04-01", "cycles": 3}, headers=HEADERS)
            assert r_hist.status_code == 200, r_hist.text
            hist = r_hist.json()
            assert hist["cycles"] == 3
            assert hist["budgeted_cycles"] == 3
            assert hist["over_count"] == 2  # Jan (1.2M > 1M) & Feb (700k > 600k override)
            assert hist["avg_spent"] == 800_000
            assert [i["month"] for i in hist["items"]] == ["2026-01", "2026-02", "2026-03"]
            assert [i["end"] for i in hist["items"]] == ["2026-01-31", "2026-02-28", "2026-03-31"]
            assert [i["spent"] for i in hist["items"]] == [1_200_000, 700_000, 500_000]

            # 2. Bootstrap / summary previous carries daily_expense, by_category_id, income_by_category_id
            boot = client.get("/v1/bootstrap", params={"month": "2026-04"}, headers=HEADERS).json()
            prev = boot["summary"]["previous"]
            assert len(prev["daily_expense"]) == 31  # March has 31 days
            assert prev["daily_expense"][0] == 200_000  # March 1
            assert prev["daily_expense"][1] == 300_000  # March 2
            assert prev["by_category_id"]["cat-food"] == 500_000
            assert prev["income_by_category_id"]["cat-gaji"] == 8_000_000
            assert "income_same_period" in prev and "expense_same_period" in prev and "by_category_id_same_period" in prev
            # Budget carries new overrun fields
            b = boot["budgets"][0]
            assert "overrun_date" in b and "overrun_state" in b and "flexible_projected" in b
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_summary_previous_same_period_shorter_prev_and_non_active():
    """KP-1 & KP-5: same-period previous comparison clamps to shorter Feb and equals full outside active cycle."""
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)

    with Session(engine) as db:
        db.add(
            Account(
                id="acc-1",
                owner_id=OWNER,
                code="BCA",
                name="myBCA",
                kind="bank",
                opening_date=date(2026, 1, 1),
                opening_balance=10_000_000,
            )
        )
        db.add(Category(id="cat-food", owner_id=OWNER, code="FOOD", name="Makan", kind="expense"))
        db.add(Category(id="cat-coffee", owner_id=OWNER, code="KOPI", name="Kopi", kind="expense", parent_id="cat-food"))
        db.add(Category(id="cat-gaji", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.commit()

        # Feb 2026 (28 days): day 1, day 10, day 20, day 28
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 2, 1), kind="income", account_id="acc-1", category_id="cat-gaji", amount=8_000_000, description="Gaji Feb"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 2, 1), kind="expense", account_id="acc-1", category_id="cat-food", amount=200_000, description="Makan Feb 1"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 2, 10), kind="expense", account_id="acc-1", category_id="cat-coffee", amount=300_000, description="Kopi Feb 10"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 2, 20), kind="income", account_id="acc-1", category_id="cat-gaji", amount=1_000_000, description="Bonus Feb 20"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 2, 20), kind="expense", account_id="acc-1", category_id="cat-food", amount=500_000, description="Makan Feb 20"))
        post_transaction(db, OWNER, TransactionIn(date=date(2026, 2, 28), kind="expense", account_id="acc-1", category_id="cat-food", amount=150_000, description="Makan Feb 28"))
        db.commit()

        # 1. Active cycle Mar 2026 on day N=10 -> compares Feb 1..10
        res_day10 = build_summary(db, OWNER, date(2026, 3, 1), date(2026, 3, 31), balance_as_of=date(2026, 3, 10))
        prev10 = res_day10["previous"]
        assert prev10["income"] == 9_000_000
        assert prev10["expense"] == 1_150_000
        assert prev10["by_category_id"] == {"cat-food": 850_000, "cat-coffee": 300_000}
        assert prev10["income_same_period"] == 8_000_000
        assert prev10["expense_same_period"] == 500_000
        assert prev10["by_category_id_same_period"] == {"cat-food": 200_000, "cat-coffee": 300_000}

        # 2. Active cycle Mar 2026 on day N=30 (> 28 days of Feb) -> clamped to full Feb (1..28)
        res_day30 = build_summary(db, OWNER, date(2026, 3, 1), date(2026, 3, 31), balance_as_of=date(2026, 3, 30))
        prev30 = res_day30["previous"]
        assert prev30["income_same_period"] == 9_000_000
        assert prev30["expense_same_period"] == 1_150_000
        assert prev30["by_category_id_same_period"] == {"cat-food": 850_000, "cat-coffee": 300_000}

        # 3. Past (non-active) cycle Mar 2026 viewed in Apr 2026 -> same_period equals full Feb totals
        res_past = build_summary(db, OWNER, date(2026, 3, 1), date(2026, 3, 31), balance_as_of=date(2026, 4, 15))
        prev_past = res_past["previous"]
        assert prev_past["income_same_period"] == prev_past["income"] == 9_000_000
        assert prev_past["expense_same_period"] == prev_past["expense"] == 1_150_000
        assert prev_past["by_category_id_same_period"] == prev_past["by_category_id"]

    engine.dispose()
