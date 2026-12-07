"""Recurring bills & fixed-tenor installments service (O(1) read queries, idempotent pay/skip)."""
from calendar import monthrange
from datetime import date, datetime, timedelta

from sqlalchemy import and_, case, delete, false, func, select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..core.db import lock_owner
from ..models import Account, Category, RecurringBill, RecurringBillLog, now as utc_now
from ..schemas import RecurringBillEdit, RecurringBillIn, RecurringBillPayIn, TransactionIn
from .calculations import cycle
from .common import fail, owned, rows
from .settings import get_settings
from .transactions import post_transaction_with_status


def advance_due_date(current: date, frequency: str, due_day: int) -> date:
    """Compute the next scheduled due date preserving clamped day-of-month for monthly/yearly."""
    if frequency == "weekly":
        return current + timedelta(days=7)
    if frequency == "yearly":
        ny = current.year + 1
        clamped = min(max(1, due_day), monthrange(ny, current.month)[1])
        return date(ny, current.month, clamped)
    # monthly (default)
    ny, nm = (current.year + 1, 1) if current.month == 12 else (current.year, current.month + 1)
    clamped = min(max(1, due_day), monthrange(ny, nm)[1])
    return date(ny, nm, clamped)


def resolve_initial_schedule(
    today_date: date,
    frequency: str,
    due_day: int | None,
    next_due_date: date | None,
) -> tuple[date, int]:
    """Derive consistent (next_due_date, due_day) when either is omitted on creation."""
    if next_due_date is not None:
        if due_day is not None:
            resolved_day = due_day
        elif frequency == "weekly":
            resolved_day = next_due_date.isoweekday()
        else:
            resolved_day = next_due_date.day
        return next_due_date, resolved_day

    if frequency == "weekly":
        target_wd = max(1, min(7, due_day or today_date.isoweekday()))
        delta = (target_wd - today_date.isoweekday()) % 7
        return today_date + timedelta(days=delta), target_wd

    target_day = max(1, min(31, due_day or today_date.day))
    clamped = min(target_day, monthrange(today_date.year, today_date.month)[1])
    candidate = date(today_date.year, today_date.month, clamped)
    if candidate < today_date:
        candidate = advance_due_date(candidate, frequency, target_day)
    return candidate, target_day


def count_unpaid_occurrences_in_cycle(bill: RecurringBill, period_end: date) -> int:
    """Count unpaid bill occurrences due on or before period_end for active cycle budgeting."""
    if not bill.active:
        return 0
    rem_installments: int | None = None
    if bill.kind == "installment" and bill.total_installments is not None:
        rem_installments = max(0, bill.total_installments - bill.paid_installments)
        if rem_installments == 0:
            return 0
    if bill.next_due_date > period_end:
        return 0
    max_occ = 5 if bill.frequency == "weekly" else 24
    count = 0
    cursor = bill.next_due_date
    while cursor <= period_end and count < max_occ:
        count += 1
        nxt = advance_due_date(cursor, bill.frequency, bill.due_day)
        if nxt <= cursor:
            break
        cursor = nxt
    if rem_installments is not None:
        count = min(count, rem_installments)
    return count


