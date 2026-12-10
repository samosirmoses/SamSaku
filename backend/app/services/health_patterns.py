"""Behavioural spending patterns and 30-day cash forecast for the financial-health analytics (pure in-memory, 0 SQL)."""
import calendar
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import median
import re

from .bills import advance_due_date

SMALL_TX_LIMIT = 50_000
ANOMALY_MIN_AMOUNT = 200_000
FORECAST_DAYS = 30


@dataclass(frozen=True)
class TxRow:
    """One transaction collapsed from its splits: income and expense totals plus labels."""

    id: str
    date: date
    source: str
    label: str
    group_key: str
    category_id: str | None
    category_name: str
    income: int
    expense: int


def normalize_label(text: str) -> str:
    """Normalize a description into a stable grouping key (lowercase, no digits/punctuation)."""
    cleaned = re.sub(r"[^a-z ]+", " ", (text or "").casefold())
    return " ".join(cleaned.split())[:60]


def _pct(part: int, whole: int) -> int:
    return round(100 * part / whole) if whole > 0 else 0


def small_leaks(
    txs: list[TxRow],
    months: int,
    *,
    window_start: date | None = None,
    window_end: date | None = None,
) -> dict:
    """Many small purchases (<= Rp50.000) that add up unnoticed, with top merchants/categories & recent items."""
    small = [t for t in txs if 0 < t.expense <= SMALL_TX_LIMIT]
    total_expense = sum(t.expense for t in txs if t.expense > 0)
    total = sum(t.expense for t in small)
    per_month = total // max(1, months)

    by_merchant: dict[str, dict] = {}
    by_cat: dict[str, dict] = {}
    for t in small:
        m_key = t.group_key or t.label.casefold()
        m_entry = by_merchant.get(m_key)
        if m_entry is None:
            by_merchant[m_key] = {"name": t.label, "count": 1, "total": t.expense}
        else:
            m_entry["count"] += 1
            m_entry["total"] += t.expense

        c_name = t.category_name or "Belum dikategorikan"
        c_entry = by_cat.get(c_name)
        if c_entry is None:
            by_cat[c_name] = {"category_name": c_name, "count": 1, "total": t.expense}
        else:
            c_entry["count"] += 1
            c_entry["total"] += t.expense

    top_merchants = sorted(by_merchant.values(), key=lambda x: (-x["total"], -x["count"], x["name"]))[:6]
    top_categories = sorted(by_cat.values(), key=lambda x: (-x["total"], -x["count"], x["category_name"]))[:5]
    recent_items = [
        {
            "transaction_id": t.id,
            "date": t.date.isoformat(),
            "name": t.label,
            "category_name": t.category_name,
            "amount": t.expense,
        }
        for t in sorted(small, key=lambda x: (x.date, x.expense), reverse=True)[:10]
    ]

    return {
        "threshold": SMALL_TX_LIMIT,
        "count": len(small),
        "total": total,
        "monthly_average": per_month,
        "share_percent": _pct(total, total_expense),
        "cycles": months,
        "window_start": window_start.isoformat() if window_start else None,
        "window_end": window_end.isoformat() if window_end else None,
        "top_merchants": top_merchants,
        "top_categories": top_categories,
        "recent_items": recent_items,
    }


def weekday_pattern(txs: list[TxRow], start: date, end: date) -> dict:
    """Average spend per weekend day vs per weekday across the window."""
    weekend_days = weekday_days = 0
    cursor = start
    while cursor <= end:
        if cursor.weekday() >= 5:
            weekend_days += 1
        else:
            weekday_days += 1
        cursor += timedelta(days=1)
    weekend = sum(t.expense for t in txs if t.expense > 0 and t.date.weekday() >= 5)
    weekday = sum(t.expense for t in txs if t.expense > 0 and t.date.weekday() < 5)
    avg_weekend = weekend // weekend_days if weekend_days else 0
    avg_weekday = weekday // weekday_days if weekday_days else 0
    ratio = round(avg_weekend / avg_weekday, 2) if avg_weekday > 0 else None
    return {"avg_weekend_daily": avg_weekend, "avg_weekday_daily": avg_weekday, "weekend_ratio": ratio}


