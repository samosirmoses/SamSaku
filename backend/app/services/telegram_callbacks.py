"""Telegram inline keyboard callback state machine (read-only lock-free menus & resilient write mutations)."""
from datetime import date, datetime

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select

from ..core.config import JAKARTA
from ..core.db import lock_owner
from ..core.realtime import notify as realtime_notify
from ..models import Account, Category, Evidence, RecurringBill, Transaction
from ..schemas import TransactionIn
from .accounts import balance
from .bills import pay_recurring_bill, skip_recurring_bill
from .common import owned
from .jobs import get_job
from .telegram_api import (
    MAX_TX_AMOUNT,
    _fmt_rp,
    _format_saved_text,
    _prepare_tx_payload,
    _resolve_prefixed,
    _saved_tx_buttons,
    reply,
)
from .transactions import delete_transaction, post_transaction_with_status, splits as tx_splits, update_transaction


def _tx_to_input(
    db,
    tx: Transaction,
    *,
    account_id: str | None = None,
    category_id: str | None = None,
    replace_category: bool = False,
) -> TransactionIn:
    payload = {
        "date": tx.date,
        "kind": tx.kind,
        "account_id": account_id or tx.account_id,
        "amount": tx.amount,
        "description": tx.description,
        "merchant_id": tx.merchant_id,
        "to_account_id": tx.to_account_id,
        "fee": tx.fee,
        "original_id": tx.original_id,
    }
    if replace_category:
        payload["category_id"] = category_id
        payload["splits"] = []
    else:
        existing_splits = [s for s in tx_splits(db, tx) if s.role != "fee"]
        if len(existing_splits) > 1 and all(s.category_id for s in existing_splits):
            payload["category_id"] = None
            payload["splits"] = [{"category_id": s.category_id, "amount": abs(s.amount)} for s in existing_splits]
        else:
            payload["category_id"] = tx.category_id
            payload["splits"] = []
    return TransactionIn.model_validate(payload)


def _alert(callback_id: str, text: str) -> dict:
    return {
        "method": "answerCallbackQuery",
        "callback_query_id": callback_id,
        "text": text[:180],
        "show_alert": True,
    }


def _handle_bill_callback(db, owner_id: str, action: str, parts: list[str], callback_id: str, chat_id, msg_id) -> dict:
    bill_prefix, due_iso = parts[1], parts[2]
    try:
        expected_due = date.fromisoformat(due_iso)
    except ValueError:
        return {"method": "answerCallbackQuery", "callback_query_id": callback_id, "text": "Tanggal tagihan tidak valid."}

    lock_owner(db, owner_id)
    bill = _resolve_prefixed(db, RecurringBill, owner_id, bill_prefix)
    if not bill:
        db.rollback()
        return {
            "method": "editMessageText",
            "chat_id": chat_id,
            "message_id": msg_id,
            "text": "Jadwal tagihan tidak ditemukan atau sudah dihapus.",
        }

    if action == "bpay":
        try:
            res = pay_recurring_bill(db, owner_id, bill.id, expected_due_date=expected_due)
            db.commit()
        except HTTPException as exc:
            db.rollback()
            return _alert(callback_id, str(exc.detail))
        if res.get("already_processed"):
            label = "sudah ditandai lunas" if res.get("existing_status") == "paid" else "sudah dilewati"
            return {
                "method": "editMessageText",
                "chat_id": chat_id,
                "message_id": msg_id,
                "text": f"✓ Tagihan {bill.name} ({due_iso}) {label} sebelumnya.",
            }
        realtime_notify(owner_id, "bill:paid", f"Tagihan lunas via Telegram: {bill.name}")
        if res.get("completed"):
            b_info = res["bill"]
            text = (
                f"🎉 Cicilan lunas seluruhnya!\n"
                f"{b_info['name']} ({b_info['paid_installments']}/{b_info['total_installments']}) · "
                f"−{_fmt_rp(res['amount'])} · {res['account_name']}"
            )
        else:
            text = (
                f"✓ Tagihan lunas tercatat · {bill.name}\n"
                f"−{_fmt_rp(res['amount'])} · {res['account_name']}\n"
                f"Jatuh tempo berikutnya: {res['bill']['next_due_date']}"
            )
        return {"method": "editMessageText", "chat_id": chat_id, "message_id": msg_id, "text": text}

    try:
        res = skip_recurring_bill(db, owner_id, bill.id, expected_due_date=expected_due)
        db.commit()
    except HTTPException as exc:
        db.rollback()
        return _alert(callback_id, str(exc.detail))
    if res.get("already_processed"):
        return {
            "method": "editMessageText",
            "chat_id": chat_id,
            "message_id": msg_id,
            "text": f"Tagihan {bill.name} ({due_iso}) sudah diproses sebelumnya.",
        }
    realtime_notify(owner_id, "bill:skipped", f"Tagihan dilewati via Telegram: {bill.name}")
    return {
        "method": "editMessageText",
        "chat_id": chat_id,
        "message_id": msg_id,
        "text": f"⏭️ Tagihan dilewati · {bill.name} ({due_iso})\nJadwal berikutnya: {res['bill']['next_due_date']}",
    }


