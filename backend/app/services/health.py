"""Financial-health analytics: income coverage, health ratios, bills overview, goals, 30-day cash forecast and
behavioural patterns. Read-only, zero locks, bounded number of SQL queries (no N+1)."""
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..models import Account, BudgetMonth, Category, Merchant, Split, Transaction
from .accounts import list_accounts_with_stats
from .bills import list_recurring_bills, monthly_equivalent, sum_unpaid_bills_cycle
from .budgets import expected_income_for_cycle, history_budget_amounts, list_budgets, top_level_budgets
from .categories import build_children_map
from .health_budgets import budget_watch, category_groups, effective_natures, nature_split
from .common import rows
from .health_patterns import (
    TxRow,
    bill_occurrences,
    cash_forecast,
    detect_anomalies,
    detect_subscriptions,
    lifestyle_creep,
    normalize_label,
    payday_pattern,
    small_leaks,
    weekday_pattern,
)
from .planning import list_goals_with_reserves
from .settings import cycle_month_for_date, get_settings, period_for_month, shift_month_str
from .summary import compute_wealth_overview

HISTORY_CYCLES = 6


def _grade(value: float | None, good: float, fair: float, *, higher_is_better: bool) -> str:
    if value is None:
        return "unknown"
    if higher_is_better:
        return "good" if value >= good else ("fair" if value >= fair else "poor")
    return "good" if value <= good else ("fair" if value <= fair else "poor")


def _load_transactions(
    db: Session, owner_id: str, start: date, end: date, cat_names: dict[str, str]
) -> tuple[list[TxRow], list[tuple[date, str | None, int]]]:
    """Collapse splits into one row per transaction (1 SQL query + 1 for merchant names).

    Also returns every expense split as (date, category_id, amount) for exact per-category spending
    (fees count as uncategorised)."""
    split_rows = db.execute(
        select(
            Transaction.id,
            Transaction.date,
            Transaction.source,
            Transaction.merchant_id,
            Transaction.description,
            Split.role,
            Split.category_id,
            Split.amount,
        )
        .join(Transaction, Transaction.id == Split.transaction_id)
        .where(
            Split.owner_id == owner_id,
            Transaction.owner_id == owner_id,
            Transaction.date.between(start, end),
            Transaction.source != "reconcile",
        )
    ).all()
    merchant_names = {m.id: m.name for m in rows(db, Merchant, owner_id)}
    acc: dict[str, dict] = {}
    expense_splits: list[tuple[date, str | None, int]] = []
    for tx_id, tx_date, source, merchant_id, desc, role, cat_id, amount in split_rows:
        item = acc.get(tx_id)
        if item is None:
            label = merchant_names.get(merchant_id) or (desc or "").strip() or "Tanpa keterangan"
            key = f"m:{merchant_id}" if merchant_id else normalize_label(desc or "")
            item = acc[tx_id] = {
                "date": tx_date, "source": source or "", "label": label[:80], "key": key,
                "cat": None, "cat_amt": 0, "income": 0, "expense": 0,
            }
        val = int(amount or 0)
        if role == "income":
            item["income"] += val
        else:
            item["expense"] += val
            expense_splits.append((tx_date, None if role == "fee" else cat_id, val))
            if role != "fee" and val > item["cat_amt"]:
                item["cat"], item["cat_amt"] = cat_id, val
    tx_rows = [
        TxRow(
            id=tx_id,
            date=v["date"],
            source=v["source"],
            label=v["label"],
            group_key=v["key"],
            category_id=v["cat"],
            category_name=cat_names.get(v["cat"], "Belum dikategorikan"),
            income=v["income"],
            expense=v["expense"],
        )
        for tx_id, v in acc.items()
    ]
    return tx_rows, expense_splits


