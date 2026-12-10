"""Multi-cycle (3-12) trend analytics, category trajectories, net worth history, and cashflow projection (O(1) SQL queries, zero locks)."""
from bisect import bisect_left, bisect_right
from collections import defaultdict
from datetime import date, datetime
import re

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..models import Account, AssetValuation, Category, Entry, Split, Transaction
from .accounts import is_asset_account
from .bills import list_recurring_bills, sum_unpaid_bills_cycle
from .categories import build_children_map
from .common import rows
from .settings import cycle_month_for_date, get_settings, period_for_month, shift_month_str


def _locate_cycle(day: date, periods: list[tuple[str, date, date]]) -> int:
    for idx, (_m, start, end) in enumerate(periods):
        if start <= day <= end:
            return idx
    return -1


def _range_sum(dates: list[date], prefix: list[int], low_inclusive: date, high_inclusive: date) -> int:
    """Return sum of daily deltas where low_inclusive <= day <= high_inclusive in O(log D)."""
    if not dates or high_inclusive < low_inclusive:
        return 0
    left = bisect_left(dates, low_inclusive)
    right = bisect_right(dates, high_inclusive)
    return prefix[right] - prefix[left]


def _range_sum_strict_after(dates: list[date], prefix: list[int], low_exclusive: date, high_inclusive: date) -> int:
    """Return sum of daily deltas where low_exclusive < day <= high_inclusive in O(log D)."""
    if not dates or high_inclusive <= low_exclusive:
        return 0
    left = bisect_right(dates, low_exclusive)
    right = bisect_right(dates, high_inclusive)
    return prefix[right] - prefix[left]


def _compute_net_worth_history(
    db: Session,
    owner_id: str,
    accounts_orm: list[Account],
    periods: list[tuple[str, date, date]],
    today_date: date,
) -> list[dict]:
    """Compute liquid, mark-to-market asset, and net worth balances at the close of each cycle in O(1) SQL GROUP BY queries."""
    if not accounts_orm or not periods:
        return [
            {"month": m, "liquid_balance": 0, "asset_balance": 0, "net_worth": 0}
            for m, _s, _e in periods
        ]

    as_of_dates = [min(end, today_date) for _m, _s, end in periods]
    max_as_of = max(as_of_dates)

    # 1 SQL GROUP BY query: daily net delta per account on or before max_as_of (drastically smaller than raw entries)
    daily_rows = db.execute(
        select(Entry.account_id, Transaction.date, func.coalesce(func.sum(Entry.delta), 0))
        .join(Transaction, Transaction.id == Entry.transaction_id)
        .where(
            Entry.owner_id == owner_id,
            Transaction.owner_id == owner_id,
            Transaction.date <= max_as_of,
        )
        .group_by(Entry.account_id, Transaction.date)
        .order_by(Entry.account_id, Transaction.date)
    ).all()

    dates_by_acc: dict[str, list[date]] = defaultdict(list)
    prefix_by_acc: dict[str, list[int]] = defaultdict(lambda: [0])
    for acc_id, tx_date, day_delta in daily_rows:
        dates_by_acc[acc_id].append(tx_date)
        pref = prefix_by_acc[acc_id]
        pref.append(pref[-1] + int(day_delta or 0))

    # Optional 1 query: asset valuations only when owner has asset accounts
    asset_ids = [a.id for a in accounts_orm if is_asset_account(a)]
    vals_by_acc: dict[str, list[tuple[date, int]]] = defaultdict(list)
    if asset_ids:
        val_rows = db.execute(
            select(AssetValuation.account_id, AssetValuation.valued_at, AssetValuation.market_value)
            .where(
                AssetValuation.owner_id == owner_id,
                AssetValuation.account_id.in_(asset_ids),
                AssetValuation.valued_at <= max_as_of,
            )
            .order_by(AssetValuation.valued_at.asc(), AssetValuation.created_at.asc())
        ).all()
        for acc_id, v_date, mv in val_rows:
            vals_by_acc[acc_id].append((v_date, int(mv or 0)))

    series: list[dict] = []
    for idx, (month_str, _start, _end) in enumerate(periods):
        cutoff = as_of_dates[idx]
        liquid = 0
        asset = 0
        for acc in accounts_orm:
            acc_dates = dates_by_acc.get(acc.id, [])
            acc_prefix = prefix_by_acc.get(acc.id, [0])
            book_bal: int | None = None
            if acc.opening_date is not None and cutoff >= acc.opening_date:
                flow = _range_sum(acc_dates, acc_prefix, acc.opening_date, cutoff)
                book_bal = (acc.opening_balance or 0) + flow

            if is_asset_account(acc):
                latest_val = None
                for v_date, mv in vals_by_acc.get(acc.id, ()):
                    if v_date <= cutoff:
                        latest_val = (v_date, mv)
                    else:
                        break
                if latest_val is not None:
                    v_date, mv = latest_val
                    post_flow = _range_sum_strict_after(acc_dates, acc_prefix, v_date, cutoff)
                    asset += max(0, mv + post_flow)
                elif book_bal is not None:
                    asset += book_bal
            elif book_bal is not None:
                liquid += book_bal
        series.append(
            {
                "month": month_str,
                "as_of": cutoff.isoformat(),
                "liquid_balance": liquid,
                "asset_balance": asset,
                "net_worth": liquid + asset,
            }
        )
    return series


