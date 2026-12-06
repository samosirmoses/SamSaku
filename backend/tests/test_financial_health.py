"""Financial-health analytics: income coverage, ratios, bills overview, goals, 30-day forecast and patterns."""
from datetime import date, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Budget, Category, Goal, RecurringBill
from app.schemas import TransactionIn
from app.services.health import build_financial_health
from app.services.health_patterns import TxRow, detect_subscriptions, lifestyle_creep
from app.services.transactions import post_transaction

OWNER = "00000000-0000-4000-8000-000000000001"
HEADERS = {"X-Dev-Token": "health-token"}
TODAY = date(2026, 6, 10)


def _seed(db: Session) -> None:
    db.add(Account(id="acc-bank", owner_id=OWNER, code="BANK", name="Bank", kind="bank",
                   opening_date=date(2025, 1, 1), opening_balance=5_000_000))
    db.add(Category(id="cat-food", owner_id=OWNER, code="MAKAN", name="Makan", kind="expense"))
    db.add(Category(id="cat-subs", owner_id=OWNER, code="LANGGAN", name="Langganan", kind="expense"))
    db.add(Category(id="cat-house", owner_id=OWNER, code="RUMAH", name="Rumah", kind="expense"))
    db.add(Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
    db.add(Budget(owner_id=OWNER, category_id="cat-food", amount=2_000_000))
    db.add(RecurringBill(owner_id=OWNER, name="KPR", amount=3_000_000, frequency="monthly", due_day=15,
                         next_due_date=date(2026, 6, 15), kind="installment", total_installments=12,
                         paid_installments=10, category_id="cat-house", account_id="acc-bank"))
    db.add(RecurringBill(owner_id=OWNER, name="Asuransi tahunan", amount=1_200_000, frequency="yearly",
                         due_day=1, next_due_date=date(2026, 9, 1), kind="bill"))
    db.add(Goal(owner_id=OWNER, name="Liburan", target=6_000_000, target_date=date(2026, 12, 31)))
    db.flush()
    month_start = date(2026, 1, 1)
    for i in range(6):
        m = date(month_start.year, month_start.month + i, 1)
        post_transaction(db, OWNER, TransactionIn(date=m.replace(day=1), kind="income", account_id="acc-bank",
                                                  amount=10_000_000, category_id="cat-inc", description="Gaji"))
        post_transaction(db, OWNER, TransactionIn(date=m.replace(day=3), kind="expense", account_id="acc-bank",
                                                  amount=186_000, category_id="cat-subs", description="Netflix 123"))
        for d in (2, 9, 16, 23):
            post_transaction(db, OWNER, TransactionIn(date=m.replace(day=d), kind="expense", account_id="acc-bank",
                                                      amount=400_000, category_id="cat-food", description="Makan"))
    post_transaction(db, OWNER, TransactionIn(date=date(2026, 6, 8), kind="expense", account_id="acc-bank",
                                              amount=2_500_000, category_id="cat-food", description="Pesta"))
    db.commit()


def _engine():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        _seed(db)
    return engine


def test_financial_health_core_numbers():
    engine = _engine()
    with Session(engine) as db:
        data = build_financial_health(db, OWNER, today_date=TODAY)

    cov = data["coverage"]
    assert cov["income_actual"] == 10_000_000
    assert cov["income_planned"] == 10_000_000
    assert cov["bills_installments"] == 3_000_000
    assert cov["bills_fixed"] == 100_000  # 1.200.000 / 12
    assert cov["budgets_flexible"] == 2_000_000
    assert cov["goals_monthly"] == 857_143  # planning.monthly_suggestion: 6.000.000 over 7 x 30 days
    assert cov["leftover"] == 10_000_000 - 5_957_143
    assert cov["status"] == "covered"

    ratios = {r["id"]: r for r in data["ratios"]}
    assert ratios["debt_ratio"]["value"] == 30 and ratios["debt_ratio"]["grade"] == "good"
    assert ratios["saving_rate"]["grade"] == "good"
    assert data["score"] is not None

    bills = data["bills"]
    assert bills["installment_outstanding"] == 6_000_000
    assert bills["installment_payoffs"][0]["payoff_date"] == "2026-07-15"
    assert any(o["name"] == "KPR" and o["date"] == "2026-06-15" for o in bills["upcoming_30d"])

    assert data["forecast"]["days"] == 30 and len(data["forecast"]["series"]) == 30
    assert data["forecast"]["payday_day"] == 1
    # payday on 2026-07-01 adds the average income inside the 30-day window
    assert any(p["income"] == 10_000_000 for p in data["forecast"]["series"])

    subs = data["patterns"]["subscriptions"]
    assert subs and subs[0]["amount"] == 186_000
    anomalies = data["patterns"]["anomalies"]
    assert anomalies and anomalies[0]["amount"] == 2_500_000
    assert data["goals"][0]["status"] == "on_track"
    assert any(i["id"] == "subscriptions" for i in data["insights"])


def test_lifestyle_creep_and_subscription_dedup_with_bills():
    cycles = [{"income": 10, "expense": 5}] * 3 + [{"income": 10, "expense": 7}] * 3
    creep = lifestyle_creep(cycles)
    assert creep["creeping"] and creep["expense_growth_percent"] == 40

    rows = [
        TxRow(id=f"t{i}", date=date(2026, 1 + i, 5), source="manual", label="Spotify", group_key="spotify",
              category_id=None, category_name="x", income=0, expense=55_000)
        for i in range(4)
    ]
    assert detect_subscriptions(rows, [])
    assert detect_subscriptions(rows, [{"name": "Spotify"}]) == []


def test_health_endpoint_bounded_queries(monkeypatch):
    engine = _engine()
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "health-token")

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    counter = {"n": 0}

    def count(*_args, **_kwargs):
        counter["n"] += 1

    event.listen(engine, "before_cursor_execute", count)
    try:
        with TestClient(app) as client:
            counter["n"] = 0
            res = client.get("/v1/analytics/health", headers=HEADERS)
            assert res.status_code == 200, res.text
            assert counter["n"] <= 16, f"Expected bounded queries, got {counter['n']}"
            body = res.json()
            assert {"coverage", "ratios", "bills", "goals", "forecast", "patterns", "insights"} <= body.keys()
    finally:
        event.remove(engine, "before_cursor_execute", count)
        app.dependency_overrides.clear()
