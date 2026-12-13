"""Category budgets: default plan (template), per-cycle overrides, rollover, per-category pacing and month plans.

Read paths are lock-free and use O(1) batch queries; write paths take `lock_owner`.
"""
from datetime import date, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..core.db import lock_owner
from ..models import Budget, BudgetMonth, Category, MonthPlan, Split, Transaction
from ..schemas import BudgetEdit, BudgetIn, BudgetMonthIn, BudgetTransferIn, MonthPlanIn
from .calculations import cycle
from .categories import ancestor_ids, build_children_map, descendant_ids
from .common import fail, owned, rows
from .health_budgets import compute_budget_overrun
from .settings import cycle_month_for_date, get_settings

MAX_AMOUNT = 9_000_000_000_000_000


def _fmt_rp(amount: int) -> str:
    prefix = "−Rp" if amount < 0 else "Rp"
    return prefix + f"{abs(amount):,}".replace(",", ".")


def cycle_days(start: date, end: date, as_of: date | None = None) -> tuple[int, int, int]:
    """Return (days_total, days_elapsed, days_remaining) for a cycle, as of a Jakarta date."""
    today_date = as_of or datetime.now(JAKARTA).date()
    days_total = max(1, (end - start).days + 1)
    if today_date < start:
        return days_total, 0, days_total
    if today_date > end:
        return days_total, days_total, 0
    return days_total, (today_date - start).days + 1, (end - today_date).days + 1


def spent_by_category(db: Session, owner_id: str, start: date, end: date) -> dict[str, int]:
    """Net expense per category (expense + fee - refund) in 1 GROUP BY query."""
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


def previous_cycle(db: Session, owner_id: str, start: date) -> tuple[date, date]:
    start_day = get_settings(db, owner_id).get("monthly_start_day", 1)
    prev_end = start - timedelta(days=1)
    prev_start, _ = cycle(start_day, prev_end)
    return prev_start, prev_end


def _overrides_for(db: Session, owner_id: str, cycle_starts: list[date]) -> dict[tuple[str, date], int]:
    if not cycle_starts:
        return {}
    found = db.execute(
        select(BudgetMonth.category_id, BudgetMonth.cycle_start, BudgetMonth.amount).where(
            BudgetMonth.owner_id == owner_id, BudgetMonth.cycle_start.in_(cycle_starts)
        )
    ).all()
    return {(cid, cs): int(amount) for cid, cs, amount in found}


def effective_budgets_for_cycle(
    db: Session,
    owner_id: str,
    cycle_start: date,
    *,
    budget_rows: list[Budget] | None = None,
) -> dict[str, dict]:
    """Effective budget per category for a cycle: override (if any) else default, plus rollover carry-in.

    Returns {category_id: {budget_id, template_amount, override_amount, carry_in, amount, rollover}}.
    Rollover carries only the positive leftover of the immediately previous cycle (no compounding).
    """
    budgets = budget_rows if budget_rows is not None else list(rows(db, Budget, owner_id))
    if not budgets:
        return {}
    rollover_cats = [b.category_id for b in budgets if b.rollover]
    prev_start = prev_end = None
    if rollover_cats:
        prev_start, prev_end = previous_cycle(db, owner_id, cycle_start)
    overrides = _overrides_for(db, owner_id, [cycle_start, *([prev_start] if prev_start else [])])

    prev_spent: dict[str, int] = {}
    children_map: dict[str, list[str]] = {}
    if rollover_cats and prev_start and prev_end:
        prev_spent = spent_by_category(db, owner_id, prev_start, prev_end)
        children_map = build_children_map(rows(db, Category, owner_id))

    result: dict[str, dict] = {}
    for b in budgets:
        override = overrides.get((b.category_id, cycle_start))
        base = b.amount if override is None else override
        carry = 0
        if b.rollover and prev_start:
            prev_base = overrides.get((b.category_id, prev_start), b.amount)
            ids = [b.category_id, *descendant_ids(children_map, b.category_id)]
            prev_used = max(0, sum(prev_spent.get(cid, 0) for cid in ids))
            carry = max(0, prev_base - prev_used) if base > 0 else 0
        result[b.category_id] = {
            "budget_id": b.id,
            "template_amount": b.amount,
            "override_amount": override,
            "carry_in": carry,
            "amount": min(MAX_AMOUNT, base + carry),
            "rollover": bool(b.rollover),
        }
    return result


