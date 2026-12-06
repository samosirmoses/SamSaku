"""v3.6 regression tests: 3-level category tree, monthly budget overrides + rollover + per-category pacing,
month plan (expected income vs bills/savings/budgets) and bills overview totals."""
from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Category, UserSettings
from app.services.bills import bills_overview, monthly_equivalent
from app.services.budgets import compute_month_plan

OWNER = "00000000-0000-4000-8000-000000000036"
HEADERS = {"X-Dev-Token": "v36-token"}


def _setup(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "v36-token")
    with Session(engine) as db:
        db.add_all(
            [
                Account(
                    id="acc", owner_id=OWNER, code="BCA", name="BCA", kind="bank",
                    opening_date=date(2025, 1, 1), opening_balance=50_000_000,
                ),
                Category(id="food", owner_id=OWNER, code="FOOD", name="Makan", kind="expense"),
                Category(id="out", owner_id=OWNER, code="OUT", name="Makan di luar", kind="expense", parent_id="food"),
                Category(id="cafe", owner_id=OWNER, code="CAFE", name="Kafe", kind="expense", parent_id="out"),
                Category(id="home", owner_id=OWNER, code="HOME", name="Rumah", kind="expense"),
                Category(id="salary", owner_id=OWNER, code="SAL", name="Gaji", kind="income"),
                UserSettings(owner_id=OWNER, monthly_start_day=1, weekly_start_day=1, default_account_id="acc"),
            ]
        )
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine


def _expense(client, day: str, category_id: str, amount: int):
    res = client.post(
        "/v1/transactions",
        headers=HEADERS,
        json={"kind": "expense", "date": day, "amount": amount, "account_id": "acc", "category_id": category_id,
              "description": "uji"},
    )
    assert res.status_code in (200, 201), res.text