def _serialize_bill(
    bill: RecurringBill,
    *,
    today_date: date,
    period_end: date,
    accounts_map: dict[str, Account],
    categories_map: dict[str, Category],
    last_paid_by_bill: dict[str, date],
    last_reminded_by_bill: dict[str, datetime],
    paid_cycle_by_bill: dict[str, tuple[int, int]] | None = None,
) -> dict:
    days_until = (bill.next_due_date - today_date).days
    is_completed = bool(
        bill.kind == "installment"
        and bill.total_installments is not None
        and bill.paid_installments >= bill.total_installments
    )
    if not bill.active:
        status = "completed" if is_completed else "paused"
    elif days_until < 0:
        status = "overdue"
    elif days_until <= bill.remind_days_before:
        status = "due_soon"
    else:
        status = "upcoming"

    cycle_occurrences = count_unpaid_occurrences_in_cycle(bill, period_end)
    cycle_amount = cycle_occurrences * bill.amount
    acc = accounts_map.get(bill.account_id) if bill.account_id else None
    cat = categories_map.get(bill.category_id) if bill.category_id else None
    rem_inst = (
        max(0, bill.total_installments - bill.paid_installments)
        if bill.kind == "installment" and bill.total_installments is not None
        else None
    )
    last_paid = last_paid_by_bill.get(bill.id)
    last_reminded = last_reminded_by_bill.get(bill.id)

    return {
        "id": bill.id,
        "name": bill.name,
        "amount": bill.amount,
        "frequency": bill.frequency,
        "due_day": bill.due_day,
        "next_due_date": bill.next_due_date.isoformat(),
        "account_id": bill.account_id,
        "account_name": acc.name if acc else None,
        "category_id": bill.category_id,
        "category_name": cat.name if cat else None,
        "kind": bill.kind,
        "total_installments": bill.total_installments,
        "paid_installments": bill.paid_installments,
        "remaining_installments": rem_inst,
        "auto_post": bill.auto_post,
        "remind_days_before": bill.remind_days_before,
        "active": bill.active,
        "note": bill.note,
        "days_until_due": days_until,
        "status": status,
        "due_in_cycle": cycle_occurrences > 0,
        "cycle_occurrences": cycle_occurrences,
        "cycle_amount": cycle_amount,
        "last_paid_date": last_paid.isoformat() if last_paid else None,
        "last_reminded_at": last_reminded.isoformat() if last_reminded else None,
        "paid_cycle_count": (paid_cycle_by_bill or {}).get(bill.id, (0, 0))[0],
        "paid_cycle_amount": (paid_cycle_by_bill or {}).get(bill.id, (0, 0))[1],
        "monthly_equivalent": monthly_equivalent(bill.amount, bill.frequency),
    }


def monthly_equivalent(amount: int, frequency: str) -> int:
    """Normalize a bill amount to a monthly figure (weekly x52/12, yearly /12), integer IDR."""
    if frequency == "weekly":
        return amount * 52 // 12
    if frequency == "yearly":
        return amount // 12
    return amount


def _batch_bill_log_summary(
    db: Session,
    owner_id: str,
    bill_ids: list[str],
    period_start: date | None = None,
    period_end: date | None = None,
) -> tuple[dict[str, date], dict[str, datetime], dict[str, tuple[int, int]]]:
    """Aggregate last_paid, last_reminded and paid-in-cycle (count, amount) per bill in 1 SQL GROUP BY query."""
    if not bill_ids:
        return {}, {}, {}
    if period_start is not None and period_end is not None:
        in_cycle = and_(RecurringBillLog.status == "paid", RecurringBillLog.due_date.between(period_start, period_end))
    else:
        in_cycle = false()
    rows_agg = db.execute(
        select(
            RecurringBillLog.bill_id,
            func.max(case((RecurringBillLog.status == "paid", RecurringBillLog.due_date), else_=None)),
            func.max(RecurringBillLog.reminded_at),
            func.coalesce(func.sum(case((in_cycle, 1), else_=0)), 0),
            func.coalesce(func.sum(case((in_cycle, func.coalesce(RecurringBillLog.paid_amount, 0)), else_=0)), 0),
        )
        .where(
            RecurringBillLog.owner_id == owner_id,
            RecurringBillLog.bill_id.in_(bill_ids),
        )
        .group_by(RecurringBillLog.bill_id)
    ).all()
    last_paid: dict[str, date] = {}
    last_reminded: dict[str, datetime] = {}
    paid_cycle: dict[str, tuple[int, int]] = {}
    for bid, paid_dt, rem_at, paid_count, paid_sum in rows_agg:
        if paid_dt is not None:
            last_paid[bid] = paid_dt
        if rem_at is not None:
            last_reminded[bid] = rem_at
        if int(paid_count or 0) > 0:
            paid_cycle[bid] = (int(paid_count), int(paid_sum or 0))
    return last_paid, last_reminded, paid_cycle


