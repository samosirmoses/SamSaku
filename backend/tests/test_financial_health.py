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
from app.services.health import build_financial_health, build_health_insights
from app.services.health_patterns import TxRow, cash_forecast, detect_subscriptions, lifestyle_creep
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


def test_phase_b_budgets_groups_needs_wants_and_expected_income():
    from app.models import MonthPlan

    engine = _engine()
    with Session(engine) as db:
        db.get(Category, "cat-house").nature = "need"
        db.get(Category, "cat-food").nature = "want"
        db.add(Category(id="cat-power", owner_id=OWNER, code="LISTRIK", name="Listrik", kind="expense",
                        parent_id="cat-house"))
        db.add(Budget(owner_id=OWNER, category_id="cat-subs", amount=150_000))
        db.add(MonthPlan(owner_id=OWNER, cycle_start=date(2026, 6, 1), expected_income=12_000_000))
        db.flush()
        for m in (3, 4, 5, 6):
            post_transaction(db, OWNER, TransactionIn(date=date(2026, m, 5), kind="expense", account_id="acc-bank",
                                                      amount=500_000, category_id="cat-power", description="PLN"))
        db.commit()
        data = build_financial_health(db, OWNER, today_date=TODAY)

    cov = data["coverage"]
    assert cov["income_basis"] == "expected" and cov["income_planned"] == 12_000_000
    assert cov["income_expected_source"] == "month"
    assert cov["budgets_flexible"] == 2_150_000

    watch = {b["category_id"]: b for b in data["budgets"]}
    assert watch["cat-food"]["state"] == "over"  # 800.000 + 2.500.000 > 2.000.000
    subs = watch["cat-subs"]
    assert subs["state"] == "over" and subs["history_over_count"] == 3 and subs["history_cycles"] == 3

    groups = {g["category_id"]: g for g in data["category_groups"]}
    house = groups["cat-house"]
    assert house["spent"] == 500_000 and house["avg_spent"] == 500_000
    assert house["children"][0]["name"] == "Listrik"
    assert "cat-power" not in groups  # children roll up into their root

    split = {r["nature"]: r for r in data["needs_wants"]["rows"]}
    assert data["needs_wants"]["classified"]
    assert split["need"]["monthly_average"] == 500_000  # Listrik inherits "need" from Rumah
    assert split["want"]["monthly_average"] == 1_600_000
    assert data["needs_wants"]["unclassified_monthly_average"] == 186_000
    ids = {i["id"] for i in data["insights"]}
    assert {"budget-over", "budget-repeat-over"} <= ids


def test_budget_watch_predicts_overrun_date():
    from app.services.health_budgets import budget_watch

    budgets = [{"category_id": "c1", "category_name": "Makan di luar", "amount": 1_000_000, "spent": 600_000,
                "percent": 60, "status": "warning", "template_amount": 1_000_000}]
    out = budget_watch(budgets=budgets, history_spend=[], history_amounts=[], children_map={},
                       today=date(2026, 6, 10), cycle_start=date(2026, 6, 1), cycle_end=date(2026, 6, 30))
    # 600.000 in 10 days = 60.000/day; 400.000 left lasts 6 more days -> 16 Jun
    assert out[0]["state"] == "will_overrun" and out[0]["overrun_date"] == "2026-06-16"


def test_budget_watch_keeps_bills_out_of_daily_pace():
    from app.services.health_budgets import budget_watch

    # Rp1.000.000 budget: Rp600.000 rent paid on day 1, Rp50.000 groceries since; Rp200.000 internet still due.
    budgets = [{"category_id": "home", "category_name": "Rumah", "amount": 1_000_000, "spent": 650_000,
                "percent": 65, "status": "warning", "template_amount": 1_000_000}]
    out = budget_watch(budgets=budgets, history_spend=[], history_amounts=[], children_map={"home": ["net"]},
                       today=date(2026, 6, 10), cycle_start=date(2026, 6, 1), cycle_end=date(2026, 6, 30),
                       bills_by_cat={"home": (600_000, 0), "net": (0, 200_000)})
    # flexible pace 5.000/day; (350.000 - 200.000) lasts 30 more days -> stays within the cycle
    assert out[0]["state"] == "ok"