def _trend_stats(series: list[int], complete_indices: list[int] | None = None) -> tuple[int, int, int | None]:
    total = sum(series)
    avg = round(total / max(1, len(series)))
    cmp_series = series if complete_indices is None else [series[i] for i in complete_indices]
    half = len(cmp_series) // 2
    if half > 0:
        old_sum = sum(cmp_series[:half])
        new_sum = sum(cmp_series[len(cmp_series) - half :])
        change_pct = round(100 * (new_sum - old_sum) / old_sum) if old_sum > 0 else None
    else:
        change_pct = None
    return total, avg, change_pct


def _build_category_trends_tree(
    categories_orm: list[Category],
    series_by_key: dict[str, list[int]],
    span: int,
    complete_indices: list[int] | None = None,
) -> list[dict]:
    """Nested category trend tree: root items are rolled-up top-level categories (including archived with spend > 0)."""
    expense_cats = [c for c in categories_orm if c.kind == "expense"]
    by_id = {c.id: c for c in expense_cats}
    children_map = build_children_map(expense_cats)

    def build_node(cat: Category, depth: int) -> dict | None:
        own = list(series_by_key.get(cat.id, [0] * span))
        child_nodes: list[dict] = []
        for cid in children_map.get(cat.id, ()):
            child_cat = by_id.get(cid)
            if child_cat is None:
                continue
            node = build_node(child_cat, depth + 1)
            if node is not None:
                child_nodes.append(node)

        rolled = list(own)
        for ch in child_nodes:
            for i in range(span):
                rolled[i] += ch["series"][i]

        total, avg, change_pct = _trend_stats(rolled, complete_indices)
        if not any(v != 0 for v in rolled):
            return None

        own_total, own_avg, own_chg = _trend_stats(own, complete_indices)
        if child_nodes and any(v != 0 for v in own):
            child_nodes.append(
                {
                    "category_id": f"{cat.id}:own",
                    "parent_id": cat.id,
                    "depth": depth + 1,
                    "name": f"{cat.name} (umum)",
                    "icon": cat.icon,
                    "total": own_total,
                    "average": own_avg,
                    "change_percent": own_chg,
                    "series": own,
                    "children": [],
                }
            )
        child_nodes.sort(key=lambda item: (-item["total"], item["name"]))
        return {
            "category_id": cat.id,
            "parent_id": cat.parent_id,
            "depth": depth,
            "name": cat.name,
            "icon": cat.icon,
            "total": total,
            "average": avg,
            "change_percent": change_pct,
            "series": rolled,
            "children": child_nodes,
        }

    roots: list[dict] = []
    for c in expense_cats:
        if not c.parent_id or c.parent_id not in by_id:
            node = build_node(c, 0)
            if node is not None:
                roots.append(node)

    for key, label in (("__none", "Belum dikategorikan"), ("__fee", "Biaya admin")):
        ser = series_by_key.get(key)
        if ser and any(v != 0 for v in ser):
            total, avg, change_pct = _trend_stats(ser, complete_indices)
            roots.append(
                {
                    "category_id": key,
                    "parent_id": None,
                    "depth": 0,
                    "name": label,
                    "icon": None,
                    "total": total,
                    "average": avg,
                    "change_percent": change_pct,
                    "series": list(ser),
                    "children": [],
                }
            )

    roots.sort(key=lambda item: (-item["total"], item["name"]))
    return roots


