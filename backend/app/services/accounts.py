"""Account balance calculation (batched), active reserves, and account CRUD."""
from datetime import date, datetime
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from ..core.db import lock_owner
from ..models import (
    Account,
    Allocation,
    AssetValuation,
    Entry,
    Evidence,
    RecurringBill,
    Reserve,
    ReserveMovement,
    Split,
    Transaction,
    UserSettings,
)
from ..schemas import AccountEdit, AccountIn, AccountReconcileIn, AssetValuationIn, TransactionIn
from .common import columns, fail, owned, rows

ASSET_ACCOUNT_KINDS = frozenset({"investment", "gold", "deposit", "asset"})


def is_asset_account(account: Account) -> bool:
    return (account.kind or "wallet").lower() in ASSET_ACCOUNT_KINDS


def balance(db: Session, account: Account, as_of: date | None = None) -> int | None:
    if account.opening_date is None or (as_of and as_of < account.opening_date):
        return None
    query = (
        select(func.sum(Entry.delta))
        .select_from(Entry)
        .join(Transaction, Transaction.id == Entry.transaction_id)
        .where(
            Entry.owner_id == account.owner_id,
            Transaction.owner_id == account.owner_id,
            Entry.account_id == account.id,
            Transaction.date >= account.opening_date,
        )
    )
    if as_of:
        query = query.where(Transaction.date <= as_of)
    return (account.opening_balance or 0) + int(db.scalar(query) or 0)


def batch_balances(
    db: Session,
    owner_id: str,
    accounts: list[Account],
    as_of: date | None = None,
) -> dict[str, int | None]:
    """Compute balances for all accounts of an owner in a single grouped SQL query."""
    if not accounts:
        return {}
    query = (
        select(Entry.account_id, func.coalesce(func.sum(Entry.delta), 0))
        .select_from(Entry)
        .join(Transaction, Transaction.id == Entry.transaction_id)
        .join(Account, Account.id == Entry.account_id)
        .where(
            Entry.owner_id == owner_id,
            Transaction.owner_id == owner_id,
            Account.owner_id == owner_id,
            Account.opening_date.is_not(None),
            Transaction.date >= Account.opening_date,
        )
        .group_by(Entry.account_id)
    )
    if as_of:
        query = query.where(Transaction.date <= as_of)
    deltas = {acc_id: int(total) for acc_id, total in db.execute(query).all()}
    result: dict[str, int | None] = {}
    for acc in accounts:
        if acc.opening_date is None or (as_of and as_of < acc.opening_date):
            result[acc.id] = None
        else:
            result[acc.id] = (acc.opening_balance or 0) + deltas.get(acc.id, 0)
    return result


def batch_reserved_totals(db: Session, owner_id: str, day: date) -> dict[str, int]:
    """Compute active reserved amounts per account (scheme + direct goal reserves) in one grouped SQL query."""
    query = (
        select(Reserve.account_id, func.coalesce(func.sum(Reserve.remaining), 0))
        .outerjoin(Allocation, Allocation.id == Reserve.application_id)
        .where(
            Reserve.owner_id == owner_id,
            Reserve.remaining > 0,
            (Reserve.application_id.is_(None)) | (Allocation.date <= day),
            (Reserve.expires.is_(None)) | (Reserve.expires > day),
        )
        .group_by(Reserve.account_id)
    )
    return {acc_id: int(total) for acc_id, total in db.execute(query).all()}


def batch_account_tx_counts(db: Session, owner_id: str) -> dict[str, int]:
    """Count distinct transactions per account in a single SQL query via account_entries."""
    query = (
        select(Entry.account_id, func.count(func.distinct(Entry.transaction_id)))
        .where(Entry.owner_id == owner_id)
        .group_by(Entry.account_id)
    )
    return {acc_id: int(cnt) for acc_id, cnt in db.execute(query).all()}


def account_tx_count(db: Session, owner_id: str, account_id: str) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(Transaction)
            .where(
                Transaction.owner_id == owner_id,
                or_(Transaction.account_id == account_id, Transaction.to_account_id == account_id),
            )
        )
        or 0
    )


def active_reserves(db: Session, owner_id: str, account_id: str, day: date):
    return db.scalars(
        select(Reserve)
        .outerjoin(Allocation, Allocation.id == Reserve.application_id)
        .where(
            Reserve.owner_id == owner_id,
            Reserve.account_id == account_id,
            Reserve.remaining > 0,
            (Reserve.application_id.is_(None)) | (Allocation.date <= day),
            (Reserve.expires.is_(None)) | (Reserve.expires > day),
        )
        .order_by(Allocation.date.asc().nullslast(), Reserve.id)
    ).all()