def test_tahap4_health_breakdown_small_leaks_and_tx_detail(monkeypatch):
    engine = _engine()
    with Session(engine) as db:
        tx = post_transaction(
            db, OWNER,
            TransactionIn(
                date=date(2026, 6, 4), kind="expense", account_id="acc-bank",
                amount=35_000, category_id="cat-food", description="Kopi Kenangan",
            ),
        )
        tx_id = tx.id
        db.commit()
        data = build_financial_health(db, OWNER, today_date=TODAY)

    ratios = {r["id"]: r for r in data["ratios"]}
    assert ratios["emergency_fund"]["breakdown"]["numerator_scope"] == "balance"
    assert ratios["emergency_fund"]["breakdown"]["denominator_scope"] == "activity"
    assert ratios["saving_rate"]["breakdown"]["numerator_scope"] == "activity"
    assert ratios["debt_ratio"]["breakdown"]["numerator_scope"] == "activity"
    assert ratios["fixed_cost_ratio"]["breakdown"]["numerator_scope"] == "activity"

    leaks = data["patterns"]["small_leaks"]
    assert leaks["count"] >= 1 and leaks["window_start"] and leaks["window_end"] and leaks["cycles"] == 4
    assert any(m["name"] == "Kopi Kenangan" for m in leaks["top_merchants"])
    assert any(c["category_name"] == "Makan" for c in leaks["top_categories"])
    assert any(it["transaction_id"] == tx_id for it in leaks["recent_items"])

    subs_insight = next(i for i in data["insights"] if i["id"] == "subscriptions")
    assert subs_insight.get("action_page") == "bills" and subs_insight.get("action_label")

    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "health-token")

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    try:
        with TestClient(app) as client:
            r_ok = client.get(f"/v1/transactions/{tx_id}", headers=HEADERS)
            assert r_ok.status_code == 200 and r_ok.json()["id"] == tx_id
            r_404 = client.get("/v1/transactions/non-existent-id", headers=HEADERS)
            assert r_404.status_code == 404
    finally:
        app.dependency_overrides.clear()


