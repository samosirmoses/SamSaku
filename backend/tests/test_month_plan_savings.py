"""Rencana Bulan Ini: setoran tabungan siklus ini selalu terhitung (reserves.created_on, migrasi 0014)."""
from datetime import date, datetime

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import JAKARTA
from app.main import app
from app.models import Account
from app.services.budgets import compute_month_plan

from test_phase1_quick_wins import _make_app_client


def _plan(client, headers) -> dict:
    month = datetime.now(JAKARTA).date().strftime("%Y-%m")
    return client.get("/v1/bootstrap", params={"month": month}, headers=headers).json()["month_plan"]


def test_set_aside_this_cycle_counts_in_month_plan(monkeypatch):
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
                    opening_balance=20_000_000,
                )
            )
            db.commit()

        with TestClient(app) as client:
            # Target tanpa tanggal: dulu selalu Rp0 di rencana, kini setorannya terhitung.
            open_goal = client.post("/v1/goals", headers=headers, json={"name": "Dana Darurat", "target": 5_000_000}).json()
            assert _plan(client, headers)["savings_total"] == 0
            r = client.post(f"/v1/goals/{open_goal['id']}/allocate", headers=headers, json={"account_id": "acc-bca", "amount": 1_000_000})
            assert r.status_code == 200
            plan = _plan(client, headers)
            assert plan["savings_total"] == 1_000_000
            assert plan["savings_set_aside"] == 1_000_000

            # Target bertanggal: menyisihkan tidak boleh menurunkan jatah tabungan siklus ini.
            dated = client.post(
                "/v1/goals", headers=headers, json={"name": "Liburan", "target": 6_000_000, "target_date": "2028-12-31"}
            ).json()
            suggestion = dated["monthly_suggestion"]
            assert suggestion and suggestion < 1_000_000
            assert _plan(client, headers)["savings_total"] == 1_000_000 + suggestion
            client.post(f"/v1/goals/{dated['id']}/allocate", headers=headers, json={"account_id": "acc-bca", "amount": 100_000})
            assert _plan(client, headers)["savings_total"] == 1_000_000 + suggestion

            # Setoran melebihi saran: yang dihitung setorannya.
            client.post(f"/v1/goals/{dated['id']}/allocate", headers=headers, json={"account_id": "acc-bca", "amount": 2_000_000})
            plan = _plan(client, headers)
            assert plan["savings_total"] == 1_000_000 + 2_100_000
            assert plan["savings_set_aside"] == 3_100_000

            # Menarik dana membatalkan setoran siklus ini lebih dulu.
            client.post(f"/v1/goals/{open_goal['id']}/release", headers=headers, json={"account_id": "acc-bca", "amount": 400_000})
            assert _plan(client, headers)["savings_set_aside"] == 2_700_000

            # Setoran yang membuat target tercapai tetap terhitung.
            client.post(f"/v1/goals/{open_goal['id']}/allocate", headers=headers, json={"account_id": "acc-bca", "amount": 4_400_000})
            goals = {g["id"]: g for g in client.get("/v1/bootstrap", headers=headers).json()["goals"]}
            assert goals[open_goal["id"]]["remaining_target"] == 0
            assert _plan(client, headers)["savings_set_aside"] == 5_000_000 + 2_100_000
    finally:
        app.dependency_overrides.clear()


def test_compute_month_plan_keeps_legacy_goal_payload():
    plan = compute_month_plan(
        start=date(2026, 12, 1),
        end=date(2026, 12, 31),
        expected=None,
        actual_income=5_000_000,
        actual_expense=0,
        budgets=[],
        bills=[],
        goals=[
            {"remaining_target": 1_000_000, "monthly_suggestion": 200_000},
            {"remaining_target": 0, "monthly_suggestion": None},
        ],
    )
    assert plan["savings_total"] == 200_000
    assert plan["savings_set_aside"] == 0
    assert plan["unallocated"] == 4_800_000