def list_recurring_bills(
    db: Session,
    owner_id: str,
    *,
    today_date: date | None = None,
    period_end: date | None = None,
    period_start: date | None = None,
    include_inactive: bool = True,
    accounts_map: dict[str, Account] | None = None,
    categories_map: dict[str, Category] | None = None,
) -> list[dict]:
    """List recurring bills & installments in O(1) SQL queries (read-only, zero lock)."""
    day = today_date or datetime.now(JAKARTA).date()
    stmt = select(RecurringBill).where(RecurringBill.owner_id == owner_id)
    if not include_inactive:
        stmt = stmt.where(RecurringBill.active.is_(True))
    bills = list(db.scalars(stmt).all())
    if not bills:
        return []

    if period_end is None:
        settings = get_settings(db, owner_id)
        period_start, next_start = cycle(settings.get("monthly_start_day", 1), day)
        period_end = next_start - timedelta(days=1)

    accs = accounts_map if accounts_map is not None else {a.id: a for a in rows(db, Account, owner_id)}
    cats = categories_map if categories_map is not None else {c.id: c for c in rows(db, Category, owner_id)}

    bill_ids = [b.id for b in bills]
    last_paid, last_reminded, paid_cycle = _batch_bill_log_summary(
        db, owner_id, bill_ids, period_start, period_end
    )

    items = [
        _serialize_bill(
            b,
            today_date=day,
            period_end=period_end,
            accounts_map=accs,
            categories_map=cats,
            last_paid_by_bill=last_paid,
            last_reminded_by_bill=last_reminded,
            paid_cycle_by_bill=paid_cycle,
        )
        for b in bills
    ]
    items.sort(key=lambda item: (0 if item["active"] else 1, item["next_due_date"], item["name"].casefold()))
    return items


def sum_unpaid_bills_for_period_end(serialized_bills: list[dict], period_end: date) -> int:
    """Recompute active unpaid bill total for a different period_end purely in memory (0 extra SQL queries)."""
    total = 0
    for b in serialized_bills:
        if not b.get("active"):
            continue
        rem_installments: int | None = None
        if b.get("kind") == "installment" and b.get("total_installments") is not None:
            rem_installments = max(0, int(b["total_installments"]) - int(b.get("paid_installments") or 0))
            if rem_installments == 0:
                continue
        next_due = date.fromisoformat(b["next_due_date"])
        if next_due > period_end:
            continue
        freq = str(b.get("frequency") or "monthly")
        due_day = int(b.get("due_day") or next_due.day)
        max_occ = 5 if freq == "weekly" else 24
        count = 0
        cursor = next_due
        while cursor <= period_end and count < max_occ:
            count += 1
            nxt = advance_due_date(cursor, freq, due_day)
            if nxt <= cursor:
                break
            cursor = nxt
        if rem_installments is not None:
            count = min(count, rem_installments)
        total += count * int(b.get("amount") or 0)
    return total


def sum_unpaid_bills_cycle(serialized_bills: list[dict]) -> int:
    return sum(int(b.get("cycle_amount") or 0) for b in serialized_bills if b.get("active"))


def sum_unpaid_bills_in_budget(serialized_bills: list[dict], budgets: list[dict]) -> int:
    """Unpaid cycle amount of active bills whose category sits inside a budgeted category tree.

    Paying such a bill will consume that category budget, so it is reserved from the remaining budget;
    bills outside every budget are planned separately (month plan) and must not shrink the budget pace.
    """
    budgeted: set[str] = set()
    for b in budgets:
        if b.get("status") == "paused":
            continue
        budgeted.add(b["category_id"])
        budgeted.update(b.get("child_category_ids") or [])
    return sum(
        int(b.get("cycle_amount") or 0)
        for b in serialized_bills
        if b.get("active") and b.get("category_id") and b["category_id"] in budgeted
    )