def payday_pattern(txs: list[TxRow], start: date, end: date) -> dict:
    """Detect the usual payday and compare spending in the 7 days after it with the window's average week."""
    incomes = [t for t in txs if t.income > 0]
    if not incomes:
        return {"payday_day": None, "post_payday_7d_avg": 0, "avg_7d": 0, "spike_ratio": None}
    # Largest income of each calendar month marks that month's payday.
    by_month: dict[tuple[int, int], TxRow] = {}
    for t in incomes:
        key = (t.date.year, t.date.month)
        if key not in by_month or t.income > by_month[key].income:
            by_month[key] = t
    paydays = sorted(t.date for t in by_month.values())
    payday_dom = Counter(d.day for d in paydays).most_common(1)[0][0]
    windows = []
    for pd in paydays:
        win_end = min(end, pd + timedelta(days=6))
        windows.append(sum(t.expense for t in txs if t.expense > 0 and pd <= t.date <= win_end))
    days = max(1, (end - start).days + 1)
    avg_7d = sum(t.expense for t in txs if t.expense > 0) * 7 // days
    post = sum(windows) // len(windows) if windows else 0
    ratio = round(post / avg_7d, 2) if avg_7d > 0 else None
    return {"payday_day": payday_dom, "post_payday_7d_avg": post, "avg_7d": avg_7d, "spike_ratio": ratio}


def detect_subscriptions(txs: list[TxRow], bills: list[dict]) -> list[dict]:
    """Find repeating, similar-amount monthly expenses that are not yet tracked as recurring bills."""
    bill_keys = {normalize_label(b.get("name") or "") for b in bills}
    bill_keys.discard("")
    groups: dict[str, list[TxRow]] = defaultdict(list)
    for t in txs:
        if t.expense > 0 and t.source != "recurring" and t.group_key:
            groups[t.group_key].append(t)
    found = []
    for key, items in groups.items():
        months = {(t.date.year, t.date.month) for t in items}
        if len(months) < 3:
            continue
        items.sort(key=lambda t: t.date)
        mid = median(t.expense for t in items)
        similar = [t for t in items if abs(t.expense - mid) * 10 <= mid]
        if len({(t.date.year, t.date.month) for t in similar}) < 3:
            continue
        gaps = [(b.date - a.date).days for a, b in zip(similar, similar[1:])]
        monthly_gaps = [g for g in gaps if 20 <= g <= 40]
        if len(monthly_gaps) * 2 < len(gaps):
            continue
        if any(k and (k in key or key in k) for k in bill_keys):
            continue
        last = similar[-1]
        found.append(
            {
                "name": last.label,
                "category_id": last.category_id,
                "category_name": last.category_name,
                "amount": int(mid),
                "occurrences": len(similar),
                "last_date": last.date.isoformat(),
                "last_transaction_id": last.id,
            }
        )
    found.sort(key=lambda item: -item["amount"])
    return found[:6]


def detect_anomalies(history: list[TxRow], current: list[TxRow]) -> list[dict]:
    """Current-cycle expenses far above (>= 3x) the category's usual transaction size."""
    by_cat: dict[str | None, list[int]] = defaultdict(list)
    for t in history:
        if t.expense > 0:
            by_cat[t.category_id].append(t.expense)
    out = []
    for t in current:
        past = by_cat.get(t.category_id, [])
        if t.expense < ANOMALY_MIN_AMOUNT or len(past) < 5:
            continue
        typical = int(median(past))
        if typical > 0 and t.expense >= typical * 3:
            out.append(
                {
                    "transaction_id": t.id,
                    "date": t.date.isoformat(),
                    "name": t.label,
                    "category_name": t.category_name,
                    "amount": t.expense,
                    "typical_amount": typical,
                    "multiple": round(t.expense / typical, 1),
                }
            )
    out.sort(key=lambda item: -item["amount"])
    return out[:5]