def _handle_readonly_tx_menu(db, owner_id: str, action: str, tx_key: str, callback_id: str, chat_id, msg_id) -> dict:
    """Display saved summary, category picker, or wallet picker WITHOUT acquiring lock_owner."""
    tx = db.scalar(select(Transaction).where(Transaction.owner_id == owner_id, Transaction.id == tx_key))
    if not tx:
        return {"method": "editMessageText", "chat_id": chat_id, "message_id": msg_id, "text": "Transaksi sudah dihapus."}
    if action == "bk":
        return {
            "method": "editMessageText",
            "chat_id": chat_id,
            "message_id": msg_id,
            "text": _format_saved_text(db, owner_id, tx),
            "reply_markup": {"inline_keyboard": _saved_tx_buttons(tx)},
        }
    if action == "chcat":
        wanted = "income" if tx.kind == "income" else "expense"
        cats = list(
            db.scalars(
                select(Category)
                .where(Category.owner_id == owner_id, Category.kind == wanted, Category.archived.is_(False))
                .order_by(Category.name)
                .limit(12)
            ).all()
        )
        if not cats:
            return {"method": "answerCallbackQuery", "callback_query_id": callback_id, "text": "Belum ada kategori aktif."}
        keyboard = [
            [{"text": c.name[:24], "callback_data": f"sc|{tx.id[:24]}|{c.id[:24]}"} for c in cats[idx : idx + 2]]
            for idx in range(0, len(cats), 2)
        ]
        keyboard.append([{"text": "« Kembali", "callback_data": f"bk|{tx.id}"}])
        return {
            "method": "editMessageText",
            "chat_id": chat_id,
            "message_id": msg_id,
            "text": f"Pilih kategori untuk {tx.description or 'transaksi'} ({_fmt_rp(tx.amount)}):",
            "reply_markup": {"inline_keyboard": keyboard},
        }
    # chacc
    accs = list(
        db.scalars(select(Account).where(Account.owner_id == owner_id).order_by(Account.name).limit(12)).all()
    )
    if tx.kind == "transfer" and tx.to_account_id:
        accs = [a for a in accs if a.id != tx.to_account_id]
    if not accs:
        return {"method": "answerCallbackQuery", "callback_query_id": callback_id, "text": "Dompet lain belum tersedia."}
    keyboard = [
        [{"text": a.name[:24], "callback_data": f"sa|{tx.id[:24]}|{a.id[:24]}"} for a in accs[idx : idx + 2]]
        for idx in range(0, len(accs), 2)
    ]
    keyboard.append([{"text": "« Kembali", "callback_data": f"bk|{tx.id}"}])
    return {
        "method": "editMessageText",
        "chat_id": chat_id,
        "message_id": msg_id,
        "text": f"Pilih dompet untuk {tx.description or 'transaksi'} ({_fmt_rp(tx.amount)}):",
        "reply_markup": {"inline_keyboard": keyboard},
    }