def _bills_overview(bills: list[dict], today: date) -> dict:
    active = [b for b in bills if b.get("active")]
    fixed = installments = yearly_sinking = outstanding = 0
    payoffs = []
    for b in active:
        if b.get("remaining_installments") == 0:
            continue
        monthly = monthly_equivalent(int(b["amount"]), b.get("frequency", "monthly"))
        if b.get("kind") == "installment":
            installments += monthly
            rem = b.get("remaining_installments")
            if rem:
                outstanding += int(b["amount"]) * int(rem)
                occ = bill_occurrences([b], date.min, date.max)
                payoffs.append(
                    {
                        "bill_id": b["id"],
                        "name": b["name"],
                        "remaining_installments": rem,
                        "remaining_amount": int(b["amount"]) * int(rem),
                        "payoff_date": occ[-1]["date"] if occ else b["next_due_date"],
                    }
                )
        else:
            fixed += monthly
        if b.get("frequency") == "yearly":
            yearly_sinking += monthly
    payoffs.sort(key=lambda p: p["payoff_date"])
    upcoming = bill_occurrences(active, today, today + timedelta(days=30))
    return {
        "active_count": len(active),
        "monthly_total": fixed + installments,
        "monthly_fixed": fixed,
        "monthly_installments": installments,
        "yearly_sinking_monthly": yearly_sinking,
        "installment_outstanding": outstanding,
        "installment_payoffs": payoffs,
        "upcoming_30d": upcoming,
        "upcoming_30d_total": sum(o["amount"] for o in upcoming),
        "overdue_total": sum(o["amount"] for o in upcoming if o["overdue"]),
    }


