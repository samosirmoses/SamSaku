"""Single-request dashboard bootstrap assembly service (read-only, zero advisory locks)."""
import re
from datetime import date, datetime

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..models import Account, Category
from .accounts import list_accounts_with_stats
from .bills import bills_overview, list_recurring_bills, sum_unpaid_bills_cycle, sum_unpaid_bills_for_period_end
from .budgets import compute_month_plan, expected_income_for_cycle
from .categories import sort_categories
from .common import columns, rows
from .merchants import list_merchant_rules
from .planning import list_goals_with_reserves
from .receipt_text import build_category_hints
from .reviews import list_connections, list_reviews
from .settings import cycle_month_for_date, get_settings, period_for_month, resolve_period
from .summary import summary as build_summary


def build_bootstrap(
    db: Session,
    owner_id: str,
    *,
    month: str | None = None,
    start: date | None = None,
    end: date | None = None,
) -> dict:
    today_date = datetime.now(JAKARTA).date()
    user_settings = get_settings(db, owner_id)
    start_day = user_settings.get("monthly_start_day", 1)

    active_month = month
    if start is not None or end is not None:
        period_start, period_end = resolve_period(start, end, settings=user_settings)
        if not active_month:
            active_month = cycle_month_for_date(period_end, start_day)
    else:
        if active_month:
            if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", active_month):
                raise HTTPException(422, "Format bulan harus YYYY-MM dengan bulan 01–12.")
            year = int(active_month[:4])
            if not 1970 <= year <= 2100:
                raise HTTPException(422, "Tahun bulan di luar rentang yang didukung.")
        else:
            active_month = cycle_month_for_date(today_date, start_day)
        period_start, period_end = period_for_month(active_month, start_day)

    accounts_orm = list(rows(db, Account, owner_id))
    categories_orm = list(rows(db, Category, owner_id))
    accounts_map = {a.id: a for a in accounts_orm}
    categories_map = {c.id: c for c in categories_orm}

    accounts_data = list_accounts_with_stats(db, owner_id, today_date, preloaded_accounts=accounts_orm)
    balances_as_of_today = {acc["id"]: acc["balance"] for acc in accounts_data}
    categories_data = [columns(c) for c in sort_categories(categories_orm)]
    reviews_data = list_reviews(db, owner_id)
    bills_data = list_recurring_bills(
        db,
        owner_id,
        today_date=today_date,
        period_end=period_end,
        period_start=period_start,
        include_inactive=True,
        accounts_map=accounts_map,
        categories_map=categories_map,
    )

    # Align wealth_overview unpaid bills with today's active cycle (matching accounts_data as of today_date) with 0 extra queries.
    current_month = cycle_month_for_date(today_date, start_day)
    _curr_start, curr_period_end = period_for_month(current_month, start_day)
    wealth_unpaid_bills = (
        sum_unpaid_bills_cycle(bills_data)
        if curr_period_end == period_end
        else sum_unpaid_bills_for_period_end(bills_data, curr_period_end)
    )

    summary_data = build_summary(
        db,
        owner_id,
        period_start,
        period_end,
        accounts_list=accounts_orm,
        accounts_data=accounts_data,
        categories_list=categories_orm,
        settings=user_settings,
        balance_as_of=today_date,
        precomputed_balances=balances_as_of_today,
        pending_reviews_count=len(reviews_data),
        recurring_bills_data=bills_data,
        wealth_unpaid_bills_cycle=wealth_unpaid_bills,
    )

    # Deduplicate bootstrap payload: keep transactions, budgets, and accounts at root only.
    # Standalone GET /v1/summary retains the complete payload for reports and API compatibility.
    compact_summary = {
        k: v
        for k, v in summary_data.items()
        if k not in ("transactions", "budgets", "accounts", "wealth_overview", "unbudgeted_categories", "smart_insights")
    }

    merchants_data = list_merchant_rules(db, owner_id, categories_map=categories_map)
    goals_data = list_goals_with_reserves(
        db, owner_id, today_date, accounts_map=accounts_map, cycle=(period_start, period_end)
    )
    month_plan = compute_month_plan(
        start=period_start,
        end=period_end,
        expected=expected_income_for_cycle(db, owner_id, period_start),
        actual_income=summary_data["income"],
        actual_expense=summary_data["expense"],
        budgets=summary_data["budgets"],
        bills=bills_data,
        goals=goals_data,
    )

    return {
        "month": active_month,
        "settings": user_settings,
        "accounts": accounts_data,
        "categories": categories_data,
        "transactions": summary_data["transactions"],
        "reviews": reviews_data,
        "budgets": summary_data["budgets"],
        "unbudgeted_categories": summary_data["unbudgeted_categories"],
        "goals": goals_data,
        "recurring_bills": bills_data,
        "bills_overview": bills_overview(bills_data),
        "month_plan": month_plan,
        "merchants": merchants_data,
        "wealth_overview": summary_data["wealth_overview"],
        "smart_insights": summary_data["smart_insights"],
        "category_hints": build_category_hints([columns(c) for c in categories_orm], learned_rules=merchants_data),
        "summary": compact_summary,
        "connections": list_connections(db, owner_id),
    }