def _empty_engine():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add(Account(id="acc-bank", owner_id=OWNER, code="BANK", name="Bank", kind="bank",
                       opening_date=date(2025, 1, 1), opening_balance=10_000_000))
        db.add(Category(id="cat-food", owner_id=OWNER, code="MAKAN", name="Makan", kind="expense"))
        db.add(Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.commit()
    return engine


def test_health_score_requires_at_least_two_known_ratios():
    # 0 known ratios -> score is None
    engine0 = _empty_engine()
    with Session(engine0) as db:
        data0 = build_financial_health(db, OWNER, today_date=TODAY)
    known0 = [r for r in data0["ratios"] if r["grade"] != "unknown"]
    assert len(known0) == 0
    assert data0["score"] is None

    # 1 known ratio (only emergency_fund from past expense, no income anywhere) -> score is None
    engine1 = _empty_engine()
    with Session(engine1) as db:
        post_transaction(db, OWNER, TransactionIn(
            date=date(2026, 5, 10), kind="expense", account_id="acc-bank",
            amount=1_000_000, category_id="cat-food", description="Belanja",
        ))
        db.commit()
        data1 = build_financial_health(db, OWNER, today_date=TODAY)
    known1 = [r for r in data1["ratios"] if r["grade"] != "unknown"]
    assert len(known1) == 1
    assert known1[0]["id"] == "emergency_fund"
    assert data1["score"] is None

    # 2 known ratios (debt_ratio + fixed_cost_ratio from current cycle income) -> score is computed
    engine2 = _empty_engine()
    with Session(engine2) as db:
        post_transaction(db, OWNER, TransactionIn(
            date=date(2026, 6, 1), kind="income", account_id="acc-bank",
            amount=8_000_000, category_id="cat-inc", description="Gaji",
        ))
        db.commit()
        data2 = build_financial_health(db, OWNER, today_date=TODAY)
    known2 = [r for r in data2["ratios"] if r["grade"] != "unknown"]
    assert len(known2) == 2
    assert {r["id"] for r in known2} == {"debt_ratio", "fixed_cost_ratio"}
    assert data2["score"] == 100


def test_paid_off_installment_excluded_from_bills_overview_and_ratios():
    engine = _engine()
    with Session(engine) as db:
        # Active installment that is already paid off (remaining_installments == 0)
        db.add(RecurringBill(
            owner_id=OWNER, name="Cicilan HP Lunas", amount=1_500_000, frequency="monthly",
            due_day=20, next_due_date=date(2026, 6, 20), kind="installment",
            total_installments=6, paid_installments=6, active=True,
            category_id="cat-house", account_id="acc-bank",
        ))
        db.commit()
        data = build_financial_health(db, OWNER, today_date=TODAY)

    assert data["bills"]["monthly_installments"] == 3_000_000
    assert data["bills"]["monthly_total"] == 3_100_000
    assert data["coverage"]["bills_installments"] == 3_000_000
    ratios = {r["id"]: r for r in data["ratios"]}
    assert ratios["debt_ratio"]["value"] == 30
    assert ratios["fixed_cost_ratio"]["value"] == 31


def test_goal_status_uses_total_monthly_suggestion_across_unfinished_goals():
    # Setup: avg_income = 10_000_000, avg_expense = 7_000_000 -> avg_net = 3_000_000
    engine = _empty_engine()
    with Session(engine) as db:
        for m in (3, 4, 5):
            post_transaction(db, OWNER, TransactionIn(
                date=date(2026, m, 1), kind="income", account_id="acc-bank",
                amount=10_000_000, category_id="cat-inc", description="Gaji",
            ))
            post_transaction(db, OWNER, TransactionIn(
                date=date(2026, m, 10), kind="expense", account_id="acc-bank",
                amount=7_000_000, category_id="cat-food", description="Biaya bulanan",
            ))
        # 2 unfinished goals: each needs ~2_000_000/mo (10M / 5 months), total ~4_000_000 > avg_net 3_000_000
        db.add(Goal(id="g-a", owner_id=OWNER, name="Dana A", target=10_000_000, target_date=date(2026, 11, 5)))
        db.add(Goal(id="g-b", owner_id=OWNER, name="Dana B", target=10_000_000, target_date=date(2026, 11, 5)))
        db.commit()
        behind_data = build_financial_health(db, OWNER, today_date=TODAY)

    by_id = {g["id"]: g for g in behind_data["goals"]}
    assert by_id["g-a"]["monthly_suggestion"] == 2_000_000
    assert by_id["g-b"]["monthly_suggestion"] == 2_000_000
    assert by_id["g-a"]["status"] == "behind"
    assert by_id["g-b"]["status"] == "behind"

    # Lower both targets so combined monthly_suggestion (2_000_000) <= avg_net (3_000_000) -> both on_track
    with Session(engine) as db:
        db.get(Goal, "g-a").target = 5_000_000
        db.get(Goal, "g-b").target = 5_000_000
        db.commit()
        ok_data = build_financial_health(db, OWNER, today_date=TODAY)

    by_id_ok = {g["id"]: g for g in ok_data["goals"]}
    assert by_id_ok["g-a"]["status"] == "on_track"
    assert by_id_ok["g-b"]["status"] == "on_track"


def test_forecast_avg_daily_spend_uses_active_days_with_floor_14():
    # User with only 20 days of history in the 3-cycle window (2026-03-01..2026-05-31): first tx on 2026-05-12
    engine20 = _empty_engine()
    with Session(engine20) as db:
        post_transaction(db, OWNER, TransactionIn(
            date=date(2026, 5, 12), kind="expense", account_id="acc-bank",
            amount=1_200_000, category_id="cat-food", description="Belanja awal",
        ))
        post_transaction(db, OWNER, TransactionIn(
            date=date(2026, 5, 15), kind="expense", account_id="acc-bank",
            amount=500_000, category_id="cat-food", description="Tagihan rutin",
        ), source="recurring")
        post_transaction(db, OWNER, TransactionIn(
            date=date(2026, 5, 25), kind="expense", account_id="acc-bank",
            amount=800_000, category_id="cat-food", description="Belanja akhir",
        ))
        db.commit()
        data20 = build_financial_health(db, OWNER, today_date=TODAY)
    # 2026-05-12..2026-05-31 inclusive = 20 days; non-recurring expense = 2_000_000 -> 100_000/day
    assert data20["forecast"]["avg_daily_spend"] == 100_000

    # User with only 5 days of history (2026-05-27..2026-05-31): denominator floored at 14 days
    engine5 = _empty_engine()
    with Session(engine5) as db:
        post_transaction(db, OWNER, TransactionIn(
            date=date(2026, 5, 27), kind="expense", account_id="acc-bank",
            amount=1_400_000, category_id="cat-food", description="Belanja baru",
        ))
        db.commit()
        data5 = build_financial_health(db, OWNER, today_date=TODAY)
    assert data5["forecast"]["avg_daily_spend"] == 100_000


def test_cash_forecast_clamps_payday_to_last_day_of_short_months():
    # Payday 31 in a 30-day month (April 2026) -> triggers on April 30
    apr = cash_forecast(
        today=date(2026, 4, 15),
        liquid_balance=1_000_000,
        avg_daily_spend=0,
        bills_ahead=[],
        payday_day=31,
        expected_income=5_000_000,
        income_pending_this_cycle=True,
        cycle_end=date(2026, 4, 30),
    )
    apr_by_date = {p["date"]: p["income"] for p in apr["series"]}
    assert apr_by_date["2026-04-30"] == 5_000_000
    assert sum(apr_by_date.values()) == 5_000_000

    # Payday 31 in non-leap February 2026 -> triggers on Feb 28
    feb = cash_forecast(
        today=date(2026, 2, 10),
        liquid_balance=1_000_000,
        avg_daily_spend=0,
        bills_ahead=[],
        payday_day=31,
        expected_income=5_000_000,
        income_pending_this_cycle=True,
        cycle_end=date(2026, 2, 28),
    )
    feb_by_date = {p["date"]: p["income"] for p in feb["series"]}
    assert feb_by_date["2026-02-28"] == 5_000_000
    assert sum(feb_by_date.values()) == 5_000_000

    # Payday 31 in leap February 2028 -> triggers on Feb 29
    feb_leap = cash_forecast(
        today=date(2028, 2, 10),
        liquid_balance=1_000_000,
        avg_daily_spend=0,
        bills_ahead=[],
        payday_day=31,
        expected_income=5_000_000,
        income_pending_this_cycle=True,
        cycle_end=date(2028, 2, 29),
    )
    leap_by_date = {p["date"]: p["income"] for p in feb_leap["series"]}
    assert leap_by_date["2028-02-29"] == 5_000_000
    assert sum(leap_by_date.values()) == 5_000_000


def test_health_insights_format_dates_in_indonesian_including_cross_year():
    base_ratios = [
        {"id": "saving_rate", "grade": "unknown", "value": None},
        {"id": "debt_ratio", "grade": "unknown", "value": None},
        {"id": "fixed_cost_ratio", "grade": "unknown", "value": None},
        {"id": "emergency_fund", "grade": "unknown", "value": None},
    ]
    base_patterns = {
        "lifestyle_creep": {"available": False},
        "small_leaks": {"share_percent": 0, "count": 0, "threshold": 50_000, "monthly_average": 0},
        "subscriptions": [],
        "payday": {"spike_ratio": None},
    }
    base_split = {"classified": False, "rows": [{}, {"status": "ok", "percent": 0}, {}]}

    # Same year: 15 Des & 22 Des (no year suffix)
    same_year = build_health_insights(
        coverage={"status": "no_income", "leftover": 0},
        ratios=base_ratios,
        bills_info={"overdue_total": 0},
        forecast={"first_negative_date": "2026-12-15"},
        patterns=base_patterns,
        goals=[],
        budgets=[{
            "category_name": "Makan", "state": "will_overrun", "covered_by_parent": False,
            "overrun_date": "2026-12-22", "remaining": 200_000, "daily_allowance": 15_000,
            "history_cycles": 0, "history_over_count": 0,
        }],
        split=base_split,
        today=date(2026, 12, 10),
    )
    by_id_same = {i["id"]: i for i in same_year}
    assert "15 Des" in by_id_same["forecast-negative"]["title"]
    assert "2026" not in by_id_same["forecast-negative"]["title"]
    assert "22 Des" in by_id_same["budget-overrun-soon"]["title"]
    assert "2026" not in by_id_same["budget-overrun-soon"]["title"]

    # Cross-year Des -> Jan: includes year 2027
    cross_year = build_health_insights(
        coverage={"status": "no_income", "leftover": 0},
        ratios=base_ratios,
        bills_info={"overdue_total": 0},
        forecast={"first_negative_date": "2027-01-05"},
        patterns=base_patterns,
        goals=[],
        budgets=[{
            "category_name": "Makan", "state": "will_overrun", "covered_by_parent": False,
            "overrun_date": "2027-01-12", "remaining": 200_000, "daily_allowance": 15_000,
            "history_cycles": 0, "history_over_count": 0,
        }],
        split=base_split,
        today=date(2026, 12, 20),
    )
    by_id_cross = {i["id"]: i for i in cross_year}
    assert "5 Jan 2027" in by_id_cross["forecast-negative"]["title"]
    assert "2027-01-05" not in by_id_cross["forecast-negative"]["title"]
    assert "12 Jan 2027" in by_id_cross["budget-overrun-soon"]["title"]
    assert "2027-01-12" not in by_id_cross["budget-overrun-soon"]["title"]

    # End-to-end across Des -> Jan via build_financial_health
    engine = _empty_engine()
    with Session(engine) as db:
        db.add(RecurringBill(
            owner_id=OWNER, name="Sewa Tahunan", amount=15_000_000, frequency="yearly",
            due_day=5, next_due_date=date(2027, 1, 5), kind="bill", account_id="acc-bank",
        ))
        db.commit()
        data = build_financial_health(db, OWNER, today_date=date(2026, 12, 20))
    neg = next(i for i in data["insights"] if i["id"] == "forecast-negative")
    assert data["forecast"]["first_negative_date"] == "2027-01-05"
    assert "5 Jan 2027" in neg["title"]
    assert "2027-01-05" not in neg["title"]


def _insight_fixtures():
    ratios = [
        {"id": "saving_rate", "grade": "unknown", "value": None},
        {"id": "debt_ratio", "grade": "unknown", "value": None},
        {"id": "fixed_cost_ratio", "grade": "unknown", "value": None},
        {"id": "emergency_fund", "grade": "unknown", "value": None},
    ]
    patterns = {
        "lifestyle_creep": {"available": False},
        "small_leaks": {"share_percent": 0, "count": 0, "threshold": 50_000, "monthly_average": 0},
        "subscriptions": [],
        "payday": {"spike_ratio": None},
    }
    split = {"classified": False, "rows": [{}, {"status": "ok", "percent": 0}, {}]}
    return ratios, patterns, split


def test_new_health_insights_positive_and_negative():
    # 1. projected-over-income (warning)
    ratios, patterns, split = _insight_fixtures()
    pos_proj = build_health_insights(
        coverage={"status": "covered", "leftover": 1_000_000, "income_planned": 10_000_000,
                  "income_actual": 10_000_000, "spent_so_far": 4_500_000},
        ratios=ratios, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10), cycle_start=date(2026, 6, 1), cycle_end=date(2026, 6, 30),
        projected_expense=13_500_000,
    )
    proj_item = next((i for i in pos_proj if i["id"] == "projected-over-income"), None)
    assert proj_item is not None and proj_item["severity"] == "warning"

    neg_proj = build_health_insights(
        coverage={"status": "covered", "leftover": 1_000_000, "income_planned": 10_000_000,
                  "income_actual": 10_000_000, "spent_so_far": 2_000_000},
        ratios=ratios, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10), cycle_start=date(2026, 6, 1), cycle_end=date(2026, 6, 30),
        projected_expense=6_000_000,
    )
    assert all(i["id"] != "projected-over-income" for i in neg_proj)

    # 2. no-income-yet (info: income_actual == 0 after day 10 of cycle)
    pos_no_inc = build_health_insights(
        coverage={"status": "no_income", "leftover": 0, "income_planned": 0, "income_actual": 0},
        ratios=ratios, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 11), cycle_start=date(2026, 6, 1), cycle_end=date(2026, 6, 30),
    )
    no_inc_item = next((i for i in pos_no_inc if i["id"] == "no-income-yet"), None)
    assert no_inc_item is not None and no_inc_item["severity"] == "info"

    neg_no_inc_day10 = build_health_insights(
        coverage={"status": "no_income", "leftover": 0, "income_planned": 0, "income_actual": 0},
        ratios=ratios, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10), cycle_start=date(2026, 6, 1), cycle_end=date(2026, 6, 30),
    )
    assert all(i["id"] != "no-income-yet" for i in neg_no_inc_day10)

    neg_has_inc = build_health_insights(
        coverage={"status": "covered", "leftover": 5_000_000, "income_planned": 10_000_000, "income_actual": 10_000_000},
        ratios=ratios, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 15), cycle_start=date(2026, 6, 1), cycle_end=date(2026, 6, 30),
    )
    assert all(i["id"] != "no-income-yet" for i in neg_has_inc)

    # 3. emergency-no-goal (info: emergency_fund poor/fair and no active goal with 'darurat')
    ratios_fair, _, _ = _insight_fixtures()
    ratios_fair[3]["grade"] = "fair"
    ratios_fair[3]["value"] = 4.0
    pos_em = build_health_insights(
        coverage={"status": "covered", "leftover": 1_000_000, "income_planned": 10_000_000, "income_actual": 10_000_000},
        ratios=ratios_fair, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[{"name": "Liburan", "status": "on_track"}], budgets=[], split=split,
        today=date(2026, 6, 10),
    )
    em_item = next((i for i in pos_em if i["id"] == "emergency-no-goal"), None)
    assert em_item is not None and em_item["severity"] == "info"

    neg_em_has_goal = build_health_insights(
        coverage={"status": "covered", "leftover": 1_000_000, "income_planned": 10_000_000, "income_actual": 10_000_000},
        ratios=ratios_fair, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[{"name": "Dana Darurat Keluarga", "status": "on_track"}], budgets=[], split=split,
        today=date(2026, 6, 10),
    )
    assert all(i["id"] != "emergency-no-goal" for i in neg_em_has_goal)

    ratios_good_em, _, _ = _insight_fixtures()
    ratios_good_em[3]["grade"] = "good"
    ratios_good_em[3]["value"] = 6.5
    neg_em_good = build_health_insights(
        coverage={"status": "covered", "leftover": 1_000_000, "income_planned": 10_000_000, "income_actual": 10_000_000},
        ratios=ratios_good_em, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10),
    )
    assert all(i["id"] != "emergency-no-goal" for i in neg_em_good)

    # 4. saving-rate-good (positive: saving_rate grade good)
    ratios_sav, _, _ = _insight_fixtures()
    ratios_sav[0]["grade"] = "good"
    ratios_sav[0]["value"] = 28
    pos_sav = build_health_insights(
        coverage={"status": "no_income", "leftover": 0, "income_planned": 0, "income_actual": 10_000_000},
        ratios=ratios_sav, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10),
    )
    sav_item = next((i for i in pos_sav if i["id"] == "saving-rate-good"), None)
    assert sav_item is not None and sav_item["severity"] == "positive"

    ratios_sav_fair, _, _ = _insight_fixtures()
    ratios_sav_fair[0]["grade"] = "fair"
    ratios_sav_fair[0]["value"] = 15
    neg_sav = build_health_insights(
        coverage={"status": "no_income", "leftover": 0, "income_planned": 0, "income_actual": 10_000_000},
        ratios=ratios_sav_fair, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10),
    )
    assert all(i["id"] != "saving-rate-good" for i in neg_sav)

    # 5. category-rising (info: root category >= 130% avg AND diff >= Rp100.000)
    pos_cat = build_health_insights(
        coverage={"status": "no_income", "leftover": 0, "income_planned": 0, "income_actual": 10_000_000},
        ratios=ratios, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10),
        category_groups=[{"name": "Makan", "spent": 1_300_000, "avg_spent": 1_000_000}],
    )
    cat_item = next((i for i in pos_cat if i["id"] == "category-rising"), None)
    assert cat_item is not None and cat_item["severity"] == "info" and "Makan" in cat_item["title"]

    # Negative: >= 130% but diff < 100.000, and diff >= 100.000 but < 130%
    neg_cat = build_health_insights(
        coverage={"status": "no_income", "leftover": 0, "income_planned": 0, "income_actual": 10_000_000},
        ratios=ratios, bills_info={"overdue_total": 0}, forecast={"first_negative_date": None},
        patterns=patterns, goals=[], budgets=[], split=split,
        today=date(2026, 6, 10),
        category_groups=[
            {"name": "Kopi", "spent": 150_000, "avg_spent": 100_000},
            {"name": "Belanja", "spent": 1_200_000, "avg_spent": 1_000_000},
            {"name": "Baru", "spent": 500_000, "avg_spent": 0},
        ],
    )
    assert all(i["id"] != "category-rising" for i in neg_cat)