def bills_overview(serialized_bills: list[dict]) -> dict:
    """Totals for the Bills page and analytics, computed in memory from serialized bills (0 SQL queries)."""
    active = [b for b in serialized_bills if b.get("active")]
    installments = [b for b in active if b.get("kind") == "installment" and b.get("remaining_installments") is not None]
    overdue = [b for b in active if b.get("status") == "overdue"]
    due_soon = [b for b in active if b.get("status") == "due_soon"]
    unpaid_cycle = sum_unpaid_bills_cycle(serialized_bills)
    paid_cycle = sum(int(b.get("paid_cycle_amount") or 0) for b in serialized_bills)
    return {
        "active_count": len(active),
        "paused_count": sum(1 for b in serialized_bills if b.get("status") == "paused"),
        "completed_count": sum(1 for b in serialized_bills if b.get("status") == "completed"),
        "monthly_equivalent_total": sum(int(b.get("monthly_equivalent") or 0) for b in active),
        "unpaid_cycle": unpaid_cycle,
        "paid_cycle": paid_cycle,
        "cycle_total": unpaid_cycle + paid_cycle,
        "overdue_count": len(overdue),
        "overdue_amount": sum(int(b.get("amount") or 0) for b in overdue),
        "due_soon_count": len(due_soon),
        "due_soon_amount": sum(int(b.get("amount") or 0) for b in due_soon),
        "installment_remaining": sum(int(b["remaining_installments"]) * int(b.get("amount") or 0) for b in installments),
        "installment_count": len(installments),
    }


def _validate_refs(db: Session, owner_id: str, account_id: str | None, category_id: str | None) -> None:
    if account_id:
        owned(db, Account, owner_id, account_id)
    if category_id:
        cat = owned(db, Category, owner_id, category_id)
        if cat.kind != "expense":
            fail("Kategori tagihan rutin harus bertipe pengeluaran.")
        if cat.archived:
            fail("Kategori yang diarsipkan tidak dapat dipakai untuk tagihan rutin.")


def _single_serialized(db: Session, owner_id: str, bill: RecurringBill) -> dict:
    day = datetime.now(JAKARTA).date()
    settings = get_settings(db, owner_id)
    period_start, next_start = cycle(settings.get("monthly_start_day", 1), day)
    period_end = next_start - timedelta(days=1)
    accs = {a.id: a for a in rows(db, Account, owner_id)}
    cats = {c.id: c for c in rows(db, Category, owner_id)}
    last_paid, last_reminded, paid_cycle = _batch_bill_log_summary(
        db, owner_id, [bill.id], period_start, period_end
    )
    return _serialize_bill(
        bill,
        today_date=day,
        period_end=period_end,
        accounts_map=accs,
        categories_map=cats,
        last_paid_by_bill=last_paid,
        last_reminded_by_bill=last_reminded,
        paid_cycle_by_bill=paid_cycle,
    )


def create_recurring_bill(db: Session, owner_id: str, data: RecurringBillIn) -> dict:
    lock_owner(db, owner_id)
    _validate_refs(db, owner_id, data.account_id, data.category_id)
    today_date = datetime.now(JAKARTA).date()
    next_due, due_day = resolve_initial_schedule(today_date, data.frequency, data.due_day, data.next_due_date)
    active = data.active
    if data.kind == "installment" and data.total_installments is not None and data.paid_installments >= data.total_installments:
        active = False

    bill = RecurringBill(
        owner_id=owner_id,
        name=data.name,
        amount=data.amount,
        frequency=data.frequency,
        due_day=due_day,
        next_due_date=next_due,
        account_id=data.account_id,
        category_id=data.category_id,
        kind=data.kind,
        total_installments=data.total_installments if data.kind == "installment" else None,
        paid_installments=data.paid_installments if data.kind == "installment" else 0,
        auto_post=data.auto_post,
        remind_days_before=data.remind_days_before,
        active=active,
        note=(data.note or "").strip()[:300],
    )
    db.add(bill)
    db.flush()
    return _single_serialized(db, owner_id, bill)


