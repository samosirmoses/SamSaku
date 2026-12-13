"""Standalone month plan read (GET /v1/month-plan); bootstrap assembles the same payload from preloaded data."""
from datetime import date, datetime

from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from .bills import list_recurring_bills
from .budgets import compute_month_plan, expected_income_for_cycle, list_budgets
from .planning import list_goals_with_reserves
from .summary import _period_totals_and_categories


def read_month_plan(db: Session, owner_id: str, start: date, end: date) -> dict:
    today_date = datetime.now(JAKARTA).date()
    totals, _cats = _period_totals_and_categories(db, owner_id, start, end, {})
    return compute_month_plan(
        start=start,
        end=end,
        expected=expected_income_for_cycle(db, owner_id, start),
        actual_income=totals["income"],
        actual_expense=totals["expense"],
        budgets=list_budgets(db, owner_id, start, end, as_of=today_date),
        bills=list_recurring_bills(db, owner_id, today_date=today_date, period_start=start, period_end=end),
        goals=list_goals_with_reserves(db, owner_id, today_date, cycle=(start, end)),
    )