def confirm(db, owner_id: str, callback: dict, chat_id) -> dict:
    parts = callback.get("data", "").split("|")
    action = parts[0] if parts else ""
    callback_id = str(callback.get("id") or "")
    msg_id = (callback.get("message") or {}).get("message_id")

    if action in {"bpay", "bskip"} and len(parts) == 3:
        return _handle_bill_callback(db, owner_id, action, parts, callback_id, chat_id, msg_id)

    if action in {"chcat", "chacc", "bk"} and len(parts) == 2:
        return _handle_readonly_tx_menu(db, owner_id, action, parts[1], callback_id, chat_id, msg_id)

    if action == "undo" and len(parts) == 2:
        tx_key = parts[1]
        lock_owner(db, owner_id)
        tx = db.scalar(select(Transaction).where(Transaction.owner_id == owner_id, Transaction.id == tx_key))
        if not tx:
            db.rollback()
            return {"method": "editMessageText", "chat_id": chat_id, "message_id": msg_id, "text": "Transaksi sudah dihapus."}
        acc = db.scalar(select(Account).where(Account.owner_id == owner_id, Account.id == tx.account_id))
        to_acc = (
            db.scalar(select(Account).where(Account.owner_id == owner_id, Account.id == tx.to_account_id))
            if tx.to_account_id
            else None
        )
        try:
            linked_evs = db.scalars(
                select(Evidence).where(Evidence.owner_id == owner_id, Evidence.transaction_id == tx.id)
            ).all()
            for ev in linked_evs:
                ev.status = "ignored"
                ev.transaction_id = None
            delete_transaction(db, owner_id, tx.id)
            db.commit()
        except HTTPException as exc:
            db.rollback()
            return _alert(callback_id, str(exc.detail))
        realtime_notify(owner_id, "telegram:undo", "Transaksi dihapus dari Telegram.")
        today_wib = datetime.now(JAKARTA).date()
        bal_parts = []
        if acc:
            bal = balance(db, acc, today_wib)
            if bal is not None:
                bal_parts.append(f"Saldo {acc.name}: {_fmt_rp(bal)}")
        if to_acc:
            to_bal = balance(db, to_acc, today_wib)
            if to_bal is not None:
                bal_parts.append(f"{to_acc.name}: {_fmt_rp(to_bal)}")
        suffix = ("\n" + " · ".join(bal_parts)) if bal_parts else ""
        return {
            "method": "editMessageText",
            "chat_id": chat_id,
            "message_id": msg_id,
            "text": f"🗑️ Transaksi dihapus.{suffix}",
        }

    if action in {"sc", "sa"} and len(parts) == 3:
        tx_prefix, target_prefix = parts[1], parts[2]
        lock_owner(db, owner_id)
        tx = _resolve_prefixed(db, Transaction, owner_id, tx_prefix)
        if not tx:
            db.rollback()
            return {"method": "editMessageText", "chat_id": chat_id, "message_id": msg_id, "text": "Transaksi sudah dihapus."}
        try:
            if action == "sc":
                cat = _resolve_prefixed(db, Category, owner_id, target_prefix)
                if not cat:
                    db.rollback()
                    return {"method": "answerCallbackQuery", "callback_query_id": callback_id, "text": "Kategori tidak ditemukan."}
                # update_transaction already calls learn_merchant_category when category changes
                tx = update_transaction(
                    db,
                    owner_id,
                    tx.id,
                    _tx_to_input(db, tx, category_id=cat.id, replace_category=True),
                )
            else:
                acc = _resolve_prefixed(db, Account, owner_id, target_prefix)
                if not acc:
                    db.rollback()
                    return {"method": "answerCallbackQuery", "callback_query_id": callback_id, "text": "Dompet tidak ditemukan."}
                if tx.kind == "transfer" and tx.to_account_id == acc.id:
                    db.rollback()
                    return {"method": "answerCallbackQuery", "callback_query_id": callback_id, "text": "Dompet asal harus berbeda dari tujuan."}
                tx = update_transaction(db, owner_id, tx.id, _tx_to_input(db, tx, account_id=acc.id))
            db.commit()
        except (HTTPException, ValidationError) as exc:
            db.rollback()
            detail = exc.detail if isinstance(exc, HTTPException) else "Perubahan transaksi tidak valid."
            return _alert(callback_id, str(detail))
        realtime_notify(owner_id, "telegram:updated", "Transaksi Telegram diperbarui.")
        return {
            "method": "editMessageText",
            "chat_id": chat_id,
            "message_id": msg_id,
            "text": _format_saved_text(db, owner_id, tx),
            "reply_markup": {"inline_keyboard": _saved_tx_buttons(tx)},
        }

    if action not in {"save", "cancel"} or len(parts) != 2 or len(parts[1]) != 36:
        return {"method": "answerCallbackQuery", "callback_query_id": callback_id}

    key = parts[1]
    lock_owner(db, owner_id)
    try:
        item = owned(db, Evidence, owner_id, key)
    except HTTPException:
        db.rollback()
        return {"method": "editMessageText", "chat_id": chat_id, "message_id": msg_id, "text": "Draf sudah dihapus atau tidak ditemukan."}
    if item.source != "telegram" and not (item.source == "receipt" and (item.parsed or {}).get("telegram_update")):
        db.rollback()
        return _alert(callback_id, "Draf tidak ditemukan.")

    saved_tx: Transaction | None = None
    if item.status == "review":
        try:
            if action == "cancel":
                item.status = "ignored"
            else:
                parsed = item.parsed or {}
                kind = parsed.get("kind") or "expense"
                amt = parsed.get("amount")
                transfer_invalid = kind == "transfer" and (
                    not parsed.get("to_account_id") or parsed.get("to_account_id") == parsed.get("account_id")
                )
                if (
                    not isinstance(amt, int)
                    or amt <= 0
                    or amt > MAX_TX_AMOUNT
                    or not parsed.get("account_id")
                    or transfer_invalid
                    or parsed.get("candidates")
                ):
                    db.rollback()
                    return reply(chat_id, "Periksa nominal, dompet, dan calon pasangan di Tinjauan SamSaku.")
                data = TransactionIn.model_validate(_prepare_tx_payload(parsed))
                saved_tx, _ = post_transaction_with_status(db, owner_id, data, item.source, item.external_id)
                item.status, item.transaction_id = "posted", saved_tx.id
            if item.source == "receipt":
                try:
                    job = get_job(db, owner_id, item.external_id, lock=True)
                    job.status = "done"
                    job.result = {**(job.result or {}), "transaction_id": item.transaction_id, "decision": item.status}
                except HTTPException:
                    pass
            db.commit()
        except (HTTPException, ValidationError) as exc:
            db.rollback()
            detail = exc.detail if isinstance(exc, HTTPException) else "Data draf tidak valid."
            return _alert(callback_id, str(detail))
        realtime_notify(owner_id, "telegram:confirm", "Transaksi Telegram diperbarui.")

    if item.status == "ignored":
        return {"method": "editMessageText", "chat_id": chat_id, "message_id": msg_id, "text": "Draf dibatalkan."}
    if saved_tx is None and item.transaction_id:
        saved_tx = db.scalar(select(Transaction).where(Transaction.owner_id == owner_id, Transaction.id == item.transaction_id))
    if saved_tx:
        return {
            "method": "editMessageText",
            "chat_id": chat_id,
            "message_id": msg_id,
            "text": _format_saved_text(db, owner_id, saved_tx, meta=item.parsed),
            "reply_markup": {"inline_keyboard": _saved_tx_buttons(saved_tx)},
        }
    return {
        "method": "editMessageText",
        "chat_id": chat_id,
        "message_id": msg_id,
        "text": "Transaksi sudah diproses di SamSaku.",
    }