def update_recurring_bill(db: Session, owner_id: str, key: str, data: RecurringBillEdit) -> dict:
    lock_owner(db, owner_id)
    bill = owned(db, RecurringBill, owner_id, key)

    new_account_id = None if data.clear_account else (data.account_id if data.account_id is not None else bill.account_id)
    new_category_id = None if data.clear_category else (data.category_id if data.category_id is not None else bill.category_id)
    _validate_refs(db, owner_id, new_account_id, new_category_id)

    new_freq = data.frequency if data.frequency is not None else bill.frequency
    new_due_day = data.due_day if data.due_day is not None else bill.due_day
    if new_freq == "weekly" and not (1 <= new_due_day <= 7):
        if data.next_due_date is not None:
            new_due_day = data.next_due_date.isoweekday()
        else:
            new_due_day = bill.next_due_date.isoweekday()

    new_kind = data.kind if data.kind is not None else bill.kind
    new_total = data.total_installments if data.total_installments is not None else bill.total_installments
    new_paid = data.paid_installments if data.paid_installments is not None else bill.paid_installments

    if new_kind == "installment":
        if new_total is None or new_total < 1:
            fail("Cicilan tetap wajib memiliki jumlah tenor (total_installments).")
        if new_paid > new_total:
            fail("Jumlah cicilan terbayar tidak boleh melebihi total tenor.")
    else:
        new_total = None
        new_paid = 0

    if data.name is not None:
        bill.name = data.name
    if data.amount is not None:
        bill.amount = data.amount
    bill.frequency = new_freq
    bill.due_day = new_due_day
    if data.next_due_date is not None:
        bill.next_due_date = data.next_due_date
    bill.account_id = new_account_id
    bill.category_id = new_category_id
    bill.kind = new_kind
    bill.total_installments = new_total
    bill.paid_installments = new_paid
    if data.auto_post is not None:
        bill.auto_post = data.auto_post
    if data.remind_days_before is not None:
        bill.remind_days_before = data.remind_days_before
    if data.note is not None:
        bill.note = data.note.strip()[:300]
    if data.active is not None:
        bill.active = data.active
    if bill.kind == "installment" and bill.total_installments is not None and bill.paid_installments >= bill.total_installments:
        bill.active = False

    db.flush()
    return _single_serialized(db, owner_id, bill)


def delete_recurring_bill(db: Session, owner_id: str, key: str) -> None:
    lock_owner(db, owner_id)
    bill = owned(db, RecurringBill, owner_id, key)
    db.execute(
        delete(RecurringBillLog).where(
            RecurringBillLog.owner_id == owner_id,
            RecurringBillLog.bill_id == bill.id,
        )
    )
    db.delete(bill)
    db.flush()