def build_trends_analytics(
    db: Session,
    owner_id: str,
    *,
    cycles: int = 6,
    anchor_month: str | None = None,
    today_date: date | None = None,
) -> dict:
    """Build multi-cycle income/expense/savings trends, top-5 category trajectories, net worth history, and projection."""
    day = today_date or datetime.now(JAKARTA).date()
    user_settings = get_settings(db, owner_id)
    start_day = user_settings.get("monthly_start_day", 1)

    if anchor_month:
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", anchor_month):
            raise HTTPException(422, "Format bulan harus YYYY-MM dengan bulan 01–12.")
        end_month = anchor_month
    else:
        end_month = cycle_month_for_date(day, start_day)

    span = max(3, min(12, int(cycles)))
    month_list = [shift_month_str(end_month, -(span - 1 - i)) for i in range(span)]
    periods = [(m, *period_for_month(m, start_day)) for m in month_list]
    first_start = periods[0][1]
    last_end = periods[-1][2]

    accounts_orm = list(rows(db, Account, owner_id))
    categories_orm = list(rows(db, Category, owner_id))
    accounts_map = {a.id: a for a in accounts_orm}
    categories_map = {c.id: c for c in categories_orm}

    # Single indexed GROUP BY query across all 6-12 cycles (anti N+1!)
    agg_rows = db.execute(
        select(
            Transaction.date,
            Transaction.source,
            Split.role,
            Split.category_id,
            func.coalesce(func.sum(Split.amount), 0),
        )
        .join(Transaction, Transaction.id == Split.transaction_id)
        .where(
            Split.owner_id == owner_id,
            Transaction.owner_id == owner_id,
            Transaction.date.between(first_start, last_end),
        )
        .group_by(Transaction.date, Transaction.source, Split.role, Split.category_id)
    ).all()

    inc_by_idx = [0] * span
    exp_by_idx = [0] * span
    recurring_exp_by_idx = [0] * span
    cat_by_key: dict[str, list[int]] = defaultdict(lambda: [0] * span)

    for tx_date, tx_source, role, cat_id, raw_total in agg_rows:
        idx = _locate_cycle(tx_date, periods)
        if idx < 0:
            continue
        val = int(raw_total or 0)
        if role == "income":
            inc_by_idx[idx] += val
        else:
            exp_by_idx[idx] += val
            if tx_source == "recurring":
                recurring_exp_by_idx[idx] += val
            c_key = "__fee" if role == "fee" else (cat_id or "__none")
            cat_by_key[c_key][idx] += val

    cycle_series: list[dict] = []
    for idx, (m_str, c_start, c_end) in enumerate(periods):
        inc = inc_by_idx[idx]
        exp = exp_by_idx[idx]
        net = inc - exp
        save_rate = round(100 * net / inc) if inc > 0 else 0
        cycle_series.append(
            {
                "month": m_str,
                "start": c_start.isoformat(),
                "end": c_end.isoformat(),
                "income": inc,
                "expense": exp,
                "net": net,
                "saving_rate": save_rate,
            }
        )

    complete_indices = [idx for idx, (_m, _s, c_end) in enumerate(periods) if c_end < day]
    category_trends = _build_category_trends_tree(categories_orm, cat_by_key, span, complete_indices)

    net_worth_series = _compute_net_worth_history(db, owner_id, accounts_orm, periods, day)

    # Cashflow projection applies strictly to the active cycle; past/future cycles skip recurring-bills lookup and projection.
    active_m, active_start, active_end = periods[-1]
    is_current_cycle = active_start <= day <= active_end

    days_total = max(1, (active_end - active_start).days + 1)
    if day < active_start:
        days_elapsed, days_remaining = 0, days_total
    elif day > active_end:
        days_elapsed, days_remaining = days_total, 0
    else:
        days_elapsed = (day - active_start).days + 1
        days_remaining = (active_end - day).days

    curr_inc = inc_by_idx[-1]
    curr_exp = exp_by_idx[-1]
    curr_liquid = net_worth_series[-1]["liquid_balance"] if net_worth_series else 0
    discretionary_exp = max(0, curr_exp - recurring_exp_by_idx[-1])

    if is_current_cycle:
        bills_active = list_recurring_bills(
            db,
            owner_id,
            today_date=day,
            period_end=active_end,
            include_inactive=False,
            accounts_map=accounts_map,
            categories_map=categories_map,
        )
        unpaid_bills = sum_unpaid_bills_cycle(bills_active)
        avg_daily_exp = discretionary_exp // days_elapsed if days_elapsed > 0 else 0
        projected_remaining_exp = (avg_daily_exp * days_remaining) + unpaid_bills
        projected_expense = curr_exp + projected_remaining_exp
        projected_net = curr_inc - projected_expense
        projected_end_liquid = curr_liquid - projected_remaining_exp
    else:
        unpaid_bills = 0
        avg_daily_exp = discretionary_exp // days_total if (day > active_end and days_total > 0) else 0
        projected_expense = curr_exp
        projected_net = curr_inc - curr_exp
        projected_end_liquid = curr_liquid

    completed_cycles = [
        cycle_series[idx]
        for idx in complete_indices
        if cycle_series[idx]["income"] > 0 or cycle_series[idx]["expense"] > 0
    ]
    cycles_counted = len(completed_cycles)
    if completed_cycles:
        avg_income = round(sum(c["income"] for c in completed_cycles) / cycles_counted)
        avg_expense = round(sum(c["expense"] for c in completed_cycles) / cycles_counted)
    else:
        avg_income = 0
        avg_expense = 0

    completed_with_income = [c for c in completed_cycles if c["income"] > 0]
    if completed_with_income:
        total_inc = sum(c["income"] for c in completed_with_income)
        total_net = sum(c["income"] - c["expense"] for c in completed_with_income)
        avg_saving_rate = round(100 * total_net / total_inc)
    else:
        avg_saving_rate = 0

    return {
        "cycles": span,
        "anchor_month": end_month,
        "monthly_start_day": start_day,
        "series": cycle_series,
        "category_trends": category_trends,
        "net_worth_series": net_worth_series,
        "averages": {
            "income": avg_income,
            "expense": avg_expense,
            "saving_rate": avg_saving_rate,
            "cycles_counted": cycles_counted,
        },
        "projection": {
            "month": active_m,
            "is_current_cycle": is_current_cycle,
            "days_total": days_total,
            "days_elapsed": days_elapsed,
            "days_remaining": days_remaining,
            "current_income": curr_inc,
            "current_expense": curr_exp,
            "unpaid_bills_cycle": unpaid_bills,
            "avg_daily_expense": avg_daily_exp,
            "projected_expense": projected_expense,
            "projected_net": projected_net,
            "current_liquid_balance": curr_liquid,
            "projected_end_liquid": projected_end_liquid,
        },
    }
