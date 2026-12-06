"""Financial-health analytics: income coverage, health ratios, bills overview, goals, 30-day cash forecast and
behavioural patterns. Read-only, zero locks, bounded number of SQL queries (no N+1)."""
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..models import Account, Category, Merchant, Split, Transaction
from .accounts import list_accounts_with_stats
from .bills import list_recurring_bills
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
from .summary import compute_wealth_overview, list_budgets

HISTORY_CYCLES = 6
MONTHLY_FACTOR = {"monthly": (1, 1), "weekly": (52, 12), "yearly": (1, 12)}


def _monthly_equivalent(amount: int, frequency: str) -> int:
    num, den = MONTHLY_FACTOR.get(frequency, (1, 1))
    return (amount * num + den - 1) // den


def _grade(value: float | None, good: float, fair: float, *, higher_is_better: bool) -> str:
    if value is None:
        return "unknown"
    if higher_is_better:
        return "good" if value >= good else ("fair" if value >= fair else "poor")
    return "good" if value <= good else ("fair" if value <= fair else "poor")


def _load_transactions(
    db: Session, owner_id: str, start: date, end: date, cat_names: dict[str, str]
) -> list[TxRow]:
    """Collapse splits into one row per transaction (1 SQL query + 1 for merchant names)."""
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
            if role != "fee" and val > item["cat_amt"]:
                item["cat"], item["cat_amt"] = cat_id, val
    return [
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


def _bills_overview(bills: list[dict], today: date) -> dict:
    active = [b for b in bills if b.get("active")]
    fixed = installments = yearly_sinking = outstanding = 0
    payoffs = []
    for b in active:
        monthly = _monthly_equivalent(int(b["amount"]), b.get("frequency", "monthly"))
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


def _effective_budget(budgets: list[dict], bill_monthly_by_cat: dict[str, int]) -> int:
    """Total flexible budget: skip child budgets covered by a budgeted parent and net out bills in the same category."""
    budgeted = {b["category_id"] for b in budgets}
    total = 0
    for b in budgets:
        if b.get("parent_id") and b["parent_id"] in budgeted:
            continue
        overlap = bill_monthly_by_cat.get(b["category_id"], 0)
        total += max(0, int(b["amount"]) - overlap)
    return total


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

    txs = _load_transactions(db, owner_id, periods[0][1], min(cur_end, today), cat_names)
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
    populated = [c for c in complete if c["income"] > 0 or c["expense"] > 0]
    recent = populated[-3:]
    avg_income = sum(c["income"] for c in recent) // len(recent) if recent else 0
    avg_expense = sum(c["expense"] for c in recent) // len(recent) if recent else 0
    current = cycles[-1]

    bills = list_recurring_bills(
        db, owner_id, today_date=today, period_end=cur_end, include_inactive=False,
        accounts_map=accounts_map, categories_map=cats_map,
    )
    bills_info = _bills_overview(bills, today)
    bill_monthly_by_cat: dict[str, int] = {}
    for b in bills:
        if b.get("category_id"):
            bill_monthly_by_cat[b["category_id"]] = bill_monthly_by_cat.get(b["category_id"], 0) + _monthly_equivalent(
                int(b["amount"]), b.get("frequency", "monthly")
            )

    spent_by_cat: dict[str, int] = {}
    for t in txs:
        if cur_start <= t.date <= cur_end and t.category_id and t.expense:
            spent_by_cat[t.category_id] = spent_by_cat.get(t.category_id, 0) + t.expense
    budgets = list_budgets(db, owner_id, cur_start, cur_end, cats_map=cats_map, spent_by_cat=spent_by_cat)
    budget_flex = _effective_budget(budgets, bill_monthly_by_cat)

    goals = list_goals_with_reserves(db, owner_id, today, accounts_map=accounts_map)
    goals_monthly = sum(int(g.get("monthly_suggestion") or 0) for g in goals)

    # 1. Income coverage
    if current["income"] >= avg_income:
        income_basis, income_planned = ("actual" if current["income"] > 0 else "none"), current["income"]
    else:
        income_basis, income_planned = "average", avg_income
    commitments = bills_info["monthly_total"] + budget_flex + goals_monthly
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
        "bills_fixed": bills_info["monthly_fixed"],
        "bills_installments": bills_info["monthly_installments"],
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
    saving_rate = (
        round(100 * sum(c["income"] - c["expense"] for c in savings_base) / sum(c["income"] for c in savings_base))
        if savings_base else None
    )
    debt_ratio = round(100 * bills_info["monthly_installments"] / income_planned) if income_planned > 0 else None
    fixed_ratio = round(100 * bills_info["monthly_total"] / income_planned) if income_planned > 0 else None
    monthly_need = max(avg_expense, bills_info["monthly_total"])
    buffer = max(0, wealth["liquid_balance"] - wealth["reserved_balance"])
    emergency_months = round(buffer / monthly_need, 1) if monthly_need > 0 else None
    ratios = [
        {"id": "saving_rate", "value": saving_rate, "unit": "percent", "target": "≥ 20%",
         "grade": _grade(saving_rate, 20, 10, higher_is_better=True)},
        {"id": "debt_ratio", "value": debt_ratio, "unit": "percent", "target": "≤ 30%",
         "grade": _grade(debt_ratio, 30, 40, higher_is_better=False)},
        {"id": "fixed_cost_ratio", "value": fixed_ratio, "unit": "percent", "target": "≤ 50%",
         "grade": _grade(fixed_ratio, 50, 70, higher_is_better=False)},
        {"id": "emergency_fund", "value": emergency_months, "unit": "months", "target": "3–6 bulan",
         "grade": _grade(emergency_months, 6, 3, higher_is_better=True)},
    ]
    points = {"good": 25, "fair": 15, "poor": 5}
    graded = [r for r in ratios if r["grade"] in points]
    score = round(sum(points[r["grade"]] for r in graded) * 4 / len(graded)) if graded else None

    # 3. Goals progress & feasibility
    avg_net = max(0, avg_income - avg_expense)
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
        elif g.get("monthly_suggestion") and avg_net >= int(g["monthly_suggestion"]):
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
    days_hist = max(1, (history_end - history_start).days + 1)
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
        "small_leaks": small_leaks(window, 4),
        "weekday": weekday_pattern(window, window_start, min(cur_end, today)),
        "payday": payday,
        "subscriptions": detect_subscriptions(txs, bills),
        "anomalies": detect_anomalies(past_txs, current_txs),
        "lifestyle_creep": lifestyle_creep(populated),
    }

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
        "insights": build_health_insights(coverage, ratios, bills_info, forecast, patterns, goal_items),
    }