def test_health_insights_cap_and_severity_order():
    # Trigger > 10 insights across all severities: must cap at 8 in strict action > warning > info > positive order
    ratios = [
        {"id": "saving_rate", "grade": "good", "value": 30},
        {"id": "debt_ratio", "grade": "poor", "value": 45},
        {"id": "fixed_cost_ratio", "grade": "poor", "value": 75},
        {"id": "emergency_fund", "grade": "poor", "value": 1.0},
    ]
    patterns = {
        "lifestyle_creep": {"creeping": True, "expense_growth_percent": 35},
        "small_leaks": {"share_percent": 20, "count": 15, "threshold": 50_000, "monthly_average": 500_000},
        "subscriptions": [{"name": "Streaming"}],
        "payday": {"spike_ratio": 2.0},
    }
    split = {"classified": True, "rows": [{}, {"status": "poor", "percent": 45}, {}]}
    items = build_health_insights(
        coverage={"status": "deficit", "leftover": -500_000, "income_planned": 8_000_000,
                  "income_actual": 0, "spent_so_far": 5_000_000},
        ratios=ratios,
        bills_info={"overdue_total": 300_000},
        forecast={"first_negative_date": "2026-06-25"},
        patterns=patterns,
        goals=[{"name": "Liburan", "status": "behind"}],
        budgets=[
            {"category_name": "Makan", "state": "over", "covered_by_parent": False, "remaining": -200_000,
             "daily_allowance": 0, "history_cycles": 3, "history_over_count": 2, "history_avg_spent": 2_200_000,
             "amount": 2_000_000},
            {"category_name": "Transport", "state": "will_overrun", "covered_by_parent": False,
             "overrun_date": "2026-06-22", "remaining": 100_000, "daily_allowance": 10_000,
             "history_cycles": 0, "history_over_count": 0},
        ],
        split=split,
        today=date(2026, 6, 15),
        cycle_start=date(2026, 6, 1),
        cycle_end=date(2026, 6, 30),
        projected_expense=10_000_000,
        category_groups=[{"name": "Makan", "spent": 2_500_000, "avg_spent": 1_500_000}],
    )
    assert len(items) == 8
    rank = {"action": 0, "warning": 1, "info": 2, "positive": 3}
    severities = [rank[i["severity"]] for i in items]
    assert severities == sorted(severities)
    assert sum(1 for i in items if i["severity"] == "positive") <= 2
    assert [i["severity"] for i in items[:3]] == ["action", "action", "action"]