def build_financial_health(db: Session, owner_id: str, *, today_date: date | None = None) -> dict:
    today = today_date or datetime.now(JAKARTA).date()
    start_day = get_settings(db, owner_id).get("monthly_start_day", 1)
    active_month = cycle_month_for_date(today, start_day)
    months = [shift_month_str(active_month, -(HISTORY_CYCLES - i)) for i in range(HISTORY_CYCLES + 1)]
    periods = [(m, *period_for_month(m, start_day)) for m in months]
    cur_m, cur_start, cur_end = periods[-1]

    accounts = list(rows(db, Account, owner_id))
    categories = list(rows(db, Category, owner_id))
    cats_map = {c.id: c for c in categories}
    cat_names = {c.id: c.name for c in categories}
    accounts_map = {a.id: a for a in accounts}

    txs, expense_splits = _load_transactions(db, owner_id, periods[0][1], min(cur_end, today), cat_names)
    spend_by_cycle: list[dict[str | None, int]] = [{} for _ in periods]
    for split_date, cat_id, amount in expense_splits:
        for idx, (_m, s, e) in enumerate(periods):
            if s <= split_date <= e:
                spend_by_cycle[idx][cat_id] = spend_by_cycle[idx].get(cat_id, 0) + amount
                break
    cycles = []
    for m, s, e in periods:
        in_cycle = [t for t in txs if s <= t.date <= e]
        cycles.append(
            {
                "month": m,
                "income": sum(t.income for t in in_cycle),
                "expense": sum(t.expense for t in in_cycle),
            }
        )
    complete = cycles[:-1]
    populated_idx = [i for i, c in enumerate(complete) if c["income"] > 0 or c["expense"] > 0]
    populated = [complete[i] for i in populated_idx]
    recent_idx = populated_idx[-3:]
    recent = [complete[i] for i in recent_idx]
    avg_income = sum(c["income"] for c in recent) // len(recent) if recent else 0
    avg_expense = sum(c["expense"] for c in recent) // len(recent) if recent else 0
    current = cycles[-1]

    bills = list_recurring_bills(
        db, owner_id, today_date=today, period_start=cur_start, period_end=cur_end, include_inactive=False,
        accounts_map=accounts_map, categories_map=cats_map,
    )
    bills_info = _bills_overview(bills, today)

    spent_by_cat = {cid: amt for cid, amt in spend_by_cycle[-1].items() if cid}
    budgets = list_budgets(
        db, owner_id, cur_start, cur_end, cats_map=cats_map, spent_by_cat=spent_by_cat, as_of=today
    )
    # Same rule as the month plan: a bill whose category sits inside a budgeted tree is paid from that budget.
    budget_lines = top_level_budgets(budgets)
    budget_flex = sum(int(b["amount"]) for b in budget_lines)
    budgeted_tree: set[str] = set()
    for b in budget_lines:
        budgeted_tree.add(b["category_id"])
        budgeted_tree.update(b.get("child_category_ids") or [])
    bills_fixed = bills_inst = bills_in_budget = 0
    for b in bills:
        if not b.get("active") or b.get("remaining_installments") == 0:
            continue
        monthly = monthly_equivalent(int(b["amount"]), b.get("frequency", "monthly"))
        if b.get("category_id") in budgeted_tree:
            bills_in_budget += monthly
        elif b.get("kind") == "installment":
            bills_inst += monthly
        else:
            bills_fixed += monthly

    goals = list_goals_with_reserves(db, owner_id, today, accounts_map=accounts_map)
    goals_monthly = sum(int(g.get("monthly_suggestion") or 0) for g in goals)

    # 1. Income coverage (planned income from the month plan wins, then actual vs 3-cycle average)
    expected = expected_income_for_cycle(db, owner_id, cur_start)
    if expected is not None:
        income_basis, income_planned = "expected", int(expected["amount"])
    elif current["income"] >= avg_income:
        income_basis, income_planned = ("actual" if current["income"] > 0 else "none"), current["income"]
    else:
        income_basis, income_planned = "average", avg_income
    commitments = bills_fixed + bills_inst + budget_flex + goals_monthly
    leftover = income_planned - commitments
    if income_planned <= 0:
        coverage_status = "no_income"
    elif leftover < 0:
        coverage_status = "deficit"
    elif leftover * 20 < income_planned:
        coverage_status = "tight"
    else:
        coverage_status = "covered"
    coverage = {
        "month": cur_m,
        "income_basis": income_basis,
        "income_actual": current["income"],
        "income_average": avg_income,
        "income_planned": income_planned,
        "income_expected_source": expected["source"] if expected else None,
        "bills_fixed": bills_fixed,
        "bills_installments": bills_inst,
        "bills_in_budget": bills_in_budget,
        "budgets_flexible": budget_flex,
        "goals_monthly": goals_monthly,
        "commitments_total": commitments,
        "leftover": leftover,
        "coverage_percent": round(100 * income_planned / commitments) if commitments > 0 else None,
        "status": coverage_status,
        "spent_so_far": current["expense"],
    }

    # 2. Health ratios (exact benchmarks; unknown when data is missing)
    accounts_data = list_accounts_with_stats(db, owner_id, today, preloaded_accounts=accounts)
    wealth = compute_wealth_overview(accounts_data)
    savings_base = [c for c in recent if c["income"] > 0]
    savings_num = sum(c["income"] - c["expense"] for c in savings_base) if savings_base else 0
    savings_den = sum(c["income"] for c in savings_base) if savings_base else 0
    saving_rate = round(100 * savings_num / savings_den) if savings_den > 0 else None
    debt_ratio = round(100 * bills_info["monthly_installments"] / income_planned) if income_planned > 0 else None
    fixed_ratio = round(100 * bills_info["monthly_total"] / income_planned) if income_planned > 0 else None
    # Needs / wants / savings over the last complete cycles (categories.nature, inherited from parents).
    natures = effective_natures(cats_map)
    split = nature_split(
        natures=natures,
        spend_cycles=[spend_by_cycle[i] for i in recent_idx],
        incomes=[complete[i]["income"] for i in recent_idx],
    )
    needs_avg = split["rows"][0]["monthly_average"] if split["classified"] else 0
    essential = needs_avg if needs_avg > 0 else avg_expense
    monthly_need = max(essential, bills_info["monthly_total"])
    buffer = max(0, wealth["liquid_balance"] - wealth["reserved_balance"])
    emergency_months = round(buffer / monthly_need, 1) if monthly_need > 0 else None
    ratios = [
        {
            "id": "saving_rate",
            "value": saving_rate,
            "unit": "percent",
            "target": "≥ 20%",
            "grade": _grade(saving_rate, 20, 10, higher_is_better=True),
            "breakdown": (
                {
                    "numerator": savings_num // len(savings_base),
                    "denominator": savings_den // len(savings_base),
                    "numerator_scope": "activity",
                    "denominator_scope": "activity",
                }
                if savings_base and savings_den > 0
                else None
            ),
        },
        {
            "id": "debt_ratio",
            "value": debt_ratio,
            "unit": "percent",
            "target": "≤ 30%",
            "grade": _grade(debt_ratio, 30, 40, higher_is_better=False),
            "breakdown": (
                {
                    "numerator": bills_info["monthly_installments"],
                    "denominator": income_planned,
                    "numerator_scope": "activity",
                    "denominator_scope": "activity",
                }
                if income_planned > 0
                else None
            ),
        },
        {
            "id": "fixed_cost_ratio",
            "value": fixed_ratio,
            "unit": "percent",
            "target": "≤ 50%",
            "grade": _grade(fixed_ratio, 50, 70, higher_is_better=False),
            "breakdown": (
                {
                    "numerator": bills_info["monthly_total"],
                    "denominator": income_planned,
                    "numerator_scope": "activity",
                    "denominator_scope": "activity",
                }
                if income_planned > 0
                else None
            ),
        },
        {
            "id": "emergency_fund",
            "value": emergency_months,
            "unit": "months",
            "target": "3–6 bulan",
            "grade": _grade(emergency_months, 6, 3, higher_is_better=True),
            "breakdown": (
                {
                    "numerator": buffer,
                    "denominator": monthly_need,
                    "numerator_scope": "balance",
                    "denominator_scope": "activity",
                }
                if monthly_need > 0
                else None
            ),
        },
    ]
    points = {"good": 25, "fair": 15, "poor": 5}
    graded = [r for r in ratios if r["grade"] in points]
    score = round(sum(points[r["grade"]] for r in graded) * 4 / len(graded)) if len(graded) >= 2 else None

    # 3. Goals progress & feasibility
    avg_net = max(0, avg_income - avg_expense)
    total_goals_monthly = sum(
        int(g.get("monthly_suggestion") or 0)
        for g in goals
        if int(g.get("remaining_target") or 0) > 0
    )
    goal_items = []
    for g in goals:
        remaining = int(g.get("remaining_target") or 0)
        target_date = g.get("target_date")
        if remaining == 0:
            status = "achieved"
        elif target_date and date.fromisoformat(str(target_date)) < today:
            status = "overdue"
        elif not target_date:
            status = "no_deadline"
        elif g.get("monthly_suggestion") and avg_net >= total_goals_monthly:
            status = "on_track"
        else:
            status = "behind"
        eta_months = -(-remaining // avg_net) if remaining > 0 and avg_net > 0 else None
        goal_items.append(
            {
                "id": g["id"], "name": g["name"], "target": g["target"], "reserved": g["reserved"],
                "percent": g["percent"], "remaining": remaining,
                "target_date": str(target_date) if target_date else None,
                "monthly_suggestion": g.get("monthly_suggestion"), "status": status, "eta_months": eta_months,
            }
        )

    # 4. 30-day cash forecast (liquid accounts only)
    history_start, history_end = periods[-4][1], periods[-2][2]
    history = [t for t in txs if history_start <= t.date <= history_end]
    full_days = max(1, (history_end - history_start).days + 1)
    if history:
        first_tx_date = min(t.date for t in history)
        days_hist = min(full_days, max(14, (history_end - first_tx_date).days + 1))
    else:
        days_hist = full_days
    discretionary = sum(t.expense for t in history if t.expense > 0 and t.source != "recurring")
    payday = payday_pattern(txs, periods[0][1], min(cur_end, today))
    forecast = cash_forecast(
        today=today,
        liquid_balance=wealth["liquid_balance"],
        avg_daily_spend=discretionary // days_hist if history else 0,
        bills_ahead=bill_occurrences(bills, today + timedelta(days=1), today + timedelta(days=30)),
        payday_day=payday["payday_day"],
        expected_income=avg_income,
        income_pending_this_cycle=current["income"] * 2 < avg_income,
        cycle_end=cur_end,
    )

    # 5. Behaviour patterns
    window_start = periods[-4][1]
    window = [t for t in txs if t.date >= window_start]
    current_txs = [t for t in txs if t.date >= cur_start]
    past_txs = [t for t in txs if t.date < cur_start]
    patterns = {
        "small_leaks": small_leaks(window, 4, window_start=window_start, window_end=min(cur_end, today)),
        "weekday": weekday_pattern(window, window_start, min(cur_end, today)),
        "payday": payday,
        "subscriptions": detect_subscriptions(txs, bills),
        "anomalies": detect_anomalies(past_txs, current_txs),
        "lifestyle_creep": lifestyle_creep(populated),
    }

    # 6. Category budgets & tree groups
    bills_by_cat: dict[str, tuple[int, int]] = {}
    for b in bills:
        if b.get("category_id"):
            paid, unpaid = bills_by_cat.get(b["category_id"], (0, 0))
            bills_by_cat[b["category_id"]] = (
                paid + int(b.get("paid_cycle_amount") or 0),
                unpaid + int(b.get("cycle_amount") or 0),
            )
    children_map = build_children_map(categories)
    history_starts = [periods[i][1] for i in recent_idx]
    budgets_info = budget_watch(
        budgets=budgets,
        history_spend=[spend_by_cycle[i] for i in recent_idx],
        history_amounts=history_budget_amounts(db, owner_id, budgets, history_starts),
        children_map=children_map,
        today=today,
        cycle_start=cur_start,
        cycle_end=cur_end,
        bills_by_cat=bills_by_cat,
    )
    groups = category_groups(
        cats_by_id=cats_map,
        current_spend=spend_by_cycle[-1],
        history_spend=[spend_by_cycle[i] for i in recent_idx],
        budgets=budgets,
    )

    days_total = max(1, (cur_end - cur_start).days + 1)
    days_elapsed = max(1, min(days_total, (today - cur_start).days + 1))
    days_remaining = max(0, (cur_end - today).days)
    if current["expense"] > 0:
        recurring_spent = sum(t.expense for t in current_txs if t.source == "recurring")
        discretionary_spent = max(0, current["expense"] - recurring_spent)
        projected_expense = (
            current["expense"]
            + (discretionary_spent // days_elapsed) * days_remaining
            + sum_unpaid_bills_cycle(bills)
        )
    else:
        projected_expense = 0

    return {
        "as_of": today.isoformat(),
        "month": cur_m,
        "cycle_start": cur_start.isoformat(),
        "cycle_end": cur_end.isoformat(),
        "history_cycles": len(populated),
        "score": score,
        "coverage": coverage,
        "ratios": ratios,
        "bills": bills_info,
        "goals": goal_items,
        "forecast": forecast,
        "patterns": patterns,
        "budgets": budgets_info,
        "category_groups": groups,
        "needs_wants": split,
        "insights": build_health_insights(
            coverage,
            ratios,
            bills_info,
            forecast,
            patterns,
            goal_items,
            budgets_info,
            split,
            today=today,
            category_groups=groups,
            cycle_start=cur_start,
            cycle_end=cur_end,
            projected_expense=projected_expense,
        ),
    }


_SHORT_MONTHS_ID = ("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")


def _rp(value: int) -> str:
    return "Rp " + f"{abs(int(value)):,}".replace(",", ".")


def _fmt_id_date(value: str | date, *, today: date) -> str:
    d = value if isinstance(value, date) else date.fromisoformat(str(value))
    label = f"{d.day} {_SHORT_MONTHS_ID[d.month - 1]}"
    return f"{label} {d.year}" if d.year != today.year else label


def build_health_insights(
    coverage,
    ratios,
    bills_info,
    forecast,
    patterns,
    goals,
    budgets,
    split,
    *,
    today: date | None = None,
    category_groups: list[dict] | None = None,
    cycle_start: date | None = None,
    cycle_end: date | None = None,
    projected_expense: int | None = None,
) -> list[dict]:
    """Rank short, supportive (guilt-free) messages by severity: action > warning > info > positive."""
    ref_today = today or datetime.now(JAKARTA).date()
    out: list[dict] = []
    if coverage["status"] == "deficit":
        out.append({"id": "coverage-deficit", "severity": "action",
                    "title": f"Rencana bulan ini kurang {_rp(-coverage['leftover'])} dari pemasukan",
                    "detail": "Tagihan, anggaran, dan setoran target melebihi pemasukan. Coba kecilkan anggaran atau tunda target.",
                    "action_page": "budgets", "action_label": "Atur Anggaran"})
    elif coverage["status"] == "tight":
        out.append({"id": "coverage-tight", "severity": "warning",
                    "title": f"Pemasukan pas-pasan: sisa {_rp(coverage['leftover'])}",
                    "detail": "Hampir semua pemasukan sudah terpakai rencana. Sisakan ruang untuk hal tak terduga.",
                    "action_page": "budgets", "action_label": "Cek Anggaran"})
    elif coverage["status"] == "covered":
        out.append({"id": "coverage-ok", "severity": "positive",
                    "title": f"Pemasukan menutup semua rencana, sisa {_rp(coverage['leftover'])}",
                    "detail": "Sisa ini bisa dialokasikan ke target tabungan atau dana darurat.",
                    "action_page": "savings", "action_label": "Ke Tabungan"})
    if forecast["first_negative_date"]:
        neg_date = _fmt_id_date(forecast["first_negative_date"], today=ref_today)
        out.append({"id": "forecast-negative", "severity": "action",
                    "title": f"Saldo kas diperkirakan minus pada {neg_date}",
                    "detail": "Berdasarkan laju belanja rata-rata dan tagihan terjadwal 30 hari ke depan.",
                    "action_page": "bills", "action_label": "Cek Tagihan"})
    if bills_info["overdue_total"] > 0:
        out.append({"id": "bills-overdue", "severity": "action",
                    "title": f"Ada tagihan terlewat {_rp(bills_info['overdue_total'])}",
                    "detail": "Bayar atau tandai lewati agar proyeksi tetap akurat.",
                    "action_page": "bills", "action_label": "Bayar / Cek"})
    over = [b for b in budgets if b["state"] == "over" and not b["covered_by_parent"]]
    if over:
        out.append({"id": "budget-over", "severity": "warning",
                    "title": f"{len(over)} anggaran sudah terlewati",
                    "detail": ", ".join(f"{b['category_name']} (+{_rp(-b['remaining'])})" for b in over[:3]),
                    "action_page": "budgets", "action_label": "Atur / Geser Pos"})
    soon = [b for b in budgets if b["state"] == "will_overrun" and not b["covered_by_parent"]]
    if soon:
        first = soon[0]
        overrun_label = _fmt_id_date(first["overrun_date"], today=ref_today) if first.get("overrun_date") else ""
        out.append({"id": "budget-overrun-soon", "severity": "warning",
                    "title": f"Anggaran {first['category_name']} diperkirakan habis {overrun_label}",
                    "detail": f"Sisa {_rp(first['remaining'])}. Batasi sekitar {_rp(first['daily_allowance'])}/hari agar cukup sampai akhir siklus."
                    + (f" {len(soon) - 1} anggaran lain juga berisiko." if len(soon) > 1 else ""),
                    "action_page": "budgets", "action_label": "Cek Anggaran"})
    repeat = [b for b in budgets if b["history_cycles"] >= 2 and b["history_over_count"] >= 2]
    if repeat:
        b = repeat[0]
        out.append({"id": "budget-repeat-over", "severity": "info",
                    "title": f"{b['category_name']} terlewati {b['history_over_count']} dari {b['history_cycles']} siklus terakhir",
                    "detail": f"Rata-rata terpakai {_rp(b['history_avg_spent'] or 0)} vs anggaran {_rp(b['amount'])}. Mungkin anggarannya perlu disesuaikan.",
                    "action_page": "budgets", "action_label": "Sesuaikan"})
    want = split["rows"][1]
    if split["classified"] and want["status"] == "poor":
        out.append({"id": "wants-high", "severity": "info",
                    "title": f"Belanja keinginan {want['percent']}% dari pemasukan",
                    "detail": "Patokan 50/30/20 menyarankan maksimal 30%.",
                    "action_page": "categories", "action_label": "Cek Kategori"})
    by_id = {r["id"]: r for r in ratios}
    if by_id["debt_ratio"]["grade"] == "poor":
        out.append({"id": "debt-high", "severity": "warning",
                    "title": f"Cicilan memakan {by_id['debt_ratio']['value']}% pemasukan",
                    "detail": "Batas aman yang umum dipakai adalah 30%. Hindari cicilan baru dulu.",
                    "action_page": "bills", "action_label": "Lihat Cicilan"})
    if by_id["emergency_fund"]["grade"] == "poor":
        out.append({"id": "emergency-low", "severity": "warning",
                    "title": f"Dana darurat baru cukup {by_id['emergency_fund']['value']} bulan",
                    "detail": "Idealnya 3–6 bulan pengeluaran. Pertimbangkan target khusus dana darurat.",
                    "action_page": "savings", "action_label": "Buat Target"})
    creep = patterns["lifestyle_creep"]
    if creep.get("creeping"):
        out.append({"id": "lifestyle-creep", "severity": "warning",
                    "title": f"Pengeluaran naik {creep['expense_growth_percent']}% dalam 3 bulan terakhir",
                    "detail": "Kenaikannya lebih cepat dari pemasukan. Cek kategori yang paling bertambah."})
    behind = [g for g in goals if g["status"] in ("behind", "overdue")]
    if behind:
        out.append({"id": "goals-behind", "severity": "warning",
                    "title": f"{len(behind)} target tabungan tertinggal dari jadwal",
                    "detail": ", ".join(g["name"] for g in behind[:3]),
                    "action_page": "savings", "action_label": "Ke Tabungan"})
    leaks = patterns["small_leaks"]
    if leaks["share_percent"] >= 15 and leaks["count"] >= 10:
        out.append({"id": "small-leaks", "severity": "info",
                    "title": f"Belanja kecil ≤ {_rp(leaks['threshold'])} mencapai {_rp(leaks['monthly_average'])}/bulan",
                    "detail": f"{leaks['count']} transaksi, {leaks['share_percent']}% dari total belanja 4 siklus terakhir."})
    if patterns["subscriptions"]:
        subs = patterns["subscriptions"]
        out.append({"id": "subscriptions", "severity": "info",
                    "title": f"{len(subs)} pengeluaran rutin belum dicatat sebagai tagihan",
                    "detail": ", ".join(s["name"] for s in subs[:3]) + ". Jadikan tagihan agar masuk perhitungan.",
                    "action_page": "bills", "action_label": "Catat di Tagihan"})
    payday = patterns["payday"]
    if payday["spike_ratio"] and payday["spike_ratio"] >= 1.5:
        out.append({"id": "payday-spike", "severity": "info",
                    "title": f"Belanja 7 hari setelah gajian {payday['spike_ratio']}x minggu biasa",
                    "detail": "Pola umum setelah gajian. Sisihkan tabungan di hari gajian supaya aman."})
    income_planned = int(coverage.get("income_planned") or 0)
    proj_exp = projected_expense
    if proj_exp is None and cycle_start is not None and cycle_end is not None:
        spent_so_far = int(coverage.get("spent_so_far") or 0)
        if spent_so_far > 0:
            days_total = max(1, (cycle_end - cycle_start).days + 1)
            days_elapsed = max(1, min(days_total, (ref_today - cycle_start).days + 1))
            proj_exp = spent_so_far * days_total // days_elapsed
    if income_planned > 0 and proj_exp is not None and proj_exp > income_planned:
        out.append({"id": "projected-over-income", "severity": "warning",
                    "title": f"Proyeksi belanja siklus ini melebihi pemasukan {_rp(proj_exp - income_planned)}",
                    "detail": f"Dengan laju saat ini, belanja diperkirakan mencapai {_rp(proj_exp)} dari rencana pemasukan {_rp(income_planned)}.",
                    "action_page": "budgets", "action_label": "Cek Anggaran"})
    days_elapsed_cycle = (ref_today - cycle_start).days + 1 if cycle_start is not None else ref_today.day
    if int(coverage.get("income_actual") or 0) == 0 and days_elapsed_cycle > 10:
        out.append({"id": "no-income-yet", "severity": "info",
                    "title": "Belum ada pemasukan tercatat di siklus ini",
                    "detail": f"Sudah hari ke-{days_elapsed_cycle} siklus berjalan. Catat pemasukan jika sudah masuk agar rasio dan proyeksi akurat.",
                    "action_page": "transactions", "action_label": "Catat Pemasukan"})
    has_emergency_goal = any(
        g.get("status") != "achieved" and "darurat" in str(g.get("name") or "").lower()
        for g in goals
    )
    if by_id["emergency_fund"]["grade"] in ("poor", "fair") and not has_emergency_goal:
        out.append({"id": "emergency-no-goal", "severity": "info",
                    "title": "Belum ada target khusus dana darurat",
                    "detail": "Buat target dana darurat di Tabungan agar penyisihan bulanan lebih terukur.",
                    "action_page": "savings", "action_label": "Buat Target"})
    if by_id["saving_rate"]["grade"] == "good":
        out.append({"id": "saving-rate-good", "severity": "positive",
                    "title": f"Rasio tabungan sehat ({by_id['saving_rate']['value']}%)",
                    "detail": "Rata-rata tabungan 3 siklus terakhir sudah memenuhi target minimal 20% pemasukan.",
                    "action_page": "savings", "action_label": "Ke Tabungan"})
    rising = [
        g for g in (category_groups or [])
        if int(g.get("avg_spent") or 0) > 0
        and int(g.get("spent") or 0) * 10 >= int(g["avg_spent"]) * 13
        and int(g.get("spent") or 0) - int(g["avg_spent"]) >= 100_000
    ]
    if rising:
        rising.sort(key=lambda g: -(int(g["spent"]) - int(g["avg_spent"])))
        top = rising[0]
        diff = int(top["spent"]) - int(top["avg_spent"])
        pct = round(100 * diff / int(top["avg_spent"]))
        extra = f" {len(rising) - 1} kategori lain juga meningkat." if len(rising) > 1 else ""
        out.append({"id": "category-rising", "severity": "info",
                    "title": f"Belanja {top['name']} naik {pct}% dari rata-rata",
                    "detail": f"Sudah {_rp(top['spent'])} vs rata-rata {_rp(top['avg_spent'])} (+{_rp(diff)}).{extra}",
                    "action_page": "transactions", "action_label": "Cek Transaksi"})
    order = {"action": 0, "warning": 1, "info": 2, "positive": 3}
    out.sort(key=lambda item: order[item["severity"]])
    capped: list[dict] = []
    positive_count = 0
    for item in out:
        if item["severity"] == "positive":
            if positive_count >= 2:
                continue
            positive_count += 1
        capped.append(item)
        if len(capped) >= 8:
            break
    return capped