def batch_asset_market_values(
    db: Session,
    owner_id: str,
    accounts_list: list[Account],
    as_of: date,
) -> dict[str, dict]:
    """Resolve latest mark-to-market value (+ post-valuation flows via SQL GROUP BY) in O(1) queries."""
    asset_ids = [a.id for a in accounts_list if is_asset_account(a)]
    if not asset_ids:
        return {}
    val_rows = db.execute(
        select(
            AssetValuation.account_id,
            AssetValuation.valued_at,
            AssetValuation.market_value,
            AssetValuation.note,
            AssetValuation.created_at,
        )
        .where(
            AssetValuation.owner_id == owner_id,
            AssetValuation.account_id.in_(asset_ids),
            AssetValuation.valued_at <= as_of,
        )
        .order_by(AssetValuation.valued_at.desc(), AssetValuation.created_at.desc())
    ).all()
    latest_by_acc: dict[str, tuple[date, int, str, datetime]] = {}
    for acc_id, v_date, mv, note, created_at in val_rows:
        if acc_id not in latest_by_acc:
            latest_by_acc[acc_id] = (v_date, int(mv), note or "", created_at)
    if not latest_by_acc:
        return {}

    per_acc_conds = []
    for acc_id, (v_date, _mv, _note, v_created) in latest_by_acc.items():
        after_date = Transaction.date > v_date
        if v_created is not None:
            after_clause = or_(after_date, (Transaction.date == v_date) & (Transaction.created_at > v_created))
        else:
            after_clause = after_date
        per_acc_conds.append((Entry.account_id == acc_id) & after_clause)

    flow_rows = db.execute(
        select(Entry.account_id, func.coalesce(func.sum(Entry.delta), 0))
        .join(Transaction, Transaction.id == Entry.transaction_id)
        .where(
            Entry.owner_id == owner_id,
            Transaction.owner_id == owner_id,
            Transaction.date <= as_of,
            or_(*per_acc_conds),
        )
        .group_by(Entry.account_id)
    ).all()
    post_flows: dict[str, int] = {acc_id: int(total or 0) for acc_id, total in flow_rows}

    out: dict[str, dict] = {}
    for acc_id, (v_date, mv, note, _created_at) in latest_by_acc.items():
        effective_mv = max(0, mv + post_flows.get(acc_id, 0))
        out[acc_id] = {
            "market_value": effective_mv,
            "raw_market_value": mv,
            "valuation_date": v_date.isoformat(),
            "valuation_note": note,
        }
    return out


def list_accounts_with_stats(
    db: Session,
    owner_id: str,
    as_of: date,
    preloaded_accounts: list[Account] | None = None,
) -> list[dict]:
    accounts_list = preloaded_accounts if preloaded_accounts is not None else list(rows(db, Account, owner_id))
    balances = batch_balances(db, owner_id, accounts_list, as_of)
    reserves = batch_reserved_totals(db, owner_id, as_of)
    tx_counts = batch_account_tx_counts(db, owner_id)
    valuations = batch_asset_market_values(db, owner_id, accounts_list, as_of)
    result = []
    for account in accounts_list:
        money = balances.get(account.id)
        reserved = reserves.get(account.id, 0)
        asset_flag = is_asset_account(account)
        val_info = valuations.get(account.id) if asset_flag else None
        market_val = (val_info["market_value"] if val_info else money) if asset_flag else None
        unrealized_gain = (
            (market_val - money)
            if (asset_flag and market_val is not None and money is not None)
            else None
        )
        result.append(
            {
                **columns(account),
                "balance": money,
                "reserved": reserved,
                "free_balance": money - reserved if money is not None else None,
                "tx_count": tx_counts.get(account.id, 0),
                "is_asset": asset_flag,
                "cost_basis": money if asset_flag else None,
                "market_value": market_val,
                "unrealized_gain": unrealized_gain,
                "valuation_date": val_info["valuation_date"] if val_info else None,
            }
        )
    return result