def test_category_tree_depth_cycle_and_reorder(monkeypatch):
    engine = _setup(monkeypatch)
    try:
        with TestClient(app) as client:
            # 4th level is rejected
            res = client.post("/v1/categories", headers=HEADERS, json={"name": "Kopi", "kind": "expense", "parent_id": "cafe"})
            assert res.status_code == 422
            assert "3 tingkat" in res.text
            # Moving a root with 3-level subtree under another root is rejected (would be 4 levels)
            res = client.patch("/v1/categories/food", headers=HEADERS, json={"parent_id": "home"})
            assert res.status_code == 422
            # Moving a node under its own descendant is rejected
            res = client.patch("/v1/categories/out", headers=HEADERS, json={"parent_id": "cafe"})
            assert res.status_code == 422
            # Nature flag + valid move
            res = client.patch("/v1/categories/home", headers=HEADERS, json={"nature": "need"})
            assert res.status_code == 200 and res.json()["nature"] == "need"
            # Reorder siblings
            res = client.post("/v1/categories/reorder", headers=HEADERS, json={"ids": ["home", "food"]})
            assert res.status_code == 200
            roots = [c["id"] for c in res.json() if not c["parent_id"] and c["kind"] == "expense"]
            assert roots == ["home", "food"]
            tree = client.get("/v1/categories/tree", headers=HEADERS).json()
            food = next(n for n in tree if n["id"] == "food")
            assert food["children"][0]["children"][0]["path"] == "Makan › Makan di luar › Kafe"
            assert food["children"][0]["children"][0]["depth"] == 2
            # Deleting the middle node moves its child up to the deleted node's parent
            assert client.delete("/v1/categories/out", headers=HEADERS).status_code == 204
            cats = {c["id"]: c for c in client.get("/v1/categories", headers=HEADERS).json()}
            assert cats["cafe"]["parent_id"] == "food"
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_budget_tree_rollup_override_rollover_pacing_and_crud(monkeypatch):
    engine = _setup(monkeypatch)
    try:
        with TestClient(app) as client:
            # Default plan on parent "Makan" (rolls up 3 levels) and on child "Makan di luar" with rollover
            assert client.post("/v1/budgets", headers=HEADERS, json={"category_id": "food", "amount": 3_000_000}).status_code == 201
            res = client.post("/v1/budgets", headers=HEADERS, json={"category_id": "out", "amount": 1_000_000, "rollover": True})
            assert res.status_code == 201 and res.json()["rollover"] is True

            _expense(client, "2026-03-10", "cafe", 600_000)  # previous cycle: 400k leftover on "out"
            _expense(client, "2026-04-05", "cafe", 300_000)
            _expense(client, "2026-04-06", "food", 200_000)

            budgets = {b["category_id"]: b for b in client.get(
                "/v1/budgets", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}
            ).json()}
            assert budgets["food"]["spent"] == 500_000  # grandchild rolls up
            assert budgets["out"]["spent"] == 300_000
            assert budgets["out"]["carry_in"] == 400_000
            assert budgets["out"]["amount"] == 1_400_000
            assert budgets["out"]["covered_by_parent"] is True
            assert budgets["food"]["covered_by_parent"] is False
            for key in ("expected_to_date", "projected", "daily_allowance", "pace"):
                assert key in budgets["food"]

            # Month-only override leaves the default untouched for other months
            res = client.put("/v1/budgets/month", headers=HEADERS, json={"category_id": "food", "cycle_start": "2026-04-01", "amount": 2_000_000})
            assert res.status_code == 200, res.text
            april = {b["category_id"]: b for b in client.get("/v1/budgets", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}).json()}
            may = {b["category_id"]: b for b in client.get("/v1/budgets", headers=HEADERS, params={"start": "2026-05-01", "end": "2026-05-31"}).json()}
            assert april["food"]["amount"] == 2_000_000 and april["food"]["override_amount"] == 2_000_000
            assert may["food"]["amount"] == 3_000_000 and may["food"]["override_amount"] is None

            # Pause for one month (0) then clear the override
            client.put("/v1/budgets/month", headers=HEADERS, json={"category_id": "food", "cycle_start": "2026-04-01", "amount": 0})
            april = {b["category_id"]: b for b in client.get("/v1/budgets", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}).json()}
            assert april["food"]["status"] == "paused"
            client.put("/v1/budgets/month", headers=HEADERS, json={"category_id": "food", "cycle_start": "2026-04-01", "amount": None})
            april = {b["category_id"]: b for b in client.get("/v1/budgets", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}).json()}
            assert april["food"]["amount"] == 3_000_000

            # Month-scoped transfer only changes that cycle
            res = client.post("/v1/budgets/transfer", headers=HEADERS, json={
                "from_category_id": "food", "to_category_id": "home", "amount": 500_000, "cycle_start": "2026-04-01"})
            assert res.status_code == 200, res.text
            april = {b["category_id"]: b for b in client.get("/v1/budgets", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}).json()}
            may = {b["category_id"]: b for b in client.get("/v1/budgets", headers=HEADERS, params={"start": "2026-05-01", "end": "2026-05-31"}).json()}
            assert april["food"]["amount"] == 2_500_000 and april["home"]["amount"] == 500_000
            assert may["food"]["amount"] == 3_000_000 and may["home"]["amount"] == 500_000

            # PATCH + DELETE (CRUD)
            res = client.patch(f"/v1/budgets/{april['food']['id']}", headers=HEADERS, json={"amount": 3_500_000, "rollover": True})
            assert res.status_code == 200 and res.json()["amount"] == 3_500_000 and res.json()["rollover"] is True
            assert client.delete(f"/v1/budgets/{april['home']['id']}", headers=HEADERS).status_code == 204
            remaining = client.get("/v1/budgets", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}).json()
            assert {b["category_id"] for b in remaining} == {"food", "out"}

            # Suggestions from 3-cycle average (read-only)
            sugg = client.get("/v1/budgets/suggestions", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}).json()
            food_s = next(s for s in sugg if s["category_id"] == "food")
            assert food_s["average"] == 200_000
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_month_plan_template_and_bootstrap_payload(monkeypatch):
    engine = _setup(monkeypatch)
    try:
        with TestClient(app) as client:
            client.post("/v1/budgets", headers=HEADERS, json={"category_id": "food", "amount": 3_000_000})
            res = client.put("/v1/month-plan", headers=HEADERS, json={"cycle_start": "2026-03-01", "expected_income": 10_000_000})
            assert res.status_code == 200
            assert res.json()["expected"]["source"] == "month"
            bill = client.post("/v1/recurring-bills", headers=HEADERS, json={
                "name": "Listrik", "amount": 500_000, "frequency": "monthly", "next_due_date": "2026-04-20", "category_id": "home"})
            assert bill.status_code == 201, bill.text

            plan = client.get("/v1/month-plan", headers=HEADERS, params={"start": "2026-04-01", "end": "2026-04-30"}).json()
            assert plan["expected_income"] == 10_000_000
            assert plan["expected_income_source"] == "template"
            assert plan["budgets_total"] == 3_000_000
            assert plan["bills_total"] == 500_000
            assert plan["unallocated"] == 6_500_000

            boot = client.get("/v1/bootstrap", headers=HEADERS, params={"month": "2026-04"}).json()
            assert "month_plan" in boot and "bills_overview" in boot
            assert boot["bills_overview"]["active_count"] == 1
            assert boot["bills_overview"]["monthly_equivalent_total"] == 500_000
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_bills_overview_and_plan_pure_math():
    assert monthly_equivalent(120_000, "yearly") == 10_000
    assert monthly_equivalent(100_000, "weekly") == 433_333
    bills = [
        {"active": True, "kind": "installment", "remaining_installments": 4, "amount": 1_000_000, "status": "overdue",
         "cycle_amount": 1_000_000, "paid_cycle_amount": 0, "monthly_equivalent": 1_000_000, "category_id": "x"},
        {"active": True, "kind": "bill", "remaining_installments": None, "amount": 200_000, "status": "upcoming",
         "cycle_amount": 0, "paid_cycle_amount": 200_000, "monthly_equivalent": 200_000, "category_id": "food"},
        {"active": False, "kind": "bill", "status": "paused", "amount": 50_000, "cycle_amount": 0},
    ]
    ov = bills_overview(bills)
    assert ov["installment_remaining"] == 4_000_000
    assert ov["unpaid_cycle"] == 1_000_000 and ov["paid_cycle"] == 200_000
    assert ov["overdue_count"] == 1 and ov["paused_count"] == 1
    assert ov["monthly_equivalent_total"] == 1_200_000

    plan = compute_month_plan(
        start=date(2026, 4, 1), end=date(2026, 4, 30), expected=None, actual_income=5_000_000, actual_expense=0,
        budgets=[{"category_id": "food", "parent_id": None, "amount": 2_000_000, "spent": 0, "status": "safe",
                  "child_category_ids": []}],
        bills=bills,
        goals=[{"monthly_suggestion": 500_000, "remaining_target": 1}],
    )
    # Bill in "food" is covered by its budget and not double counted
    assert plan["bills_total"] == 1_000_000 and plan["bills_in_budget"] == 200_000
    assert plan["income_basis"] == "actual"
    assert plan["unallocated"] == 5_000_000 - 1_000_000 - 500_000 - 2_000_000