def history_budget_amounts(
    db: Session, owner_id: str, budgets: list[dict], cycle_starts: list[date]
) -> list[dict[str, int]]:
    """Budget amount per category for past cycles: that cycle's override, else today's template (1 SQL query)."""
    if not budgets or not cycle_starts:
        return [{} for _ in cycle_starts]
    overrides = _overrides_for(db, owner_id, cycle_starts)
    return [
        {b["category_id"]: overrides.get((b["category_id"], cs), int(b["template_amount"])) for b in budgets}
        for cs in cycle_starts
    ]


def list_budgets(
    db: Session,
    owner_id: str,
    start: date,
    end: date,
    *,
    cats_map: dict[str, Category] | None = None,
    spent_by_cat: dict[str, int] | None = None,
    as_of: date | None = None,
    bills_by_cat: dict[str, tuple[int, int]] | None = None,
) -> list[dict]:
    """Budgets of a cycle with tree roll-up spending and per-category pacing (O(1) queries)."""
    cats = cats_map if cats_map is not None else {c.id: c for c in rows(db, Category, owner_id)}
    children_map = build_children_map(cats.values())
    spent_map = spent_by_cat if spent_by_cat is not None else spent_by_category(db, owner_id, start, end)
    budget_rows = list(db.scalars(select(Budget).where(Budget.owner_id == owner_id)).all())
    effective = effective_budgets_for_cycle(db, owner_id, start, budget_rows=budget_rows)
    ref_date = as_of or datetime.now(JAKARTA).date()
    days_total, days_elapsed, days_remaining = cycle_days(start, end, ref_date)
    budgeted_ids = {b.category_id for b in budget_rows}

    result = []
    for b in budget_rows:
        cat = cats.get(b.category_id)
        if not cat:
            continue
        eff = effective[b.category_id]
        amount = eff["amount"]
        cat_ids = [b.category_id, *descendant_ids(children_map, b.category_id)]
        spent = max(0, sum(spent_map.get(cid, 0) for cid in cat_ids))
        remaining = amount - spent
        if amount <= 0:
            percent = 0
            status = "paused"
        else:
            percent = (spent * 100 + amount // 2) // amount
            status = "over" if spent > amount else "warning" if spent * 5 >= amount * 4 else "safe"
        expected_to_date = amount * days_elapsed // days_total
        projected = spent * days_total // days_elapsed if days_elapsed > 0 else spent
        daily_allowance = max(0, remaining) // days_remaining if days_remaining > 0 else 0
        if status == "paused":
            pace = "paused"
        elif spent > amount:
            pace = "over"
        elif days_elapsed > 0 and spent * 10 > expected_to_date * 11 and projected > amount:
            pace = "fast"
        else:
            pace = "on_track"
        if status == "paused" or amount <= 0:
            overrun_state, overrun_date, flexible_projected = "ok", None, spent
        elif bills_by_cat is not None:
            bills_paid = sum(bills_by_cat.get(cid, (0, 0))[0] for cid in cat_ids)
            bills_unpaid = sum(bills_by_cat.get(cid, (0, 0))[1] for cid in cat_ids)
            overrun_state, overrun_date, flexible_projected = compute_budget_overrun(
                amount=amount,
                spent=spent,
                bills_paid=bills_paid,
                bills_unpaid=bills_unpaid,
                ref_date=ref_date,
                cycle_start=start,
                cycle_end=end,
            )
        else:
            overrun_state = "over" if spent > amount else "ok"
            overrun_date = None
            flexible_projected = projected
        ancestors = ancestor_ids(cats, b.category_id)
        result.append(
            {
                "id": b.id,
                "category_id": b.category_id,
                "parent_id": cat.parent_id,
                "category_name": cat.name,
                "amount": amount,
                "template_amount": eff["template_amount"],
                "override_amount": eff["override_amount"],
                "carry_in": eff["carry_in"],
                "rollover": eff["rollover"],
                "spent": spent,
                "remaining": remaining,
                "percent": percent,
                "status": status,
                "expected_to_date": expected_to_date,
                "projected": projected,
                "flexible_projected": flexible_projected,
                "daily_allowance": daily_allowance,
                "pace": pace,
                "overrun_date": overrun_date,
                "overrun_state": overrun_state,
                "covered_by_parent": any(a in budgeted_ids for a in ancestors),
                "child_category_ids": cat_ids[1:],
            }
        )
    return sorted(result, key=lambda x: (-x["percent"], -x["amount"]))


def top_level_budgets(budgets: list[dict]) -> list[dict]:
    """Budgets not nested under another budgeted category (avoid double counting roll-ups)."""
    budgeted_ids = {b.get("category_id") for b in budgets}
    return [
        b
        for b in budgets
        if b.get("status") != "paused"
        and not b.get("covered_by_parent")
        and not (b.get("parent_id") and b["parent_id"] in budgeted_ids)
    ]


def compute_unbudgeted_categories(
    cats_list: list[Category],
    budgets_data: list[dict],
    spent_by_cat: dict[str, int],
) -> list[dict]:
    """Root expense categories without any budget in their branch path, with split-aware roll-up spending."""
    budgeted_ids = {b["category_id"] for b in budgets_data}
    children_map = build_children_map(cats_list)

    def unbudgeted_subtree(cid: str) -> list[str]:
        ids = [cid]
        for child in children_map.get(cid, []):
            if child not in budgeted_ids:
                ids.extend(unbudgeted_subtree(child))
        return ids

    items = []
    for c in cats_list:
        if c.kind != "expense" or c.archived or c.parent_id or c.id in budgeted_ids:
            continue
        spent = max(0, sum(spent_by_cat.get(cid, 0) for cid in unbudgeted_subtree(c.id)))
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


def _expense_category(db: Session, owner_id: str, category_id: str) -> Category:
    cat = owned(db, Category, owner_id, category_id)
    if cat.kind != "expense":
        fail("Anggaran hanya dapat dibuat untuk kategori pengeluaran.")
    return cat


def _budget_payload(row: Budget, cat: Category) -> dict:
    return {
        "id": row.id,
        "category_id": row.category_id,
        "category_name": cat.name,
        "amount": row.amount,
        "rollover": bool(row.rollover),
    }


def upsert_budget(db: Session, owner_id: str, data: BudgetIn) -> dict:
    lock_owner(db, owner_id)
    cat = _expense_category(db, owner_id, data.category_id)
    row = db.scalar(select(Budget).where(Budget.owner_id == owner_id, Budget.category_id == data.category_id))
    if row:
        row.amount = data.amount
    else:
        row = Budget(owner_id=owner_id, category_id=data.category_id, amount=data.amount, rollover=False)
        db.add(row)
    if data.rollover is not None:
        row.rollover = data.rollover
    db.flush()
    return _budget_payload(row, cat)


def edit_budget(db: Session, owner_id: str, key: str, data: BudgetEdit) -> dict:
    lock_owner(db, owner_id)
    row = owned(db, Budget, owner_id, key)
    cat = owned(db, Category, owner_id, row.category_id)
    if data.amount is not None:
        row.amount = data.amount
    if data.rollover is not None:
        row.rollover = data.rollover
    db.flush()
    return _budget_payload(row, cat)


def set_budget_month(db: Session, owner_id: str, data: BudgetMonthIn) -> dict:
    """Create/replace (amount >= 0) or clear (amount=None) a one-cycle override."""
    lock_owner(db, owner_id)
    cat = _expense_category(db, owner_id, data.category_id)
    row = db.scalar(
        select(BudgetMonth).where(
            BudgetMonth.owner_id == owner_id,
            BudgetMonth.category_id == data.category_id,
            BudgetMonth.cycle_start == data.cycle_start,
        )
    )
    if data.amount is None:
        if row:
            db.delete(row)
        db.flush()
        return {"category_id": cat.id, "category_name": cat.name, "cycle_start": data.cycle_start, "amount": None}
    has_default = db.scalar(
        select(Budget.id).where(Budget.owner_id == owner_id, Budget.category_id == data.category_id)
    )
    if not has_default:
        # A month-only budget still needs a default row; 0 is not allowed there, so use the month amount.
        if data.amount <= 0:
            fail("Buat anggaran default terlebih dahulu sebelum menjeda kategori ini.")
        db.add(Budget(owner_id=owner_id, category_id=cat.id, amount=data.amount, rollover=False))
    if row:
        row.amount = data.amount
    else:
        row = BudgetMonth(owner_id=owner_id, category_id=cat.id, cycle_start=data.cycle_start, amount=data.amount)
        db.add(row)
    db.flush()
    return {"category_id": cat.id, "category_name": cat.name, "cycle_start": data.cycle_start, "amount": row.amount}


def transfer_budget(db: Session, owner_id: str, data: BudgetTransferIn) -> dict:
    """Atomically shift budget ceiling between categories.

    Without cycle_start the default plan moves (legacy behaviour). With cycle_start only that cycle's
    effective amounts move, via overrides, so later months keep their template.
    """
    lock_owner(db, owner_id)
    from_cat = owned(db, Category, owner_id, data.from_category_id)
    to_cat = owned(db, Category, owner_id, data.to_category_id)
    if from_cat.kind != "expense" or to_cat.kind != "expense":
        fail("Geser dana anggaran hanya berlaku untuk kategori pengeluaran.")
    if to_cat.archived:
        fail("Kategori tujuan sedang diarsipkan dan tidak dapat menerima anggaran.")

    from_row = db.scalar(select(Budget).where(Budget.owner_id == owner_id, Budget.category_id == from_cat.id))
    if not from_row:
        fail("Kategori asal belum memiliki anggaran.")
    to_row = db.scalar(select(Budget).where(Budget.owner_id == owner_id, Budget.category_id == to_cat.id))

    if data.cycle_start is None:
        if data.amount >= from_row.amount:
            fail(
                f"Nominal geser harus lebih kecil dari batas pos {from_cat.name} ({_fmt_rp(from_row.amount)}) agar tersisa minimal Rp1."
            )
        from_row.amount -= data.amount
        if to_row:
            if to_row.amount + data.amount > MAX_AMOUNT:
                fail("Total anggaran kategori tujuan melebihi batas maksimum.")
            to_row.amount += data.amount
        else:
            to_row = Budget(owner_id=owner_id, category_id=to_cat.id, amount=data.amount, rollover=False)
            db.add(to_row)
        db.flush()
        from_amount, to_amount = from_row.amount, to_row.amount
    else:
        overrides = _overrides_for(db, owner_id, [data.cycle_start])
        from_current = overrides.get((from_cat.id, data.cycle_start), from_row.amount)
        if data.amount > from_current:
            fail(f"Nominal geser melebihi batas pos {from_cat.name} bulan ini ({_fmt_rp(from_current)}).")
        to_current = overrides.get((to_cat.id, data.cycle_start), to_row.amount if to_row else 0)
        if to_current + data.amount > MAX_AMOUNT:
            fail("Total anggaran kategori tujuan melebihi batas maksimum.")
        if not to_row:
            to_row = Budget(owner_id=owner_id, category_id=to_cat.id, amount=data.amount, rollover=False)
            db.add(to_row)
            db.flush()
        for cat_id, new_amount in ((from_cat.id, from_current - data.amount), (to_cat.id, to_current + data.amount)):
            row = db.scalar(
                select(BudgetMonth).where(
                    BudgetMonth.owner_id == owner_id,
                    BudgetMonth.category_id == cat_id,
                    BudgetMonth.cycle_start == data.cycle_start,
                )
            )
            if row:
                row.amount = new_amount
            else:
                db.add(
                    BudgetMonth(owner_id=owner_id, category_id=cat_id, cycle_start=data.cycle_start, amount=new_amount)
                )
        db.flush()
        from_amount, to_amount = from_current - data.amount, to_current + data.amount
    return {
        "amount": data.amount,
        "cycle_start": data.cycle_start,
        "from_budget": {
            "id": from_row.id,
            "category_id": from_row.category_id,
            "category_name": from_cat.name,
            "amount": from_amount,
        },
        "to_budget": {
            "id": to_row.id,
            "category_id": to_row.category_id,
            "category_name": to_cat.name,
            "amount": to_amount,
        },
    }


def delete_budget(db: Session, owner_id: str, key: str) -> None:
    """Delete a category budget together with its per-cycle overrides."""
    lock_owner(db, owner_id)
    row = owned(db, Budget, owner_id, key)
    db.execute(
        delete(BudgetMonth).where(BudgetMonth.owner_id == owner_id, BudgetMonth.category_id == row.category_id)
    )
    db.delete(row)
    db.flush()


def budget_suggestions(db: Session, owner_id: str, start: date, cycles: int = 3) -> list[dict]:
    """Average roll-up spending of the last N full cycles per expense category (read-only, 1 aggregate query)."""
    start_day = get_settings(db, owner_id).get("monthly_start_day", 1)
    cursor_end = start - timedelta(days=1)
    first_start = start
    for _ in range(cycles):
        first_start, _next = cycle(start_day, cursor_end)
        cursor_end = first_start - timedelta(days=1)
    spent = spent_by_category(db, owner_id, first_start, start - timedelta(days=1))
    cats = list(rows(db, Category, owner_id))
    children_map = build_children_map(cats)
    items = []
    for c in cats:
        if c.kind != "expense" or c.archived:
            continue
        total = max(0, sum(spent.get(cid, 0) for cid in [c.id, *descendant_ids(children_map, c.id)]))
        if total <= 0:
            continue
        average = total // cycles
        items.append(
            {
                "category_id": c.id,
                "category_name": c.name,
                "parent_id": c.parent_id,
                "average": average,
                "suggested_amount": max(10_000, ((average + 49_999) // 50_000) * 50_000),
            }
        )
    return sorted(items, key=lambda x: -x["average"])


def budget_category_history(
    db: Session,
    owner_id: str,
    category_id: str,
    cycle_start: date,
    cycles: int = 3,
) -> dict:
    """Last N complete cycles of roll-up spending & effective budget ceiling for one category (read-only, 2 batch queries)."""
    cat = owned(db, Category, owner_id, category_id)
    start_day = get_settings(db, owner_id).get("monthly_start_day", 1)
    span = max(1, min(6, int(cycles)))

    periods: list[tuple[str, date, date]] = []
    cursor_end = cycle_start - timedelta(days=1)
    for _ in range(span):
        c_start, next_start = cycle(start_day, cursor_end)
        c_end = next_start - timedelta(days=1)
        m_str = cycle_month_for_date(c_end, start_day)
        periods.append((m_str, c_start, c_end))
        cursor_end = c_start - timedelta(days=1)
    periods.reverse()

    cats = list(rows(db, Category, owner_id))
    children_map = build_children_map(cats)
    subtree_ids = [cat.id, *descendant_ids(children_map, cat.id)]

    first_start = periods[0][1]
    last_end = periods[-1][2]
    agg = db.execute(
        select(Transaction.date, func.coalesce(func.sum(Split.amount), 0))
        .join(Transaction, Transaction.id == Split.transaction_id)
        .where(
            Split.owner_id == owner_id,
            Transaction.owner_id == owner_id,
            Transaction.date.between(first_start, last_end),
            Split.role != "income",
            Split.category_id.in_(subtree_ids),
        )
        .group_by(Transaction.date)
    ).all()

    spent_by_idx = [0] * len(periods)
    for tx_date, raw_total in agg:
        for idx, (_m, c_start, c_end) in enumerate(periods):
            if c_start <= tx_date <= c_end:
                spent_by_idx[idx] += int(raw_total or 0)
                break

    budget_row = db.scalar(
        select(Budget).where(Budget.owner_id == owner_id, Budget.category_id == cat.id)
    )
    cycle_starts = [c_start for _m, c_start, _e in periods]
    amounts_per_cycle = (
        history_budget_amounts(
            db,
            owner_id,
            [{"category_id": cat.id, "template_amount": int(budget_row.amount)}],
            cycle_starts,
        )
        if budget_row is not None
        else [{} for _ in periods]
    )

    items = []
    budgeted_count = 0
    over_count = 0
    for idx, (m_str, c_start, c_end) in enumerate(periods):
        spent = max(0, spent_by_idx[idx])
        b_amt = amounts_per_cycle[idx].get(cat.id)
        if b_amt is not None and b_amt > 0:
            budgeted_count += 1
            if spent > b_amt:
                over_count += 1
        items.append(
            {
                "month": m_str,
                "start": c_start.isoformat(),
                "end": c_end.isoformat(),
                "spent": spent,
                "budget_amount": b_amt if (b_amt is not None and b_amt > 0) else None,
            }
        )

    return {
        "category_id": cat.id,
        "category_name": cat.name,
        "cycles": len(items),
        "avg_spent": sum(i["spent"] for i in items) // len(items) if items else 0,
        "budgeted_cycles": budgeted_count,
        "over_count": over_count if budgeted_count > 0 else None,
        "items": items,
    }


# ---------------------------------------------------------------------------
# Month plan: expected income vs bills, savings and budgets.
# ---------------------------------------------------------------------------


def expected_income_for_cycle(db: Session, owner_id: str, cycle_start: date) -> dict | None:
    """Expected income of a cycle: its own month_plans row, else the latest earlier row (template).

    Returns {"amount", "source": "month"|"template", "cycle_start"} or None when nothing was ever set.
    """
    row = db.scalar(
        select(MonthPlan)
        .where(MonthPlan.owner_id == owner_id, MonthPlan.cycle_start <= cycle_start)
        .order_by(MonthPlan.cycle_start.desc())
        .limit(1)
    )
    if row is None:
        return None
    return {
        "amount": int(row.expected_income),
        "source": "month" if row.cycle_start == cycle_start else "template",
        "cycle_start": row.cycle_start,
    }


def set_month_plan(db: Session, owner_id: str, data: MonthPlanIn) -> dict:
    """Set expected income from this cycle onward (until a later cycle sets another), or clear this cycle's row."""
    lock_owner(db, owner_id)
    row = db.scalar(
        select(MonthPlan).where(MonthPlan.owner_id == owner_id, MonthPlan.cycle_start == data.cycle_start)
    )
    if data.expected_income is None:
        if row:
            db.delete(row)
    elif row:
        row.expected_income = data.expected_income
    else:
        db.add(MonthPlan(owner_id=owner_id, cycle_start=data.cycle_start, expected_income=data.expected_income))
    db.flush()
    return {"cycle_start": data.cycle_start, "expected": expected_income_for_cycle(db, owner_id, data.cycle_start)}


def compute_month_plan(
    *,
    start: date,
    end: date,
    expected: dict | None,
    actual_income: int,
    actual_expense: int,
    budgets: list[dict],
    bills: list[dict],
    goals: list[dict],
) -> dict:
    """Pure plan math: income (expected or actual) minus bills, savings and budgets = unallocated."""
    budget_lines = top_level_budgets(budgets)
    budgeted_tree: set[str] = set()
    for b in budget_lines:
        budgeted_tree.add(b["category_id"])
        budgeted_tree.update(b.get("child_category_ids") or [])

    bills_total = 0
    bills_in_budget = 0
    for bill in bills:
        planned = int(bill.get("cycle_amount") or 0) * (1 if bill.get("active") else 0) + int(
            bill.get("paid_cycle_amount") or 0
        )
        if planned <= 0:
            continue
        if bill.get("category_id") and bill["category_id"] in budgeted_tree:
            bills_in_budget += planned
        else:
            bills_total += planned

    # Tabungan siklus ini: `cycle_plan` (setoran siklus ini, atau saran setoran bila lebih besar) bila tersedia;
    # payload lama tanpa field itu jatuh ke saran setoran target yang belum tercapai.
    savings_total = 0
    savings_set_aside = 0
    for g in goals:
        if "cycle_plan" in g:
            savings_total += int(g.get("cycle_plan") or 0)
            savings_set_aside += int(g.get("set_aside_cycle") or 0)
        elif int(g.get("remaining_target") or 0) > 0:
            savings_total += int(g.get("monthly_suggestion") or 0)
    budgets_total = sum(int(b["amount"]) for b in budget_lines)
    budgets_spent = sum(int(b["spent"]) for b in budget_lines)

    expected_amount = expected["amount"] if expected else None
    basis_amount = expected_amount if expected_amount is not None else actual_income
    committed = bills_total + savings_total + budgets_total
    unallocated = basis_amount - committed
    return {
        "start": start,
        "end": end,
        "expected_income": expected_amount,
        "expected_income_source": expected["source"] if expected else "none",
        "actual_income": actual_income,
        "actual_expense": actual_expense,
        "income_basis": "expected" if expected_amount is not None else "actual",
        "income_basis_amount": basis_amount,
        "income_gap": (actual_income - expected_amount) if expected_amount is not None else None,
        "bills_total": bills_total,
        "bills_in_budget": bills_in_budget,
        "savings_total": savings_total,
        "savings_set_aside": savings_set_aside,
        "budgets_total": budgets_total,
        "budgets_spent": budgets_spent,
        "committed_total": committed,
        "unallocated": unallocated,
        "status": "deficit" if unallocated < 0 else ("balanced" if unallocated == 0 else "surplus"),
    }