def list_asset_valuations(db: Session, owner_id: str, key: str) -> list[dict]:
    account = owned(db, Account, owner_id, key)
    rows_val = list(
        db.scalars(
            select(AssetValuation)
            .where(AssetValuation.owner_id == owner_id, AssetValuation.account_id == account.id)
            .order_by(AssetValuation.valued_at.desc(), AssetValuation.created_at.desc())
        ).all()
    )
    return [
        {
            "id": v.id,
            "account_id": v.account_id,
            "valued_at": v.valued_at.isoformat(),
            "market_value": int(v.market_value),
            "note": v.note,
            "created_at": v.created_at.isoformat(),
        }
        for v in rows_val
    ]


def record_asset_valuation(
    db: Session,
    owner_id: str,
    key: str,
    data: AssetValuationIn,
    as_of: date,
) -> dict:
    lock_owner(db, owner_id)
    account = owned(db, Account, owner_id, key)
    if not is_asset_account(account):
        fail("Valuasi nilai pasar hanya untuk akun aset/investasi. Untuk dompet kas likuid, gunakan Opname Saldo.")
    val_date = data.valued_at or as_of
    if val_date > as_of:
        fail("Tanggal valuasi nilai pasar tidak boleh di masa depan.")
    if account.opening_date is not None and val_date < account.opening_date:
        fail("Tanggal valuasi nilai pasar tidak boleh sebelum tanggal saldo awal akun.")
    entry = AssetValuation(
        owner_id=owner_id,
        account_id=account.id,
        valued_at=val_date,
        market_value=data.market_value,
        note=(data.note or "").strip()[:300],
    )
    db.add(entry)
    db.flush()
    stats = list_accounts_with_stats(db, owner_id, as_of, preloaded_accounts=[account])[0]
    return {
        "valuation": {
            "id": entry.id,
            "account_id": entry.account_id,
            "valued_at": entry.valued_at.isoformat(),
            "market_value": int(entry.market_value),
            "note": entry.note,
            "created_at": entry.created_at.isoformat(),
        },
        "account": stats,
    }


def delete_asset_valuation(db: Session, owner_id: str, key: str, valuation_id: str) -> None:
    lock_owner(db, owner_id)
    account = owned(db, Account, owner_id, key)
    entry = owned(db, AssetValuation, owner_id, valuation_id)
    if entry.account_id != account.id:
        fail("Valuasi tidak terkait dengan akun ini.")
    db.delete(entry)
    db.flush()


def create_account(db: Session, owner_id: str, data: AccountIn, as_of: date) -> dict:
    lock_owner(db, owner_id)
    obj = Account(owner_id=owner_id, **data.model_dump(exclude={"code"}), code=data.code or str(uuid4()))
    db.add(obj)
    db.flush()
    return list_accounts_with_stats(db, owner_id, as_of, preloaded_accounts=[obj])[0]


def update_account_with_stats(db: Session, owner_id: str, key: str, data: AccountEdit, as_of: date) -> dict:
    obj = edit_account(db, owner_id, key, data)
    return list_accounts_with_stats(db, owner_id, as_of, preloaded_accounts=[obj])[0]


def edit_account(db: Session, owner_id: str, key: str, data: AccountEdit) -> Account:
    lock_owner(db, owner_id)
    account = owned(db, Account, owner_id, key)
    if data.name is not None:
        account.name = data.name
    if data.code is not None:
        account.code = data.code
    if data.kind is not None:
        account.kind = data.kind
    if "account_number" in data.model_fields_set:
        account.account_number = data.account_number
    if data.clear_opening:
        account.opening_date = None
        account.opening_balance = None
    elif data.opening_date is not None and data.opening_balance is not None:
        account.opening_date = data.opening_date
        account.opening_balance = data.opening_balance
    db.flush()
    return account