def _rp(value: int) -> str:
    return "Rp " + f"{abs(int(value)):,}".replace(",", ".")


def build_health_insights(coverage, ratios, bills_info, forecast, patterns, goals) -> list[dict]:
    """Rank short, supportive (guilt-free) messages by severity: action > warning > info > positive."""
    out: list[dict] = []
    if coverage["status"] == "deficit":
        out.append({"id": "coverage-deficit", "severity": "action",
                    "title": f"Rencana bulan ini kurang {_rp(-coverage['leftover'])} dari pemasukan",
                    "detail": "Tagihan, anggaran, dan setoran target melebihi pemasukan. Coba kecilkan anggaran atau tunda target."})
    elif coverage["status"] == "tight":
        out.append({"id": "coverage-tight", "severity": "warning",
                    "title": f"Pemasukan pas-pasan: sisa {_rp(coverage['leftover'])}",
                    "detail": "Hampir semua pemasukan sudah terpakai rencana. Sisakan ruang untuk hal tak terduga."})
    elif coverage["status"] == "covered":
        out.append({"id": "coverage-ok", "severity": "positive",
                    "title": f"Pemasukan menutup semua rencana, sisa {_rp(coverage['leftover'])}",
                    "detail": "Sisa ini bisa dialokasikan ke target tabungan atau dana darurat."})
    if forecast["first_negative_date"]:
        out.append({"id": "forecast-negative", "severity": "action",
                    "title": f"Saldo kas diperkirakan minus pada {forecast['first_negative_date']}",
                    "detail": "Berdasarkan laju belanja rata-rata dan tagihan terjadwal 30 hari ke depan."})
    if bills_info["overdue_total"] > 0:
        out.append({"id": "bills-overdue", "severity": "action",
                    "title": f"Ada tagihan terlewat {_rp(bills_info['overdue_total'])}",
                    "detail": "Bayar atau tandai lewati agar proyeksi tetap akurat."})
    by_id = {r["id"]: r for r in ratios}
    if by_id["debt_ratio"]["grade"] == "poor":
        out.append({"id": "debt-high", "severity": "warning",
                    "title": f"Cicilan memakan {by_id['debt_ratio']['value']}% pemasukan",
                    "detail": "Batas aman yang umum dipakai adalah 30%. Hindari cicilan baru dulu."})
    if by_id["emergency_fund"]["grade"] == "poor":
        out.append({"id": "emergency-low", "severity": "warning",
                    "title": f"Dana darurat baru cukup {by_id['emergency_fund']['value']} bulan",
                    "detail": "Idealnya 3–6 bulan pengeluaran. Pertimbangkan target khusus dana darurat."})
    creep = patterns["lifestyle_creep"]
    if creep.get("creeping"):
        out.append({"id": "lifestyle-creep", "severity": "warning",
                    "title": f"Pengeluaran naik {creep['expense_growth_percent']}% dalam 3 bulan terakhir",
                    "detail": "Kenaikannya lebih cepat dari pemasukan. Cek kategori yang paling bertambah."})
    behind = [g for g in goals if g["status"] in ("behind", "overdue")]
    if behind:
        out.append({"id": "goals-behind", "severity": "warning",
                    "title": f"{len(behind)} target tabungan tertinggal dari jadwal",
                    "detail": ", ".join(g["name"] for g in behind[:3])})
    leaks = patterns["small_leaks"]
    if leaks["share_percent"] >= 15 and leaks["count"] >= 10:
        out.append({"id": "small-leaks", "severity": "info",
                    "title": f"Belanja kecil ≤ {_rp(leaks['threshold'])} mencapai {_rp(leaks['monthly_average'])}/bulan",
                    "detail": f"{leaks['count']} transaksi, {leaks['share_percent']}% dari total belanja 4 siklus terakhir."})
    if patterns["subscriptions"]:
        subs = patterns["subscriptions"]
        out.append({"id": "subscriptions", "severity": "info",
                    "title": f"{len(subs)} pengeluaran rutin belum dicatat sebagai tagihan",
                    "detail": ", ".join(s["name"] for s in subs[:3]) + ". Jadikan tagihan agar masuk perhitungan."})
    payday = patterns["payday"]
    if payday["spike_ratio"] and payday["spike_ratio"] >= 1.5:
        out.append({"id": "payday-spike", "severity": "info",
                    "title": f"Belanja 7 hari setelah gajian {payday['spike_ratio']}x minggu biasa",
                    "detail": "Pola umum setelah gajian. Sisihkan tabungan di hari gajian supaya aman."})
    order = {"action": 0, "warning": 1, "info": 2, "positive": 3}
    out.sort(key=lambda item: order[item["severity"]])
    return out