def pay_recurring_bill(
    db: Session,
    owner_id: str,
    key: str,
    data: RecurringBillPayIn | None = None,
    *,
    expected_due_date: date | None = None,
) -> dict:
    """Record a bill/installment payment idempotently, posting an expense transaction and advancing schedule."""
    lock_owner(db, owner_id)
    bill = owned(db, RecurringBill, owner_id, key)
    payload = data or RecurringBillPayIn()

    if expected_due_date is None and not bill.active:
        fail("Tagihan ini sudah selesai atau sedang dijeda.")

    due_date = expected_due_date or bill.next_due_date
    existing_log = db.scalar(
        select(RecurringBillLog).where(
            RecurringBillLog.owner_id == owner_id,
            RecurringBillLog.bill_id == bill.id,
            RecurringBillLog.due_date == due_date,
        )
    )
    if existing_log and existing_log.status in ("paid", "skipped"):
        return {
            "bill": _single_serialized(db, owner_id, bill),
            "transaction_id": existing_log.transaction_id,
            "amount": existing_log.paid_amount or bill.amount,
            "account_name": None,
            "completed": not bill.active,
            "paid_due_date": due_date.isoformat(),
            "already_processed": True,
            "existing_status": existing_log.status,
        }

    if not bill.active:
        fail("Tagihan ini sudah selesai atau sedang dijeda.")

    settings = get_settings(db, owner_id)
    account_id = payload.account_id or bill.account_id or settings.get("default_account_id")
    if not account_id:
        fail("Pilih dompet sumber terlebih dahulu untuk mencatat pembayaran tagihan.")
    acc = owned(db, Account, owner_id, account_id)

    pay_amount = payload.amount or bill.amount
    today_date = datetime.now(JAKARTA).date()
    pay_date = payload.date or today_date
    if acc.opening_date and pay_date < acc.opening_date:
        fail("Tanggal pembayaran tidak boleh sebelum tanggal saldo awal dompet.")

    if payload.description and payload.description.strip():
        desc = payload.description.strip()[:500]
    elif bill.kind == "installment" and bill.total_installments is not None:
        step_no = min(bill.total_installments, bill.paid_installments + 1)
        desc = f"{bill.name} (Cicilan {step_no}/{bill.total_installments})"
    else:
        desc = bill.name

    source_ref = f"{bill.id}:{due_date.isoformat()}"
    tx, created = post_transaction_with_status(
        db,
        owner_id,
        TransactionIn(
            date=pay_date,
            kind="expense",
            account_id=acc.id,
            amount=pay_amount,
            category_id=bill.category_id,
            description=desc,
        ),
        source="recurring",
        source_ref=source_ref,
    )

    log = existing_log
    resolved_ts = utc_now()
    if log:
        log.status = "paid"
        log.transaction_id = tx.id
        log.paid_amount = pay_amount
        log.resolved_at = resolved_ts
    else:
        db.add(
            RecurringBillLog(
                owner_id=owner_id,
                bill_id=bill.id,
                due_date=due_date,
                status="paid",
                transaction_id=tx.id,
                paid_amount=pay_amount,
                resolved_at=resolved_ts,
            )
        )

    completed = False
    if created:
        if bill.kind == "installment" and bill.total_installments is not None:
            bill.paid_installments = min(bill.total_installments, bill.paid_installments + 1)
            if bill.paid_installments >= bill.total_installments:
                bill.active = False
                completed = True
            elif due_date >= bill.next_due_date:
                bill.next_due_date = advance_due_date(due_date, bill.frequency, bill.due_day)
        elif due_date >= bill.next_due_date:
            bill.next_due_date = advance_due_date(due_date, bill.frequency, bill.due_day)
    else:
        completed = not bill.active

    db.flush()
    return {
        "bill": _single_serialized(db, owner_id, bill),
        "transaction_id": tx.id,
        "amount": pay_amount,
        "account_name": acc.name,
        "completed": completed,
        "paid_due_date": due_date.isoformat(),
        "already_processed": not created,
        "existing_status": "paid" if not created else None,
    }


def skip_recurring_bill(
    db: Session,
    owner_id: str,
    key: str,
    *,
    expected_due_date: date | None = None,
) -> dict:
    """Skip the current scheduled occurrence without posting a transaction or advancing paid_installments."""
    lock_owner(db, owner_id)
    bill = owned(db, RecurringBill, owner_id, key)

    if expected_due_date is None and not bill.active:
        fail("Tagihan ini sudah selesai atau sedang dijeda.")

    due_date = expected_due_date or bill.next_due_date
    existing_log = db.scalar(
        select(RecurringBillLog).where(
            RecurringBillLog.owner_id == owner_id,
            RecurringBillLog.bill_id == bill.id,
            RecurringBillLog.due_date == due_date,
        )
    )
    if existing_log and existing_log.status in ("paid", "skipped"):
        return {
            "bill": _single_serialized(db, owner_id, bill),
            "skipped_due_date": due_date.isoformat(),
            "already_processed": True,
            "existing_status": existing_log.status,
        }

    if not bill.active:
        fail("Tagihan ini sudah selesai atau sedang dijeda.")

    log = existing_log
    resolved_ts = utc_now()
    if log:
        log.status = "skipped"
        log.resolved_at = resolved_ts
    else:
        db.add(
            RecurringBillLog(
                owner_id=owner_id,
                bill_id=bill.id,
                due_date=due_date,
                status="skipped",
                resolved_at=resolved_ts,
            )
        )

    if due_date >= bill.next_due_date:
        bill.next_due_date = advance_due_date(due_date, bill.frequency, bill.due_day)
    db.flush()
    return {
        "bill": _single_serialized(db, owner_id, bill),
        "skipped_due_date": due_date.isoformat(),
        "already_processed": False,
        "existing_status": None,
    }


def list_due_bills_for_insights(serialized_bills: list[dict]) -> list[dict]:
    """Select active overdue or due-soon bills for Smart Insights & Daily Recap."""
    return [b for b in serialized_bills if b.get("active") and b.get("status") in ("overdue", "due_soon")]