def reconcile_account(
    db: Session,
    owner_id: str,
    key: str,
    data: AccountReconcileIn,
    as_of: date,
) -> dict:
    """Reconcile a wallet to its actual real-world balance via adjustment transaction or opening balance correction."""
    from .transactions import post_transaction

    lock_owner(db, owner_id)
    account = owned(db, Account, owner_id, key)
    tx_date = data.date or as_of
    if tx_date > as_of:
        fail("Tanggal opname saldo tidak boleh di masa depan.")
    if is_asset_account(account) and data.mode == "transaction":
        fail("Akun aset/investasi tidak memakai Transaksi Penyesuaian. Gunakan Perbarui Nilai Pasar atau Koreksi Saldo Awal.")

    if account.opening_date is None:
        if data.mode != "opening_balance":
            fail("Dompet belum memiliki saldo awal. Pilih mode Koreksi Saldo Awal untuk menetapkan saldo pertama.")
        existing_flow = int(
            db.scalar(
                select(func.coalesce(func.sum(Entry.delta), 0))
                .join(Transaction, Transaction.id == Entry.transaction_id)
                .where(
                    Entry.owner_id == owner_id,
                    Transaction.owner_id == owner_id,
                    Entry.account_id == account.id,
                    Transaction.date >= tx_date,
                    Transaction.date <= as_of,
                )
            )
            or 0
        )
        account.opening_date = tx_date
        account.opening_balance = data.actual_balance - existing_flow
        db.flush()
        stats = list_accounts_with_stats(db, owner_id, as_of, preloaded_accounts=[account])[0]
        return {
            "changed": True,
            "mode": "opening_balance",
            "delta": data.actual_balance,
            "previous_balance": None,
            "balance": stats["balance"],
            "transaction_id": None,
            "account": stats,
        }

    current_bal = balance(db, account, as_of)
    if current_bal is None:
        fail("Tanggal saldo awal dompet berada di masa depan. Sesuaikan tanggal saldo awal pada Edit Dompet.")

    delta = data.actual_balance - current_bal
    if delta == 0:
        stats = list_accounts_with_stats(db, owner_id, as_of, preloaded_accounts=[account])[0]
        return {
            "changed": False,
            "mode": data.mode,
            "delta": 0,
            "previous_balance": current_bal,
            "balance": current_bal,
            "transaction_id": None,
            "account": stats,
        }

    if data.mode == "opening_balance":
        account.opening_balance = (account.opening_balance or 0) + delta
        db.flush()
        stats = list_accounts_with_stats(db, owner_id, as_of, preloaded_accounts=[account])[0]
        return {
            "changed": True,
            "mode": "opening_balance",
            "delta": delta,
            "previous_balance": current_bal,
            "balance": stats["balance"],
            "transaction_id": None,
            "account": stats,
        }

    if tx_date < account.opening_date:
        fail("Tanggal penyesuaian tidak boleh sebelum tanggal saldo awal dompet.")

    tx_input = TransactionIn(
        date=tx_date,
        kind="income" if delta > 0 else "expense",
        account_id=account.id,
        amount=abs(delta),
        category_id=data.category_id,
        description=(data.description or "Penyesuaian saldo (Opname)").strip()[:500],
    )
    tx = post_transaction(db, owner_id, tx_input, source="reconcile")
    stats = list_accounts_with_stats(db, owner_id, as_of, preloaded_accounts=[account])[0]
    return {
        "changed": True,
        "mode": "transaction",
        "delta": delta,
        "previous_balance": current_bal,
        "balance": stats["balance"],
        "transaction_id": tx.id,
        "account": stats,
    }