def lifestyle_creep(complete_cycles: list[dict]) -> dict:
    """Compare the latest 3 complete cycles with the 3 before: is spending growing faster than income?"""
    if len(complete_cycles) < 6:
        return {"available": False}
    old, new = complete_cycles[-6:-3], complete_cycles[-3:]
    old_exp, new_exp = sum(c["expense"] for c in old), sum(c["expense"] for c in new)
    old_inc, new_inc = sum(c["income"] for c in old), sum(c["income"] for c in new)
    if old_exp <= 0:
        return {"available": False}
    exp_growth = round(100 * (new_exp - old_exp) / old_exp)
    inc_growth = round(100 * (new_inc - old_inc) / old_inc) if old_inc > 0 else None
    creeping = exp_growth >= 10 and (inc_growth is None or exp_growth >= inc_growth + 10)
    return {
        "available": True,
        "expense_growth_percent": exp_growth,
        "income_growth_percent": inc_growth,
        "creeping": creeping,
    }


def bill_occurrences(bills: list[dict], start: date, end: date) -> list[dict]:
    """Expand active bills into dated occurrences within [start, end], honouring remaining installments."""
    out = []
    for b in bills:
        if not b.get("active"):
            continue
        remaining = b.get("remaining_installments")
        cursor = date.fromisoformat(b["next_due_date"])
        count = 0
        while cursor <= end and count < 60:
            if remaining is not None and count >= remaining:
                break
            if cursor >= start or b.get("status") == "overdue":
                out.append(
                    {
                        "bill_id": b["id"],
                        "name": b["name"],
                        "kind": b.get("kind", "bill"),
                        "amount": int(b["amount"]),
                        "date": max(cursor, start).isoformat(),
                        "overdue": cursor < start,
                    }
                )
            count += 1
            nxt = advance_due_date(cursor, b.get("frequency", "monthly"), int(b.get("due_day") or 1))
            if nxt <= cursor:
                break
            cursor = nxt
    out.sort(key=lambda item: (item["date"], item["name"].casefold()))
    return out


def cash_forecast(
    *,
    today: date,
    liquid_balance: int,
    avg_daily_spend: int,
    bills_ahead: list[dict],
    payday_day: int | None,
    expected_income: int,
    income_pending_this_cycle: bool,
    cycle_end: date,
) -> dict:
    """Project the liquid balance day by day for the next 30 days."""
    bills_by_day: dict[str, int] = defaultdict(int)
    for occ in bills_ahead:
        bills_by_day[occ["date"]] += occ["amount"]
    balance = liquid_balance
    series = []
    min_balance, min_date, first_negative = balance, today.isoformat(), None
    for offset in range(1, FORECAST_DAYS + 1):
        day = today + timedelta(days=offset)
        key = day.isoformat()
        income = 0
        if payday_day and expected_income > 0:
            effective_payday = min(payday_day, calendar.monthrange(day.year, day.month)[1])
            if day.day == effective_payday:
                in_current_cycle = day <= cycle_end
                if not in_current_cycle or income_pending_this_cycle:
                    income = expected_income
        bill_amt = bills_by_day.get(key, 0)
        balance += income - bill_amt - avg_daily_spend
        series.append({"date": key, "balance": balance, "income": income, "bills": bill_amt})
        if balance < min_balance:
            min_balance, min_date = balance, key
        if balance < 0 and first_negative is None:
            first_negative = key
    return {
        "days": FORECAST_DAYS,
        "start_balance": liquid_balance,
        "avg_daily_spend": avg_daily_spend,
        "payday_day": payday_day,
        "expected_income": expected_income,
        "end_balance": balance,
        "min_balance": min_balance,
        "min_date": min_date,
        "first_negative_date": first_negative,
        "series": series,
    }
