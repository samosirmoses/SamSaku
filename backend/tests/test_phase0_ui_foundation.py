"""Phase 0 (v2.8.0) tests: Single Source of Truth bootstrap, payload deduplication, wealth/insights & UI modularity."""
from datetime import date, datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Allocation, Budget, Category, Evidence, Goal, Reserve, Scheme, Transaction
from app.schemas import SplitIn, TransactionIn
from app.services.transactions import post_transaction

REPO_ROOT = Path(__file__).resolve().parents[2]


def _setup_client(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    owner_id = str(uuid4())
    monkeypatch.setenv("OWNER_ID", owner_id)
    monkeypatch.setenv("SAMSAKU_ENV", "development")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "p0-token")

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine, owner_id, {"X-Dev-Token": "p0-token"}


def test_bootstrap_deduplication_wealth_unbudgeted_splits_insights_and_hints(monkeypatch):
    engine, owner_id, headers = _setup_client(monkeypatch)
    try:
        with Session(engine) as db:
            # Liquid bank, negative cash balance, unconfigured wallet, and an investment asset account
            a_bank = Account(
                id="a-bank",
                owner_id=owner_id,
                code="BCA",
                name="myBCA",
                kind="bank",
                opening_date=date(2026, 1, 1),
                opening_balance=5_000_000,
            )
            a_cash = Account(
                id="a-cash",
                owner_id=owner_id,
                code="CASH",
                name="Tunai",
                kind="cash",
                opening_date=date(2026, 1, 1),
                opening_balance=-50_000,
            )
            a_unconf = Account(id="a-unconf", owner_id=owner_id, code="UNCONF", name="Baru", kind="ewallet")
            a_inv = Account(
                id="a-inv",
                owner_id=owner_id,
                code="BIBIT",
                name="Bibit",
                kind="investment",
                opening_date=date(2026, 1, 1),
                opening_balance=2_000_000,
            )
            c_food = Category(id="c-food", owner_id=owner_id, code="FOOD", name="Makan & minum", kind="expense")
            c_coffee = Category(
                id="c-coffee", owner_id=owner_id, code="COFFEE", name="Kopi", kind="expense", parent_id="c-food"
            )
            c_shop = Category(id="c-shop", owner_id=owner_id, code="SHOP", name="Belanja", kind="expense")
            c_sal = Category(id="c-sal", owner_id=owner_id, code="SAL", name="Gaji", kind="income")
            db.add_all([a_bank, a_cash, a_unconf, a_inv, c_food, c_coffee, c_shop, c_sal])
            db.flush()

            # Budget only on parent c-food (1_000_000). c-coffee inherits parent budget, c-shop is unbudgeted.
            db.add(Budget(owner_id=owner_id, category_id="c-food", amount=1_000_000))

            # Split expense: 850k to c-food (triggers 85% warning) + 150k to unbudgeted c-shop!
            post_transaction(
                db,
                owner_id,
                TransactionIn(
                    date=date(2026, 2, 10),
                    kind="expense",
                    account_id="a-bank",
                    amount=1_000_000,
                    description="Superindo split",
                    splits=[
                        SplitIn(category_id="c-food", amount=850_000),
                        SplitIn(category_id="c-shop", amount=150_000),
                    ],
                ),
            )

            # Reserve 1_200_000 on a-bank linked to a goal
            inc = Transaction(
                id="tx-inc",
                owner_id=owner_id,
                date=date(2026, 2, 1),
                kind="income",
                account_id="a-bank",
                category_id="c-sal",
                amount=3_000_000,
                description="Gaji",
                source="manual",
            )
            g = Goal(id="g-1", owner_id=owner_id, name="Dana Darurat", target=10_000_000)
            sch = Scheme(id="s-1", owner_id=owner_id, code="S1", name="Skema", cycle_day=1, rules=[])
            db.add_all([inc, g, sch])
            db.flush()
            alloc = Allocation(
                id="al-1",
                owner_id=owner_id,
                scheme_id="s-1",
                date=date(2026, 2, 1),
                cycle_start=date(2026, 2, 1),
                request_id="req-1",
                snapshot={},
            )
            db.add(alloc)
            db.flush()
            db.add(
                Reserve(
                    id="res-1",
                    owner_id=owner_id,
                    application_id="al-1",
                    scheme_id="s-1",
                    income_id="tx-inc",
                    account_id="a-bank",
                    goal_id="g-1",
                    pot_name="Darurat",
                    amount=1_200_000,
                    remaining=1_200_000,
                    category_ids=[],
                )
            )
            # Pending review draft to test top insight priority
            db.add(
                Evidence(
                    owner_id=owner_id,
                    source="telegram",
                    external_id="upd-999",
                    digest="a" * 64,
                    text="parkir 5rb",
                    occurred_at=datetime(2026, 2, 11, 5, 0, tzinfo=timezone.utc),
                    status="review",
                    parsed={"amount": 5000, "kind": "expense"},
                )
            )
            db.commit()

        with TestClient(app) as client:
            res = client.get("/v1/bootstrap", params={"month": "2026-02"}, headers=headers)
            assert res.status_code == 200
            boot = res.json()

            # 1. Deduplicated summary inside /v1/bootstrap
            for dup_key in ("transactions", "budgets", "accounts", "wealth_overview", "unbudgeted_categories", "smart_insights"):
                assert dup_key not in boot["summary"], f"{dup_key} should not be duplicated inside bootstrap.summary"

            # 2. Canonical wealth_overview (bank 5M - 1M = 4M, cash -50k => liquid 3_950_000; reserved 1.2M => free 2_750_000; asset 2M => net_worth 5_950_000)
            w = boot["wealth_overview"]
            assert w["liquid_balance"] == 3_950_000
            assert w["reserved_balance"] == 1_200_000
            assert w["free_liquid_balance"] == 2_750_000
            assert w["asset_balance"] == 2_000_000
            assert w["net_worth"] == 5_950_000
            assert w["unconfigured_accounts"] == 1

            # 3. Split-aware unbudgeted categories (c-shop gets 150k from split; child c-coffee excluded since parent c-food is budgeted)
            unbudgeted = {u["category_id"]: u for u in boot["unbudgeted_categories"]}
            assert "c-shop" in unbudgeted
            assert unbudgeted["c-shop"]["spent"] == 150_000
            assert unbudgeted["c-shop"]["suggested_amount"] == 200_000
            assert "c-coffee" not in unbudgeted

            # 4. Prioritized smart_insights: #1 pending review -> #2 budget warning
            insights = boot["smart_insights"]
            assert len(insights) >= 2
            assert insights[0]["id"] == "pending-reviews"
            assert insights[0]["action_page"] == "transactions"
            assert insights[0]["action_tab"] == "reviews"
            assert insights[1]["id"] == "budget-warning"

            # 5. Single-source category_hints from backend rules
            hints = boot["category_hints"]
            assert any(h["category_id"] == "c-food" and h["kind"] == "expense" for h in hints)
            assert any(h["category_id"] == "c-sal" and h["kind"] == "income" for h in hints)

            # 6. Standalone /v1/summary retains complete contract for reports & external callers
            sum_res = client.get("/v1/summary", params={"start": "2026-02-01", "end": "2026-02-28"}, headers=headers)
            assert sum_res.status_code == 200
            full = sum_res.json()
            assert len(full["accounts"]) == 4
            assert len(full["budgets"]) == 1
            assert len(full["transactions"]) >= 1
            assert full["wealth_overview"]["asset_balance"] == 2_000_000
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_phase0_frontend_modularity_dead_files_and_manifest_sync():
    # Every modular UI file must stay strictly < 400 lines
    for rel in (
        "web/app/page.tsx",
        "web/components/layout/navigation.ts",
        "web/components/layout/AppChrome.tsx",
        "web/components/layout/PageContent.tsx",
        "web/features/dashboard/DashboardView.tsx",
        "web/features/dashboard/SmartInsightStrip.tsx",
        "web/features/dashboard/WalletStrip.tsx",
        "web/features/dashboard/AccountsSection.tsx",
        "web/features/transactions/TransactionsView.tsx",
        "web/features/transactions/TransactionsToolbar.tsx",
        "web/features/transactions/DailyLedgerView.tsx",
        "web/features/transactions/CalendarLedgerView.tsx",
        "web/features/transactions/WeeklyLedgerView.tsx",
        "web/features/budgets/BudgetsView.tsx",
        "web/features/budgets/BudgetFormModal.tsx",
        "web/features/budgets/GoalsPanel.tsx",
        "web/features/analytics/AnalyticsView.tsx",
        "web/features/analytics/TrendsPanel.tsx",
        "web/features/analytics/SpendingPaceChart.tsx",
        "web/features/analytics/CategoryDrillSheet.tsx",
        "web/features/analytics/CategoryTrendSheet.tsx",
        "web/features/analytics/IncomeBreakdownSheet.tsx",
        "web/features/analytics/health/CoverageCard.tsx",
        "web/features/analytics/health/RecommendationsCard.tsx",
        "web/features/masters/MastersView.tsx",
        "web/features/settings/SettingsView.tsx",
        "web/features/importer/ImporterView.tsx",
        "web/features/importer/ImportMappingCard.tsx",
        "web/features/importer/ImportPreviewCard.tsx",
        "web/features/importer/importTypes.ts",
        "web/features/reviews/reviewHelpers.ts",
    ):
        path = REPO_ROOT / rel
        assert path.is_file(), f"Missing modular file: {rel}"
        lines = path.read_text(encoding="utf-8").splitlines()
        assert len(lines) < 400, f"{rel} melebihi batas modular 400 baris ({len(lines)} baris)"

    # Dead components removed
    assert not (REPO_ROOT / "web/features/dashboard/SpendingLine.tsx").exists()
    assert not (REPO_ROOT / "web/features/reviews/PendingDraftsBanner.tsx").exists()
    assert not (REPO_ROOT / "web/features/statistics").exists()
    assert not (REPO_ROOT / "web/features/analytics/health/BillsOverviewCard.tsx").exists()
    assert not (REPO_ROOT / "web/features/analytics/health/GoalsHealthCard.tsx").exists()
    assert not (REPO_ROOT / "web/features/analytics/health/BudgetWatchCard.tsx").exists()
    assert not (REPO_ROOT / "web/features/analytics/health/CategoryGroupsCard.tsx").exists()

    # Focused menus (v3.6): budgets, bills, savings, wallets, assets and categories have their own pages + profile
    nav_src = (REPO_ROOT / "web/components/layout/navigation.ts").read_text(encoding="utf-8")
    for page in ("home", "transactions", "budgets", "bills", "savings", "wallets", "assets", "analytics", "categories", "profile"):
        assert f'| "{page}"' in nav_src, f"Halaman {page} hilang dari navigation.ts"

    # Manifest colors aligned with Warm Quiet Luxury palette in tokens.css
    manifest = (REPO_ROOT / "web/public/manifest.webmanifest").read_text(encoding="utf-8")
    assert '"#f7f5f0"' in manifest
    assert '"#183d35"' in manifest
