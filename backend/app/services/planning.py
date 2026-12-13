"""Income allocation schemes, goals, and batched pot reserve summaries."""
import hashlib
import json
from collections import defaultdict
from datetime import date, datetime
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import case, delete, func, literal, select, update
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..core.db import lock_owner
from ..models import Account, Allocation, Category, Goal, Reserve, ReserveMovement, Scheme, Transaction
from ..schemas import ApplyIn, GoalEdit, GoalIn, GoalTransferIn, SchemeIn
from .accounts import active_reserves, balance, is_asset_account
from .calculations import cycle, divide
from .common import columns, fail, owned, rows


def today() -> date:
    return datetime.now(JAKARTA).date()


def _months_left(target_date: date, day: date) -> int:
    days_left = (target_date - day).days
    return max(1, (days_left + 29) // 30) if days_left > 0 else 1


def _goal_payload(
    goal: Goal, reserved: int, allocations: list[dict], day: date, set_aside_cycle: int | None = None
) -> dict:
    remaining_target = max(0, goal.target - reserved)
    percent = min(100, (reserved * 100 + goal.target // 2) // goal.target) if goal.target > 0 else 0
    monthly_suggestion: int | None = None
    if goal.target_date and remaining_target > 0:
        months_left = _months_left(goal.target_date, day)
        monthly_suggestion = (remaining_target + months_left - 1) // months_left
    extra: dict = {}
    if set_aside_cycle is not None:
        # Jatah tabungan siklus ini: yang sudah disisihkan siklus ini, atau saran setoran dihitung dari sisa
        # target sebelum setoran siklus ini (supaya menyisihkan tidak menurunkan jatahnya), mana yang lebih besar.
        cycle_plan = set_aside_cycle
        if goal.target_date:
            remaining_before = max(0, goal.target - (reserved - set_aside_cycle))
            if remaining_before > 0:
                months_left = _months_left(goal.target_date, day)
                cycle_plan = max(cycle_plan, (remaining_before + months_left - 1) // months_left)
        extra = {"set_aside_cycle": set_aside_cycle, "cycle_plan": cycle_plan}
    return {
        **columns(goal),
        "reserved": reserved,
        "remaining_target": remaining_target,
        "percent": percent,
        "monthly_suggestion": monthly_suggestion,
        "allocations": allocations,
        **extra,
    }


def list_goals_with_reserves(
    db: Session,
    owner_id: str,
    as_of: date | None = None,
    *,
    accounts_map: dict[str, Account] | None = None,
    cycle: tuple[date, date] | None = None,
) -> list[dict]:
    """Goals with their reserved totals. With `cycle`, each goal also carries `set_aside_cycle` (amount set aside
    in that cycle and still kept) and `cycle_plan` (this cycle's savings share for the month plan), in the same query."""
    day = as_of or today()
    goal_rows = list(rows(db, Goal, owner_id))
    if not goal_rows:
        return []
    acc_names = (
        {aid: acc.name for aid, acc in accounts_map.items()}
        if accounts_map is not None
        else {a.id: a.name for a in rows(db, Account, owner_id)}
    )
    in_cycle = (
        case((Reserve.created_on.between(cycle[0], cycle[1]), Reserve.remaining), else_=0)
        if cycle
        else literal(0)
    )
    grouped = db.execute(
        select(
            Reserve.goal_id,
            Reserve.account_id,
            func.coalesce(func.sum(Reserve.remaining), 0),
            func.coalesce(func.sum(in_cycle), 0),
        )
        .where(Reserve.owner_id == owner_id, Reserve.goal_id.is_not(None), Reserve.remaining > 0)
        .group_by(Reserve.goal_id, Reserve.account_id)
    ).all()
    totals: dict[str, int] = defaultdict(int)
    cycle_totals: dict[str, int] = defaultdict(int)
    allocs_by_goal: dict[str, list[dict]] = defaultdict(list)
    for goal_id, acc_id, amt, cycle_amt in grouped:
        val = int(amt or 0)
        if val <= 0 or not goal_id:
            continue
        totals[goal_id] += val
        cycle_totals[goal_id] += int(cycle_amt or 0)
        allocs_by_goal[goal_id].append(
            {
                "account_id": acc_id,
                "account_name": acc_names.get(acc_id, "Dompet"),
                "amount": val,
            }
        )
    return [
        _goal_payload(
            g,
            totals.get(g.id, 0),
            sorted(allocs_by_goal.get(g.id, []), key=lambda item: -item["amount"]),
            day,
            cycle_totals.get(g.id, 0) if cycle else None,
        )
        for g in goal_rows
    ]


def delete_goal_item(db: Session, owner_id: str, key: str) -> None:
    lock_owner(db, owner_id)
    obj = owned(db, Goal, owner_id, key)
    # Direct goal reserves (application_id IS NULL) are released cleanly back to free wallet balance.
    direct_ids = list(
        db.scalars(
            select(Reserve.id).where(
                Reserve.owner_id == owner_id,
                Reserve.goal_id == obj.id,
                Reserve.application_id.is_(None),
            )
        ).all()
    )
    if direct_ids:
        db.execute(
            delete(ReserveMovement).where(
                ReserveMovement.owner_id == owner_id,
                ReserveMovement.reserve_id.in_(direct_ids),
            )
        )
        db.execute(delete(Reserve).where(Reserve.owner_id == owner_id, Reserve.id.in_(direct_ids)))
    # Scheme-origin reserves stay intact with goal_id unlinked to preserve scheme audit history.
    db.execute(
        update(Reserve)
        .where(
            Reserve.owner_id == owner_id,
            Reserve.goal_id == obj.id,
            Reserve.application_id.is_not(None),
        )
        .values(goal_id=None)
    )
    db.delete(obj)
    db.flush()


def update_goal_item(db: Session, owner_id: str, key: str, data: GoalEdit) -> dict:
    lock_owner(db, owner_id)
    obj = owned(db, Goal, owner_id, key)
    if data.name is not None:
        obj.name = data.name
    if data.target is not None:
        obj.target = data.target
    if data.clear_target_date:
        obj.target_date = None
    elif "target_date" in data.model_fields_set:
        obj.target_date = data.target_date
    db.flush()
    return next(g for g in list_goals_with_reserves(db, owner_id) if g["id"] == obj.id)


def allocate_goal_funds(db: Session, owner_id: str, key: str, data: GoalTransferIn) -> dict:
    """Directly set aside free balance from a liquid wallet into a savings goal envelope."""
    lock_owner(db, owner_id)
    goal = owned(db, Goal, owner_id, key)
    account = owned(db, Account, owner_id, data.account_id)
    if is_asset_account(account):
        fail("Target tabungan hanya dapat mengambil dana dari dompet kas likuid, bukan akun aset/investasi.")
    day = today()
    account_balance = balance(db, account, day)
    if account_balance is None:
        fail("Atur saldo awal dompet terlebih dahulu sebelum menyisihkan dana ke target.")
    reserved_now = sum(r.remaining for r in active_reserves(db, owner_id, account.id, day))
    free_now = account_balance - reserved_now
    if data.amount > free_now:
        avail_label = f"Rp{max(0, free_now):,}".replace(",", ".")
        fail(f"Saldo bebas {account.name} tidak mencukupi (tersedia {avail_label}).")
    db.add(
        Reserve(
            owner_id=owner_id,
            application_id=None,
            scheme_id=None,
            income_id=None,
            account_id=account.id,
            goal_id=goal.id,
            pot_name=goal.name,
            amount=data.amount,
            remaining=data.amount,
            category_ids=[],
            expires=None,
            created_on=day,
        )
    )
    db.flush()
    return next(g for g in list_goals_with_reserves(db, owner_id, day) if g["id"] == goal.id)


def release_goal_funds(db: Session, owner_id: str, key: str, data: GoalTransferIn) -> dict:
    """Release reserved funds from a savings goal back into the wallet's free balance."""
    lock_owner(db, owner_id)
    goal = owned(db, Goal, owner_id, key)
    account = owned(db, Account, owner_id, data.account_id)
    open_reserves = list(
        db.scalars(
            select(Reserve)
            .where(
                Reserve.owner_id == owner_id,
                Reserve.goal_id == goal.id,
                Reserve.account_id == account.id,
                Reserve.remaining > 0,
            )
            # Tarik dari setoran terbaru dulu, supaya menarik dana siklus ini membatalkan setoran siklus ini.
            .order_by(Reserve.application_id.is_not(None), Reserve.created_on.is_(None), Reserve.created_on.desc(), Reserve.id)
        ).all()
    )
    avail = sum(r.remaining for r in open_reserves)
    if data.amount > avail:
        avail_label = f"Rp{avail:,}".replace(",", ".")
        fail(f"Dana target pada {account.name} tidak mencukupi (tersimpan {avail_label}).")
    left = data.amount
    for r in open_reserves:
        if left <= 0:
            break
        take = min(r.remaining, left)
        if r.application_id is None and take == r.remaining:
            has_mv = db.scalar(
                select(ReserveMovement.id)
                .where(ReserveMovement.owner_id == owner_id, ReserveMovement.reserve_id == r.id)
                .limit(1)
            )
            if not has_mv:
                db.delete(r)
            else:
                r.remaining = 0
        else:
            r.remaining -= take
        left -= take
    db.flush()
    return next(g for g in list_goals_with_reserves(db, owner_id) if g["id"] == goal.id)


def delete_scheme_item(db: Session, owner_id: str, key: str) -> None:
    lock_owner(db, owner_id)
    obj = owned(db, Scheme, owner_id, key)
    used = db.scalar(
        select(Allocation.id).where(Allocation.owner_id == owner_id, Allocation.scheme_id == obj.id).limit(1)
    )
    if used:
        raise HTTPException(409, "Skema yang sudah pernah diterapkan tidak dapat dihapus agar riwayat alokasi tetap utuh.")
    db.delete(obj)
    db.flush()


def list_schemes_with_pots(db: Session, owner_id: str, as_of: date | None = None) -> list[dict]:
    day = as_of or today()
    scheme_rows = list(rows(db, Scheme, owner_id))
    if not scheme_rows:
        return []
    pots_by_scheme: dict[str, list[dict]] = defaultdict(list)
    totals = db.execute(
        select(
            Reserve.scheme_id,
            Reserve.pot_name,
            func.coalesce(func.sum(Reserve.amount), 0),
            func.coalesce(func.sum(Reserve.remaining), 0),
        )
        .join(Allocation, Allocation.id == Reserve.application_id)
        .where(
            Reserve.owner_id == owner_id,
            Allocation.date <= day,
            (Reserve.expires.is_(None)) | (Reserve.expires > day),
        )
        .group_by(Reserve.scheme_id, Reserve.pot_name)
    ).all()
    for scheme_id, pot_name, amount, remaining in totals:
        amt = int(amount)
        rem = int(remaining)
        pots_by_scheme[scheme_id].append(
            {"name": pot_name, "allocated": amt, "used": amt - rem, "remaining": rem}
        )
    return [{**columns(s), "pots": pots_by_scheme.get(s.id, [])} for s in scheme_rows]


def validate_scheme(db: Session, owner_id: str, payload: SchemeIn) -> None:
    seen = set()
    names = set()
    remainder = percent = 0
    for rule in payload.rules:
        if rule.name.casefold() in names:
            fail("Nama pos harus unik.")
        names.add(rule.name.casefold())
        if rule.mode == "percent":
            percent += rule.value
        elif rule.mode == "remainder":
            remainder += 1
            if rule.value:
                fail("Nilai pos sisa dihitung otomatis.")
        if rule.goal_id:
            owned(db, Goal, owner_id, rule.goal_id)
        for category_id in rule.category_ids:
            cat = owned(db, Category, owner_id, category_id)
            if category_id in seen or cat.kind != "expense":
                fail("Pilih satu pos per kategori pengeluaran.")
            seen.add(category_id)
    if remainder > 1 or percent > 100:
        fail("Hanya satu pos sisa dan total persentase maksimal 100%.")


def create_goal_item(db: Session, owner_id: str, data: GoalIn) -> dict:
    lock_owner(db, owner_id)
    obj = Goal(owner_id=owner_id, **data.model_dump())
    db.add(obj)
    db.flush()
    return _goal_payload(obj, 0, [], today())


def create_scheme_item(db: Session, owner_id: str, data: SchemeIn) -> dict:
    lock_owner(db, owner_id)
    validate_scheme(db, owner_id, data)
    obj = Scheme(owner_id=owner_id, **data.model_dump(exclude={"code"}), code=data.code or str(uuid4()))
    db.add(obj)
    db.flush()
    return columns(obj)


def update_scheme_item(db: Session, owner_id: str, key: str, data: SchemeIn) -> dict:
    lock_owner(db, owner_id)
    obj = owned(db, Scheme, owner_id, key)
    validate_scheme(db, owner_id, data)
    obj.name, obj.cycle_day, obj.rules = data.name, data.cycle_day, data.model_dump()["rules"]
    db.flush()
    return columns(obj)


def plan_allocation(db: Session, owner_id: str, scheme_id: str, data: ApplyIn, persist: bool = False) -> dict:
    if persist:
        lock_owner(db, owner_id)
    scheme = owned(db, Scheme, owner_id, scheme_id)
    signature = {"income_ids": sorted(set(data.income_ids)), "date": data.date.isoformat(), "scheme_id": scheme_id}
    if len(signature["income_ids"]) != len(data.income_ids):
        fail("Pemasukan tidak boleh dipilih dua kali.")
    previous = db.scalar(
        select(Allocation).where(Allocation.owner_id == owner_id, Allocation.request_id == data.request_id)
    )
    if previous:
        if previous.snapshot.get("input") != signature:
            fail("Kode konfirmasi telah digunakan untuk pembagian lain.")
        return previous.snapshot["result"]

    period, expires = cycle(scheme.cycle_day, data.date)
    current = today()
    if persist and not period <= current < expires:
        fail("Penerapan alokasi hanya tersedia pada siklus berjalan.")
    if persist and data.date > current:
        fail("Tanggal penerapan tidak boleh berada di masa depan.")
    sources = []
    free: dict[str, int] = {}
    for key in signature["income_ids"]:
        tx = owned(db, Transaction, owner_id, key)
        account = owned(db, Account, owner_id, tx.account_id)
        if tx.kind != "income" or tx.date > data.date or not account.opening_date or tx.date < account.opening_date:
            fail("Pilih pemasukan setelah tanggal acuan pada dompet dengan saldo terverifikasi.")
        if account.id not in free:
            def available(day: date) -> int:
                account_balance = balance(db, account, day)
                if account_balance is None:
                    return 0
                return max(0, account_balance - sum(r.remaining for r in active_reserves(db, owner_id, account.id, day)))

            free[account.id] = min(available(data.date), available(current))
        consumed = int(
            db.scalar(select(func.sum(Reserve.amount)).where(Reserve.owner_id == owner_id, Reserve.income_id == key))
            or 0
        )
        amount = min(max(0, tx.amount - consumed), free[account.id])
        if amount:
            sources.append([tx, amount])
            free[account.id] -= amount
    basis = sum(value for _, value in sources)
    if not basis:
        fail("Tidak ada dana bebas dari pemasukan yang dipilih.")
    fixed_totals = db.execute(
        select(Reserve.pot_name, func.sum(Reserve.amount))
        .join(Allocation, Reserve.application_id == Allocation.id)
        .where(
            Reserve.owner_id == owner_id,
            Allocation.owner_id == owner_id,
            Allocation.scheme_id == scheme_id,
            Allocation.cycle_start == period,
        )
        .group_by(Reserve.pot_name)
    ).all()
    used_fixed = {name: int(amount) for name, amount in fixed_totals}
    values, left = divide(basis, scheme.rules, used_fixed)
    result = {
        "basis": basis,
        "remaining": left,
        "applicable": left >= 0,
        "items": [{"name": rule["name"], "amount": val} for rule, val in zip(scheme.rules, values)],
    }
    revision_data = [signature, scheme.rules, result, [(tx.id, value) for tx, value in sources]]
    result["revision"] = hashlib.sha256(json.dumps(revision_data, sort_keys=True).encode()).hexdigest()
    if not persist:
        return result
    if left < 0:
        fail("Rencana melebihi saldo bebas. Sesuaikan aturan terlebih dahulu.")
    if data.revision != result["revision"]:
        raise HTTPException(409, "Buka pratinjau terbaru dan konfirmasi kembali.")
    application = Allocation(
        owner_id=owner_id,
        scheme_id=scheme_id,
        date=data.date,
        cycle_start=period,
        request_id=data.request_id,
        snapshot={"input": signature, "result": result, "rules": scheme.rules},
    )
    db.add(application)
    db.flush()
    index = 0
    for rule, needed in zip(scheme.rules, values):
        while needed:
            tx, avail = sources[index]
            take = min(avail, needed)
            db.add(
                Reserve(
                    owner_id=owner_id,
                    application_id=application.id,
                    scheme_id=scheme.id,
                    income_id=tx.id,
                    account_id=tx.account_id,
                    pot_name=rule["name"],
                    goal_id=rule.get("goal_id"),
                    amount=take,
                    remaining=take,
                    category_ids=rule.get("category_ids", []),
                    expires=None if rule.get("rollover") or rule.get("goal_id") else expires,
                    created_on=data.date,
                )
            )
            needed -= take
            sources[index][1] -= take
            if sources[index][1] == 0:
                index += 1
    db.flush()
    return result
