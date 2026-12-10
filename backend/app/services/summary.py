"""Budgets and read-only financial summary powered by SQL aggregation (no advisory locks, no N+1)."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..models import Account, Category, Evidence, Split, Transaction
from .accounts import ASSET_ACCOUNT_KINDS, list_accounts_with_stats
from .budgets import (  # noqa: F401 - re-exported for backward-compatible imports
    compute_unbudgeted_categories,
    delete_budget,
    list_budgets,
    spent_by_category as _spent_by_category,
    top_level_budgets,
    transfer_budget,
    upsert_budget,
)
from .bills import (
    list_due_bills_for_insights,
    list_recurring_bills,
    sum_unpaid_bills_cycle,
    sum_unpaid_bills_in_budget,
)
from .calculations import cycle
from .common import rows
from .settings import get_settings
from .transactions import serialize_transactions, transactions


def _fmt_rp(amount: int) -> str:
    prefix = "−Rp" if amount < 0 else "Rp"
    return prefix + f"{abs(amount):,}".replace(",", ".")


def compute_wealth_overview(accounts_data: list[dict], *, unpaid_bills_cycle: int = 0) -> dict:
    """Compute canonical liquid, reserved, free liquid, asset (mark-to-market), and net worth totals in exact IDR."""
    liquid_balance = 0
    reserved_balance = 0
    asset_balance = 0
    asset_cost_basis = 0
    unconfigured_accounts = 0
    for acc in accounts_data:
        kind = str(acc.get("kind") or "wallet").lower()
        bal = acc.get("balance")
        if kind in ASSET_ACCOUNT_KINDS:
            mv = acc.get("market_value")
            effective = mv if mv is not None else bal
            if effective is None:
                unconfigured_accounts += 1
                continue
            asset_balance += int(effective)
            asset_cost_basis += int(bal) if bal is not None else int(effective)
        else:
            if bal is None:
                unconfigured_accounts += 1
                continue
            liquid_balance += int(bal)
            reserved_balance += max(0, int(acc.get("reserved") or 0))
    unpaid = max(0, int(unpaid_bills_cycle))
    free_liquid_balance = max(0, liquid_balance - reserved_balance - unpaid)
    return {
        "liquid_balance": liquid_balance,
        "reserved_balance": reserved_balance,
        "unpaid_bills_cycle": unpaid,
        "free_liquid_balance": free_liquid_balance,
        "asset_balance": asset_balance,
        "asset_cost_basis": asset_cost_basis,
        "unrealized_gain": asset_balance - asset_cost_basis,
        "net_worth": liquid_balance + asset_balance,
        "unconfigured_accounts": unconfigured_accounts,
    }


def compute_smart_insights(
    *,
    reviews_count: int,
    budget_alerts: list[dict],
    pacing: dict,
    category_deltas: list[dict],
    wealth_overview: dict,
    income: int,
    expense: int,
    due_bills: list[dict] = (),
) -> list[dict]:
    """Build up to 3 calm, prioritized, backend-computed insights for Dashboard & Wawasan."""
    insights: list[dict] = []

    if reviews_count > 0:
        insights.append(
            {
                "id": "pending-reviews",
                "severity": "action",
                "title": (
                    "1 draf transaksi menunggu konfirmasi"
                    if reviews_count == 1
                    else f"{reviews_count} draf transaksi menunggu konfirmasi"
                ),
                "detail": "Tinjau atau simpan langsung agar saldo & anggaran tetap mutakhir.",
                "action_page": "transactions",
                "action_tab": "reviews",
                "action_label": "Tinjau sekarang",
            }
        )

    if due_bills:
        overdue = [b for b in due_bills if b.get("status") == "overdue"]
        total_due = sum(int(b.get("amount") or 0) for b in due_bills)

        def _due_tag(b: dict) -> str:
            d = int(b.get("days_until_due") or 0)
            if d < 0:
                return f"terlewat {abs(d)} hr"
            if d == 0:
                return "hari ini"
            if d == 1:
                return "besok"
            return f"H-{d}"

        detail_bits = " · ".join(f"{b['name']} ({_due_tag(b)})" for b in due_bills[:2])
        if overdue:
            insights.append(
                {
                    "id": "due-bills",
                    "severity": "action",
                    "title": (
                        f"1 tagihan melewati jatuh tempo ({_fmt_rp(total_due)})"
                        if len(due_bills) == 1
                        else f"{len(due_bills)} tagihan jatuh tempo / terlewat ({_fmt_rp(total_due)})"
                    ),
                    "detail": detail_bits,
                    "action_page": "budgets",
                    "action_tab": "bills",
                    "action_label": "Bayar / Cek",
                }
            )
        else:
            insights.append(
                {
                    "id": "due-bills",
                    "severity": "warning",
                    "title": (
                        f"1 tagihan segera jatuh tempo ({_fmt_rp(total_due)})"
                        if len(due_bills) == 1
                        else f"{len(due_bills)} tagihan segera jatuh tempo ({_fmt_rp(total_due)})"
                    ),
                    "detail": detail_bits,
                    "action_page": "budgets",
                    "action_tab": "bills",
                    "action_label": "Bayar / Cek",
                }
            )

    if budget_alerts:
        over = [b for b in budget_alerts if b["status"] == "over"]
        top_names = " · ".join(f"{b['category_name']} ({b['percent']}%)" for b in budget_alerts[:2])
        if over:
            insights.append(
                {
                    "id": "budget-over",
                    "severity": "warning",
                    "title": f"{len(over)} pos anggaran sudah melampaui target siklus",
                    "detail": f"{top_names} — ingin tinjau transaksi atau geser dana dari pos lain?",
                    "action_page": "budgets",
                    "action_tab": "budgets",
                    "action_label": "Atur / Geser Pos",
                }
            )
        else:
            insights.append(
                {
                    "id": "budget-warning",
                    "severity": "warning",
                    "title": f"{len(budget_alerts)} pos anggaran mendekati batas (≥80%)",
                    "detail": f"{top_names} — cek sisa aman atau sesuaikan alokasi bila perlu.",
                    "action_page": "budgets",
                    "action_tab": "budgets",
                    "action_label": "Cek Perencanaan",
                }
            )

    if category_deltas:
        top_delta = next(
            (d for d in category_deltas if d["previous"] > 0 and abs(d["delta"]) >= 50_000 and abs(d["percent_change"]) >= 15),
            None,
        )
        if top_delta:
            if top_delta["delta"] > 0:
                insights.append(
                    {
                        "id": f"delta-up-{top_delta['name']}",
                        "severity": "warning",
                        "title": f"Pos {top_delta['name']} naik {top_delta['percent_change']}% (+{_fmt_rp(top_delta['delta'])})",
                        "detail": f"Siklus lalu {_fmt_rp(top_delta['previous'])} → sekarang {_fmt_rp(top_delta['current'])}. Ingin tinjau rinciannya?",
                        "action_page": "stats",
                        "action_tab": "cycle",
                        "action_label": "Lihat Wawasan",
                    }
                )
            else:
                insights.append(
                    {
                        "id": f"delta-down-{top_delta['name']}",
                        "severity": "positive",
                        "title": f"Pos {top_delta['name']} lebih hemat {abs(top_delta['percent_change'])}% (−{_fmt_rp(abs(top_delta['delta']))})",
                        "detail": f"Turun dari {_fmt_rp(top_delta['previous'])} di siklus sebelumnya.",
                        "action_page": "stats",
                        "action_tab": "cycle",
                        "action_label": "Lihat Wawasan",
                    }
                )

    if len(insights) < 3:
        status = pacing.get("pacing_status")
        if status == "on_track" and pacing.get("total_budget", 0) > 0:
            insights.append(
                {
                    "id": "pacing-on-track",
                    "severity": "positive",
                    "title": f"Ritme belanja sesuai jalur ({pacing['budget_spent_percent']}% anggaran di {pacing['elapsed_percent']}% siklus)",
                    "detail": f"Sisa aman {_fmt_rp(pacing['safe_daily_allowance'])}/hari untuk {pacing['days_remaining']} hari tersisa.",
                    "action_page": "budgets",
                    "action_tab": "budgets",
                    "action_label": "Detail",
                }
            )
        elif status == "ahead":
            insights.append(
                {
                    "id": "pacing-ahead",
                    "severity": "warning",
                    "title": f"Ritme belanja sedikit lebih cepat ({pacing['budget_spent_percent']}% anggaran di {pacing['elapsed_percent']}% waktu)",
                    "detail": f"Sisa aman {_fmt_rp(pacing['safe_daily_allowance'])}/hari untuk {pacing['days_remaining']} hari tersisa — bisa sesuaikan pos kapan saja.",
                    "action_page": "budgets",
                    "action_tab": "budgets",
                    "action_label": "Perencanaan",
                }
            )
        elif income > 0 and expense <= income:
            save_pct = round(100 * (income - expense) / income)
            insights.append(
                {
                    "id": "saving-rate",
                    "severity": "positive",
                    "title": f"Rasio tabungan siklus ini {save_pct}%",
                    "detail": f"Arus kas bersih +{_fmt_rp(income - expense)} · Uang bebas siap pakai {_fmt_rp(wealth_overview['free_liquid_balance'])}.",
                    "action_page": "stats",
                    "action_tab": "cycle",
                    "action_label": "Wawasan",
                }
            )
        elif wealth_overview.get("unconfigured_accounts", 0) > 0:
            insights.append(
                {
                    "id": "unconfigured-accounts",
                    "severity": "info",
                    "title": f"{wealth_overview['unconfigured_accounts']} dompet belum memiliki saldo awal",
                    "detail": "Atur saldo awal agar perhitungan total kas likuid & uang bebas akurat.",
                    "action_page": "masters",
                    "action_tab": "wallets",
                    "action_label": "Atur Dompet",
                }
            )

    return insights[:3]


def _period_totals_and_categories(
    db: Session,
    owner_id: str,
    start: date,
    end: date,
    category_names: dict[str, str],
    *,
    same_period_days: int | None = None,
) -> tuple[dict, dict[str, int]]:
    agg = db.execute(
        select(Transaction.date, Split.role, Split.category_id, func.coalesce(func.sum(Split.amount), 0))
        .join(Transaction, Transaction.id == Split.transaction_id)
        .where(Split.owner_id == owner_id, Transaction.owner_id == owner_id, Transaction.date.between(start, end))
        .group_by(Transaction.date, Split.role, Split.category_id)
    ).all()
    inc = exp = 0
    inc_same = exp_same = 0
    span_days = max(1, (end - start).days + 1)
    cutoff_days = span_days if same_period_days is None else max(0, min(same_period_days, span_days))
    daily_expense = [0] * span_days
    cat_totals: dict[str, int] = defaultdict(int)
    by_category_id: dict[str, int] = defaultdict(int)
    by_category_id_same_period: dict[str, int] = defaultdict(int)
    income_by_category_id: dict[str, int] = defaultdict(int)
    for tx_date, role, category_id, total in agg:
        val = int(total)
        day_idx = (tx_date - start).days
        in_same_period = 0 <= day_idx < cutoff_days
        if role == "income":
            inc += val
            if in_same_period:
                inc_same += val
            income_by_category_id[category_id or "__none"] += val
        else:
            exp += val
            if 0 <= day_idx < span_days:
                daily_expense[day_idx] += val
            name = "Biaya admin" if role == "fee" else category_names.get(category_id, "Belum dikategorikan")
            cat_totals[name] += val
            key = "__fee" if role == "fee" else (category_id or "__none")
            by_category_id[key] += val
            if in_same_period:
                exp_same += val
                by_category_id_same_period[key] += val
    return {
        "start": start,
        "end": end,
        "income": inc,
        "expense": exp,
        "net": inc - exp,
        "income_same_period": inc_same,
        "expense_same_period": exp_same,
        "daily_expense": daily_expense,
        "by_category_id": dict(by_category_id),
        "by_category_id_same_period": dict(by_category_id_same_period),
        "income_by_category_id": dict(income_by_category_id),
    }, cat_totals


def compute_cycle_pacing(
    start: date,
    end: date,
    *,
    budgets: list[dict],
    income: int,
    expense: int,
    unpaid_bills_cycle: int = 0,
    unpaid_bills_in_budget: int | None = None,
    as_of: date | None = None,
) -> dict:
    """Compute cycle pacing metrics and safe daily spending allowance.

    Budget basis: category budgets are a separate pot from bills (see the month plan), so only unpaid bills
    whose category sits inside a budgeted tree are reserved from the remaining budget; other bills are
    already set aside in the plan and must not be subtracted twice. Income basis: every unpaid bill is
    reserved. ``unpaid_bills_in_budget=None`` keeps the old behaviour (all unpaid bills) for callers that
    cannot tell which bills are budgeted.
    """
    today_date = as_of or datetime.now(JAKARTA).date()
    days_total = max(1, (end - start).days + 1)
    if today_date < start:
        days_elapsed = 0
        days_remaining = days_total
    elif today_date > end:
        days_elapsed = days_total
        days_remaining = 0
    else:
        days_elapsed = (today_date - start).days + 1
        days_remaining = (end - today_date).days + 1

    elapsed_percent = round(100 * days_elapsed / days_total)
    # Deduplicate budgets nested under a budgeted ancestor (ancestor spent rolls up descendants) and skip paused ones.
    effective_budgets = top_level_budgets(budgets)
    total_budget = sum(b["amount"] for b in effective_budgets)
    total_budget_spent = sum(b["spent"] for b in effective_budgets)
    budget_remaining = total_budget - total_budget_spent
    budget_spent_percent = round(100 * total_budget_spent / total_budget) if total_budget > 0 else 0
    unpaid = max(0, int(unpaid_bills_cycle))
    unpaid_in_budget = unpaid if unpaid_bills_in_budget is None else max(0, min(unpaid, int(unpaid_bills_in_budget)))

    if days_remaining <= 0:
        safe_daily_allowance = 0
    elif total_budget > 0:
        safe_daily_allowance = max(0, budget_remaining - unpaid_in_budget) // days_remaining
    elif income > 0:
        safe_daily_allowance = max(0, income - expense - unpaid) // days_remaining
    else:
        safe_daily_allowance = 0

    allowance_basis = "budget" if total_budget > 0 else ("income" if income > 0 else "none")
    if total_budget == 0:
        pacing_status = "no_budget"
    elif total_budget_spent > total_budget:
        pacing_status = "over"
    elif budget_spent_percent >= 80 or budget_spent_percent >= elapsed_percent + 10:
        pacing_status = "ahead"
    else:
        pacing_status = "on_track"

    return {
        "as_of": today_date.isoformat(),
        "days_total": days_total,
        "days_elapsed": days_elapsed,
        "days_remaining": days_remaining,
        "elapsed_percent": elapsed_percent,
        "total_budget": total_budget,
        "total_budget_spent": total_budget_spent,
        "budget_remaining": budget_remaining,
        "budget_spent_percent": budget_spent_percent,
        "unpaid_bills_cycle": unpaid,
        "unpaid_bills_in_budget": unpaid_in_budget,
        "safe_daily_allowance": safe_daily_allowance,
        "allowance_basis": allowance_basis,
        "pacing_status": pacing_status,
    }


def summary(
    db: Session,
    owner_id: str,
    start: date,
    end: date,
    *,
    accounts_list: list[Account] | None = None,
    accounts_data: list[dict] | None = None,
    categories_list: list[Category] | None = None,
    settings: dict | None = None,
    balance_as_of: date | None = None,
    precomputed_balances: dict[str, int | None] | None = None,
    pending_reviews_count: int | None = None,
    recurring_bills_data: list[dict] | None = None,
    wealth_unpaid_bills_cycle: int | None = None,
) -> dict:
    txs = transactions(db, owner_id, start, end)
    cats_list = categories_list if categories_list is not None else list(rows(db, Category, owner_id))
    accs_list = accounts_list if accounts_list is not None else list(rows(db, Account, owner_id))
    cats_map = {c.id: c for c in cats_list}
    category_names = {c.id: c.name for c in cats_list}
    accounts_map = {a.id: a for a in accs_list}

    splits_by_tx: dict[str, list[Split]] = defaultdict(list)
    if txs:
        parts = db.scalars(
            select(Split)
            .join(Transaction, Transaction.id == Split.transaction_id)
            .where(Split.owner_id == owner_id, Transaction.owner_id == owner_id, Transaction.date.between(start, end))
        ).all()
        for part in parts:
            splits_by_tx[part.transaction_id].append(part)

    income = expense = 0
    categories_totals: dict[str, int] = defaultdict(int)
    income_categories: dict[str, int] = defaultdict(int)
    spent_by_cat: dict[str, int] = defaultdict(int)
    partial_history = False

    for tx in txs:
        for account_id in (tx.account_id, tx.to_account_id):
            if (
                account_id
                and account_id in accounts_map
                and accounts_map[account_id].opening_date
                and tx.date < accounts_map[account_id].opening_date
            ):
                partial_history = True
        for s in splits_by_tx.get(tx.id, ()):
            if s.role == "income":
                income += s.amount
                inc_name = category_names.get(s.category_id, "Pemasukan lainnya")
                income_categories[inc_name] += s.amount
            else:
                expense += s.amount
                if s.category_id:
                    spent_by_cat[s.category_id] += s.amount
                name = "Biaya admin" if s.role == "fee" else category_names.get(s.category_id, "Belum dikategorikan")
                categories_totals[name] += s.amount

    detail = serialize_transactions(
        db,
        owner_id,
        txs,
        accounts_map=accounts_map,
        category_names=category_names,
        splits_by_tx=splits_by_tx,
    )

    if pending_reviews_count == 0:
        reviews = 0
    else:
        begin = datetime.combine(start, time.min, JAKARTA) if start > date.min else None
        finish = datetime.combine(end, time.max, JAKARTA)
        pending = select(func.count()).select_from(Evidence).where(
            Evidence.owner_id == owner_id,
            Evidence.status == "review",
            Evidence.occurred_at <= finish.astimezone(timezone.utc),
        )
        if begin:
            pending = pending.where(Evidence.occurred_at >= begin.astimezone(timezone.utc))
        reviews = int(db.scalar(pending) or 0)

    span_days = (end - start).days + 1
    ref_today = balance_as_of or datetime.now(JAKARTA).date()
    same_period_days = (ref_today - start).days + 1 if start <= ref_today <= end else None
    prev_summary = None
    prev_cat_totals: dict[str, int] = {}
    if 1 <= span_days <= 370 and start > date(1971, 1, 1):
        prev_end = start - timedelta(days=1)
        user_settings = settings if settings is not None else get_settings(db, owner_id)
        start_day = user_settings.get("monthly_start_day", 1)
        if 25 <= span_days <= 35:
            prev_start, _ = cycle(start_day, prev_end)
        else:
            prev_start = prev_end - timedelta(days=span_days - 1)
        prev_summary, prev_cat_totals = _period_totals_and_categories(
            db, owner_id, prev_start, prev_end, category_names, same_period_days=same_period_days
        )

    category_deltas = []
    for name in set(categories_totals) | set(prev_cat_totals):
        curr_amt = categories_totals.get(name, 0)
        prev_amt = prev_cat_totals.get(name, 0)
        if curr_amt == 0 and prev_amt == 0:
            continue
        delta = curr_amt - prev_amt
        pct = round(100 * delta / prev_amt) if prev_amt > 0 else (100 if curr_amt > 0 else 0)
        category_deltas.append(
            {
                "name": name,
                "current": curr_amt,
                "previous": prev_amt,
                "delta": delta,
                "percent_change": pct,
            }
        )
    category_deltas.sort(key=lambda item: (-abs(item["delta"]), -item["current"], item["name"]))
    category_deltas = category_deltas[:8]

    bills_list = (
        recurring_bills_data
        if recurring_bills_data is not None
        else list_recurring_bills(
            db,
            owner_id,
            today_date=balance_as_of or datetime.now(JAKARTA).date(),
            period_end=end,
            include_inactive=False,
            accounts_map=accounts_map,
            categories_map=cats_map,
        )
    )
    unpaid_bills_cycle = sum_unpaid_bills_cycle(bills_list)
    due_bills = list_due_bills_for_insights(bills_list)

    bills_by_cat: dict[str, tuple[int, int]] = {}
    for b in bills_list:
        if b.get("category_id"):
            paid, unpaid = bills_by_cat.get(b["category_id"], (0, 0))
            bills_by_cat[b["category_id"]] = (
                paid + int(b.get("paid_cycle_amount") or 0),
                unpaid + int(b.get("cycle_amount") or 0),
            )
    budgets_data = list_budgets(
        db,
        owner_id,
        start,
        end,
        cats_map=cats_map,
        spent_by_cat=spent_by_cat,
        as_of=balance_as_of,
        bills_by_cat=bills_by_cat,
    )
    budget_alerts = [b for b in budgets_data if b["status"] in ("warning", "over")]
    pacing = compute_cycle_pacing(
        start,
        end,
        budgets=budgets_data,
        income=income,
        expense=expense,
        unpaid_bills_cycle=unpaid_bills_cycle,
        unpaid_bills_in_budget=sum_unpaid_bills_in_budget(bills_list, budgets_data),
        as_of=balance_as_of,
    )

    if accounts_data is not None:
        resolved_accounts = accounts_data
    else:
        resolved_accounts = list_accounts_with_stats(
            db,
            owner_id,
            balance_as_of or end,
            preloaded_accounts=accs_list,
        )
    summary_accounts = resolved_accounts
    wealth_unpaid = (
        unpaid_bills_cycle if wealth_unpaid_bills_cycle is None else max(0, int(wealth_unpaid_bills_cycle))
    )
    wealth_overview = compute_wealth_overview(
        resolved_accounts,
        unpaid_bills_cycle=wealth_unpaid,
    )
    unbudgeted_categories = compute_unbudgeted_categories(cats_list, budgets_data, spent_by_cat)
    smart_insights = compute_smart_insights(
        reviews_count=pending_reviews_count if pending_reviews_count is not None else reviews,
        budget_alerts=budget_alerts,
        pacing=pacing,
        category_deltas=category_deltas,
        wealth_overview=wealth_overview,
        income=income,
        expense=expense,
        due_bills=due_bills,
    )

    return {
        "start": start,
        "end": end,
        "income": income,
        "expense": expense,
        "net": income - expense,
        "categories": [{"name": n, "amount": v} for n, v in sorted(categories_totals.items(), key=lambda x: -x[1])],
        "income_categories": [
            {"name": n, "amount": v} for n, v in sorted(income_categories.items(), key=lambda x: -x[1])
        ],
        "budgets": budgets_data,
        "budget_alerts": budget_alerts,
        "unbudgeted_categories": unbudgeted_categories,
        "pacing": pacing,
        "wealth_overview": wealth_overview,
        "smart_insights": smart_insights,
        "category_deltas": category_deltas,
        "previous": prev_summary,
        "reviews": reviews,
        "partial_history": partial_history,
        "accounts": summary_accounts,
        "transactions": detail,
    }
