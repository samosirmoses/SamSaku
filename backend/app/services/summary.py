"""Budgets and read-only financial summary powered by SQL aggregation (no advisory locks, no N+1)."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..core.db import lock_owner
from ..models import Account, Budget, Category, Evidence, Split, Transaction
from ..schemas import BudgetIn, BudgetTransferIn
from .accounts import ASSET_ACCOUNT_KINDS, list_accounts_with_stats
from .bills import list_due_bills_for_insights, list_recurring_bills, sum_unpaid_bills_cycle
from .calculations import cycle
from .common import columns, fail, owned, rows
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


def compute_unbudgeted_categories(
    cats_list: list[Category],
    budgets_data: list[dict],
    spent_by_cat: dict[str, int],
) -> list[dict]:
    """Compute unbudgeted expense categories with exact split-aware spending (zero extra queries)."""
    budgeted_ids = {b["category_id"] for b in budgets_data}
    children_map: dict[str, list[str]] = defaultdict(list)
    for c in cats_list:
        if c.parent_id:
            children_map[c.parent_id].append(c.id)

    items = []
    for c in cats_list:
        if c.kind != "expense" or c.archived or c.id in budgeted_ids:
            continue
        if c.parent_id and c.parent_id in budgeted_ids:
            continue
        cat_ids = [c.id, *(cid for cid in children_map.get(c.id, []) if cid not in budgeted_ids)]
        spent = max(0, sum(spent_by_cat.get(cid, 0) for cid in cat_ids))
        suggested = ((spent + 99_999) // 100_000) * 100_000 if spent > 0 else 500_000
        items.append(
            {
                "category_id": c.id,
                "category_name": c.name,
                "parent_id": c.parent_id,
                "spent": spent,
                "suggested_amount": suggested,
            }
        )
    return sorted(items, key=lambda x: (-x["spent"], x["category_name"].casefold()))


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


def _spent_by_category(db: Session, owner_id: str, start: date, end: date) -> dict[str, int]:
    rows_agg = db.execute(
        select(Split.category_id, func.coalesce(func.sum(Split.amount), 0))
        .join(Transaction, Transaction.id == Split.transaction_id)
        .where(
            Split.owner_id == owner_id,
            Transaction.owner_id == owner_id,
            Transaction.date.between(start, end),
            Split.role != "income",
            Split.category_id.is_not(None),
        )
        .group_by(Split.category_id)
    ).all()
    return {cat_id: int(total) for cat_id, total in rows_agg}


def list_budgets(
    db: Session,
    owner_id: str,
    start: date,
    end: date,
    *,
    cats_map: dict[str, Category] | None = None,
    spent_by_cat: dict[str, int] | None = None,
) -> list[dict]:
    cats = cats_map if cats_map is not None else {c.id: c for c in rows(db, Category, owner_id)}
    children_map: dict[str, list[str]] = defaultdict(list)
    for c in cats.values():
        if c.parent_id:
            children_map[c.parent_id].append(c.id)

    spent_map = spent_by_cat if spent_by_cat is not None else _spent_by_category(db, owner_id, start, end)
    budget_rows = db.scalars(select(Budget).where(Budget.owner_id == owner_id)).all()
    result = []
    for b in budget_rows:
        cat = cats.get(b.category_id)
        if not cat:
            continue
        cat_ids = [b.category_id, *children_map.get(b.category_id, [])]
        spent = max(0, sum(spent_map.get(cid, 0) for cid in cat_ids))
        remaining = b.amount - spent
        percent = (spent * 100 + b.amount // 2) // b.amount if b.amount > 0 else 0
        status = "over" if spent > b.amount else "warning" if spent * 5 >= b.amount * 4 else "safe"
        result.append(
            {
                "id": b.id,
                "category_id": b.category_id,
                "parent_id": cat.parent_id,
                "category_name": cat.name,
                "amount": b.amount,
                "spent": spent,
                "remaining": remaining,
                "percent": percent,
                "status": status,
            }
        )
    return sorted(result, key=lambda x: (-x["percent"], -x["amount"]))


def upsert_budget(db: Session, owner_id: str, data: BudgetIn) -> dict:
    lock_owner(db, owner_id)
    cat = owned(db, Category, owner_id, data.category_id)
    if cat.kind != "expense":
        fail("Anggaran hanya dapat dibuat untuk kategori pengeluaran.")
    row = db.scalar(select(Budget).where(Budget.owner_id == owner_id, Budget.category_id == data.category_id))
    if row:
        row.amount = data.amount
    else:
        row = Budget(owner_id=owner_id, category_id=data.category_id, amount=data.amount)
        db.add(row)
    db.flush()
    return {"id": row.id, "category_id": row.category_id, "category_name": cat.name, "amount": row.amount}


def transfer_budget(db: Session, owner_id: str, data: BudgetTransferIn) -> dict:
    """Atomically shift budget ceiling from one expense category to another (Roll with the Punches)."""
    lock_owner(db, owner_id)
    from_cat = owned(db, Category, owner_id, data.from_category_id)
    to_cat = owned(db, Category, owner_id, data.to_category_id)
    if from_cat.kind != "expense" or to_cat.kind != "expense":
        fail("Geser dana anggaran hanya berlaku untuk kategori pengeluaran.")
    if to_cat.archived:
        fail("Kategori tujuan sedang diarsipkan dan tidak dapat menerima anggaran.")

    from_row = db.scalar(
        select(Budget).where(Budget.owner_id == owner_id, Budget.category_id == from_cat.id)
    )
    if not from_row:
        fail("Kategori asal belum memiliki anggaran.")
    if data.amount >= from_row.amount:
        fail(
            f"Nominal geser harus lebih kecil dari batas pos {from_cat.name} ({_fmt_rp(from_row.amount)}) agar tersisa minimal Rp1."
        )

    to_row = db.scalar(
        select(Budget).where(Budget.owner_id == owner_id, Budget.category_id == to_cat.id)
    )
    from_row.amount -= data.amount
    if to_row:
        if to_row.amount + data.amount > 9_000_000_000_000_000:
            fail("Total anggaran kategori tujuan melebihi batas maksimum.")
        to_row.amount += data.amount
    else:
        to_row = Budget(owner_id=owner_id, category_id=to_cat.id, amount=data.amount)
        db.add(to_row)
    db.flush()
    return {
        "amount": data.amount,
        "from_budget": {
            "id": from_row.id,
            "category_id": from_row.category_id,
            "category_name": from_cat.name,
            "amount": from_row.amount,
        },
        "to_budget": {
            "id": to_row.id,
            "category_id": to_row.category_id,
            "category_name": to_cat.name,
            "amount": to_row.amount,
        },
    }


def delete_budget(db: Session, owner_id: str, key: str) -> None:
    lock_owner(db, owner_id)
    row = owned(db, Budget, owner_id, key)
    db.delete(row)
    db.flush()


def _period_totals_and_categories(
    db: Session, owner_id: str, start: date, end: date, category_names: dict[str, str]
) -> tuple[dict, dict[str, int]]:
    agg = db.execute(
        select(Split.role, Split.category_id, func.coalesce(func.sum(Split.amount), 0))
        .join(Transaction, Transaction.id == Split.transaction_id)
        .where(Split.owner_id == owner_id, Transaction.owner_id == owner_id, Transaction.date.between(start, end))
        .group_by(Split.role, Split.category_id)
    ).all()
    inc = exp = 0
    cat_totals: dict[str, int] = defaultdict(int)
    for role, category_id, total in agg:
        val = int(total)
        if role == "income":
            inc += val
        else:
            exp += val
            name = "Biaya admin" if role == "fee" else category_names.get(category_id, "Belum dikategorikan")
            cat_totals[name] += val
    return {"start": start, "end": end, "income": inc, "expense": exp, "net": inc - exp}, cat_totals


def compute_cycle_pacing(
    start: date,
    end: date,
    *,
    budgets: list[dict],
    income: int,
    expense: int,
    unpaid_bills_cycle: int = 0,
    as_of: date | None = None,
) -> dict:
    """Compute cycle pacing metrics and safe daily spending allowance."""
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
    # Deduplicate child budgets whose parent category already has a budget (parent spent rolls up child spent).
    budgeted_cat_ids = {b["category_id"] for b in budgets if b.get("category_id")}
    effective_budgets = [
        b for b in budgets if not b.get("parent_id") or b["parent_id"] not in budgeted_cat_ids
    ]
    total_budget = sum(b["amount"] for b in effective_budgets)
    total_budget_spent = sum(b["spent"] for b in effective_budgets)
    budget_remaining = total_budget - total_budget_spent
    budget_spent_percent = round(100 * total_budget_spent / total_budget) if total_budget > 0 else 0
    unpaid = max(0, int(unpaid_bills_cycle))

    if days_remaining <= 0:
        safe_daily_allowance = 0
    elif total_budget > 0:
        safe_daily_allowance = max(0, budget_remaining - unpaid) // days_remaining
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
        prev_summary, prev_cat_totals = _period_totals_and_categories(db, owner_id, prev_start, prev_end, category_names)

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

    budgets_data = list_budgets(db, owner_id, start, end, cats_map=cats_map, spent_by_cat=spent_by_cat)
    budget_alerts = [b for b in budgets_data if b["status"] in ("warning", "over")]
    pacing = compute_cycle_pacing(
        start,
        end,
        budgets=budgets_data,
        income=income,
        expense=expense,
        unpaid_bills_cycle=unpaid_bills_cycle,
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