def delete_account(
    db: Session,
    owner_id: str,
    key: str,
    transfer_to: str | None = None,
    cascade: bool = False,
) -> None:
    from .transactions import remove_transaction_records

    lock_owner(db, owner_id)
    account = owned(db, Account, owner_id, key)
    target: Account | None = None
    if transfer_to:
        if transfer_to == key:
            fail("Dompet tujuan pemindahan harus berbeda dari dompet yang dihapus.")
        target = owned(db, Account, owner_id, transfer_to)

    affected = db.scalars(
        select(Transaction).where(
            Transaction.owner_id == owner_id,
            or_(Transaction.account_id == key, Transaction.to_account_id == key),
        )
    ).all()

    if affected:
        if target is not None:
            deleted_target_delta = 0
            for tx in affected:
                if tx.kind == "transfer" and {tx.account_id, tx.to_account_id} == {key, target.id}:
                    if target.opening_date is not None and tx.date >= target.opening_date:
                        target_entry_delta = int(
                            db.scalar(
                                select(func.coalesce(func.sum(Entry.delta), 0)).where(
                                    Entry.owner_id == owner_id,
                                    Entry.transaction_id == tx.id,
                                    Entry.account_id == target.id,
                                )
                            )
                            or 0
                        )
                        deleted_target_delta += target_entry_delta
                    db.execute(delete(Entry).where(Entry.owner_id == owner_id, Entry.transaction_id == tx.id))
                    db.execute(delete(Split).where(Split.owner_id == owner_id, Split.transaction_id == tx.id))
                    if tx.fee and tx.fee > 0:
                        tx.kind = "expense"
                        tx.account_id = target.id
                        tx.to_account_id = None
                        tx.amount = tx.fee
                        tx.fee = 0
                        tx.description = tx.description or "Biaya transfer"
                        db.add(Entry(owner_id=owner_id, account_id=target.id, transaction_id=tx.id, delta=-tx.amount))
                        db.add(Split(owner_id=owner_id, transaction_id=tx.id, category_id=None, amount=tx.amount, role="fee"))
                        if target.opening_date is not None and tx.date >= target.opening_date:
                            # Fee expense entry (-tx.amount) replaces part of the removed delta.
                            deleted_target_delta += tx.amount
                    else:
                        db.execute(
                            update(Evidence)
                            .where(Evidence.owner_id == owner_id, Evidence.transaction_id == tx.id)
                            .values(transaction_id=None)
                        )
                        db.execute(
                            update(Transaction)
                            .where(Transaction.owner_id == owner_id, Transaction.original_id == tx.id)
                            .values(original_id=None)
                        )
                        db.execute(
                            delete(ReserveMovement).where(
                                ReserveMovement.owner_id == owner_id,
                                ReserveMovement.transaction_id == tx.id,
                            )
                        )
                        db.execute(
                            delete(Reserve).where(Reserve.owner_id == owner_id, Reserve.income_id == tx.id)
                        )
                        db.delete(tx)
                else:
                    if tx.account_id == key:
                        tx.account_id = target.id
                    if tx.to_account_id == key:
                        tx.to_account_id = target.id
                    db.execute(
                        update(Entry)
                        .where(Entry.owner_id == owner_id, Entry.transaction_id == tx.id, Entry.account_id == key)
                        .values(account_id=target.id)
                    )
            if deleted_target_delta != 0 and target.opening_date is not None:
                target.opening_balance = (target.opening_balance or 0) + deleted_target_delta
            db.execute(
                update(Reserve)
                .where(Reserve.owner_id == owner_id, Reserve.account_id == key)
                .values(account_id=target.id)
            )
        elif cascade:
            rank = {"refund": 0, "expense": 1, "transfer": 1, "income": 2}
            ordered = sorted(affected, key=lambda t: rank.get(t.kind, 1))
            for tx in ordered:
                remove_transaction_records(db, owner_id, tx, allow_cascade_reserves=True)
                db.flush()
            rem_reserve_ids = list(
                db.scalars(select(Reserve.id).where(Reserve.owner_id == owner_id, Reserve.account_id == key)).all()
            )
            if rem_reserve_ids:
                db.execute(
                    delete(ReserveMovement).where(
                        ReserveMovement.owner_id == owner_id,
                        ReserveMovement.reserve_id.in_(rem_reserve_ids),
                    )
                )
                db.execute(
                    delete(Reserve).where(Reserve.owner_id == owner_id, Reserve.id.in_(rem_reserve_ids))
                )
        else:
            raise HTTPException(
                409,
                "Dompet masih memiliki transaksi. Pilih dompet tujuan pemindahan atau hapus beserta seluruh transaksinya.",
            )
    elif target is not None:
        db.execute(
            update(Reserve)
            .where(Reserve.owner_id == owner_id, Reserve.account_id == key)
            .values(account_id=target.id)
        )
    else:
        rem_reserve_ids = list(
            db.scalars(select(Reserve.id).where(Reserve.owner_id == owner_id, Reserve.account_id == key)).all()
        )
        if rem_reserve_ids:
            db.execute(
                delete(ReserveMovement).where(
                    ReserveMovement.owner_id == owner_id,
                    ReserveMovement.reserve_id.in_(rem_reserve_ids),
                )
            )
            db.execute(delete(Reserve).where(Reserve.owner_id == owner_id, Reserve.id.in_(rem_reserve_ids)))

    target_ref = target.id if target is not None else None
    db.execute(
        update(UserSettings)
        .where(UserSettings.owner_id == owner_id, UserSettings.default_account_id == key)
        .values(default_account_id=target_ref)
    )
    db.execute(
        update(RecurringBill)
        .where(RecurringBill.owner_id == owner_id, RecurringBill.account_id == key)
        .values(account_id=target_ref)
    )
    db.execute(
        delete(AssetValuation).where(
            AssetValuation.owner_id == owner_id,
            AssetValuation.account_id == key,
        )
    )
    db.flush()
    db.delete(account)
    db.flush()
