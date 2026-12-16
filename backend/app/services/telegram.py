"""Telegram HTTPS webhook orchestration, multi-line batching, daily recap, and long-polling bridge."""
import hashlib
import logging
import os
import re
import secrets
import threading
import time
from datetime import date, datetime, timedelta, timezone

import httpx
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select

from ..core.auth import configured_owner
from ..core.config import JAKARTA
from ..core.db import SessionLocal, lock_owner
from ..core.http_client import get_http_client
from ..core.realtime import notify as realtime_notify
from ..models import Account, Category, Evidence, Transaction, User
from ..schemas import EventIn, TransactionIn
from .accounts import balance, list_accounts_with_stats
from .antigravity_ai import parse_telegram_text_with_antigravity
from .bills import list_due_bills_for_insights, list_recurring_bills
from .calculations import cycle
from .common import owned
from .intake import ingest_with_status
from .jobs import get_job
from .merchants import list_merchant_rules
from .ocr import create_receipt, process_receipt
from .receipt_text import infer_category
from .settings import get_settings
from .summary import list_budgets, summary as build_summary
from .users import consume_telegram_link_code, resolve_owner_telegram_chat_id
from .telegram_api import (
    MAX_PHOTO,
    MAX_TX_AMOUNT,
    _budget_feedback_line,
    _build_saved_reply,
    _effective_webhook_secret,
    _find_duplicate_candidates,
    _fmt_rp,
    _format_saved_text,
    _parse_photo_caption,
    _prepare_tx_payload,
    _resolve_prefixed,
    _saved_tx_buttons,
    _truthy_env,
    daily_recap_hour,
    download_photo,
    is_daily_recap_enabled,
    normalize_public_base_url,
    redact_secret_text,
    reply,
    send_telegram_message,
    telegram_poll_mode,
)
from .telegram_callbacks import _tx_to_input, confirm
from .transactions import post_transaction_with_status

logger = logging.getLogger("samsaku.telegram")
_BATCH_AMOUNT_RX = re.compile(
    r"(?<!\w)(?:rp\.?\s*)?\d+(?:(?:[.,]\d{1,6})(?:rb|jt|k)|(?:\.\d{3})*(?:,00)?(?:rb|jt|k)?)(?!\w)",
    re.I,
)
MAX_BATCH_LINES = 20

__all__ = [
    "MAX_BATCH_LINES",
    "MAX_PHOTO",
    "MAX_TX_AMOUNT",
    "_budget_feedback_line",
    "_build_saved_reply",
    "_effective_webhook_secret",
    "_find_duplicate_candidates",
    "_fmt_rp",
    "_format_saved_text",
    "_handle_multiline_batch",
    "_parse_photo_caption",
    "_poll_loop",
    "_poll_once",
    "_prepare_tx_payload",
    "_resolve_prefixed",
    "_saved_tx_buttons",
    "_split_batch_lines",
    "_truthy_env",
    "_tx_to_input",
    "build_daily_recap",
    "confirm",
    "daily_recap_hour",
    "download_photo",
    "handle_webhook_update",
    "is_daily_recap_enabled",
    "maybe_send_daily_recap",
    "normalize_public_base_url",
    "redact_secret_text",
    "reply",
    "start_telegram_poller_if_enabled",
    "telegram_poll_mode",
]


def _split_batch_lines(text: str) -> tuple[list[str], int]:
    """Return (lines_to_process, dropped_count) if text has >= 2 amount-bearing lines."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if len(lines) < 2:
        return [], 0
    amount_lines = sum(1 for ln in lines if _BATCH_AMOUNT_RX.search(ln))
    if amount_lines < 2:
        return [], 0
    if len(lines) > MAX_BATCH_LINES:
        return lines[:MAX_BATCH_LINES], len(lines) - MAX_BATCH_LINES
    return lines, 0


def _preload_intake_context(db, owner_id: str) -> tuple[dict, dict[str, Account], dict[str, Category]]:
    accounts = list(db.scalars(select(Account).where(Account.owner_id == owner_id)).all())
    categories = list(db.scalars(select(Category).where(Category.owner_id == owner_id)).all())
    cats_dicts = [{"id": c.id, "name": c.name, "kind": c.kind, "archived": c.archived} for c in categories]
    default_account_id = get_settings(db, owner_id).get("default_account_id")
    recent_tx: dict[str, list[dict]] = {"expense": [], "income": []}
    for kind in ("expense", "income"):
        recent_tx[kind] = [
            {"description": t.description, "category_id": t.category_id}
            for t in db.scalars(
                select(Transaction)
                .where(Transaction.owner_id == owner_id, Transaction.kind == kind, Transaction.category_id.is_not(None))
                .order_by(Transaction.date.desc(), Transaction.created_at.desc())
                .limit(100)
            ).all()
        ]
    learned_rules = list_merchant_rules(db, owner_id, categories_map={c.id: c for c in categories})
    preloaded = {
        "accounts": accounts,
        "cats": cats_dicts,
        "default_account_id": default_account_id,
        "recent_tx": recent_tx,
        "learned_rules": learned_rules,
    }
    return preloaded, {a.id: a for a in accounts}, {c.id: c for c in categories}


def _handle_multiline_batch(
    db,
    owner_id: str,
    update: dict,
    msg: dict,
    chat_id,
    lines: list[str],
    *,
    dropped_lines: int = 0,
) -> dict:
    occurred_at = datetime.fromtimestamp(msg["date"], timezone.utc)
    update_id = str(update["update_id"])
    preloaded, accounts_map, cats_map = _preload_intake_context(db, owner_id)

    saved_rows: list[tuple[int, Transaction]] = []
    review_rows: list[tuple[int, str, str]] = []
    any_new_tx = False
    any_new_review = False
    touched_account_ids: list[str] = []

    for line_no, line_text in enumerate(lines, start=1):
        ext_id = f"{update_id}:{line_no}"
        ev, created = ingest_with_status(
            db,
            owner_id,
            "telegram",
            EventIn(external_id=ext_id, text=line_text, occurred_at=occurred_at),
            preloaded=preloaded,
        )
        if ev.status == "posted" and ev.transaction_id:
            existing_tx = db.scalar(
                select(Transaction).where(Transaction.owner_id == owner_id, Transaction.id == ev.transaction_id)
            )
            if existing_tx:
                saved_rows.append((line_no, existing_tx))
                if existing_tx.account_id not in touched_account_ids:
                    touched_account_ids.append(existing_tx.account_id)
            continue

        if ev.status != "review":
            review_rows.append((line_no, line_text, "sudah diproses"))
            continue

        parsed = dict(ev.parsed or {})
        kind = parsed.get("kind") or "expense"
        amount = parsed.get("amount")
        acc = accounts_map.get(parsed.get("account_id")) if parsed.get("account_id") else None
        to_acc = accounts_map.get(parsed.get("to_account_id")) if parsed.get("to_account_id") else None
        candidates = _find_duplicate_candidates(
            db,
            owner_id,
            kind=kind,
            account_id=parsed.get("account_id"),
            amount=amount,
            tx_date_iso=parsed.get("date"),
            window_days=0,
        )
        parsed["candidates"] = candidates
        transfer_ready = kind != "transfer" or (acc is not None and to_acc is not None and to_acc.id != acc.id)
        amount_ok = isinstance(amount, int) and 0 < amount <= MAX_TX_AMOUNT
        can_autosave = bool(amount_ok and acc is not None and transfer_ready and not candidates)

        if can_autosave:
            try:
                tx_input = TransactionIn.model_validate(_prepare_tx_payload(parsed))
                with db.begin_nested():
                    tx, tx_created = post_transaction_with_status(
                        db,
                        owner_id,
                        tx_input,
                        source="telegram",
                        source_ref=ext_id,
                    )
                ev.status = "posted"
                ev.transaction_id = tx.id
                ev.parsed = parsed
                saved_rows.append((line_no, tx))
                if tx.account_id not in touched_account_ids:
                    touched_account_ids.append(tx.account_id)
                if tx_created:
                    any_new_tx = True
            except (HTTPException, ValidationError) as err:
                ev.parsed = parsed
                reason = err.detail if isinstance(err, HTTPException) else "nominal/data tidak valid"
                review_rows.append((line_no, line_text, str(reason)[:80]))
                if created:
                    any_new_review = True
        else:
            ev.parsed = parsed
            reasons = []
            if not amount_ok:
                reasons.append("nominal belum terbaca")
            if not acc:
                reasons.append("dompet asal belum terpilih" if kind == "transfer" else "dompet belum terpilih")
            if kind == "transfer" and not to_acc:
                reasons.append("dompet tujuan belum terbaca")
            if candidates:
                reasons.append("mirip transaksi ada")
            review_rows.append((line_no, line_text, "; ".join(reasons) or "perlu dicek"))
            if created:
                any_new_review = True

    db.commit()

    if any_new_tx:
        realtime_notify(owner_id, "telegram:posted", f"{len(saved_rows)} transaksi batch tercatat dari Telegram.")
    elif any_new_review:
        realtime_notify(owner_id, "telegram:new", "Draf transaksi batch masuk ke Tinjauan.")

    total_exp = sum(tx.amount for _, tx in saved_rows if tx.kind == "expense")
    total_inc = sum(tx.amount for _, tx in saved_rows if tx.kind == "income")
    header_parts = []
    if saved_rows:
        totals = []
        if total_exp:
            totals.append(f"−{_fmt_rp(total_exp)}")
        if total_inc:
            totals.append(f"+{_fmt_rp(total_inc)}")
        total_suffix = f" ({' · '.join(totals)})" if totals else ""
        header_parts.append(f"✓ {len(saved_rows)} transaksi batch tercatat{total_suffix}")
    if review_rows:
        header_parts.append(f"⚠️ {len(review_rows)} masuk Tinjauan")

    out_lines = [" · ".join(header_parts) or "Tidak ada baris transaksi valid."]
    for line_no, tx in saved_rows:
        sign = "+" if tx.kind == "income" else "−"
        cat_name = cats_map[tx.category_id].name if tx.category_id in cats_map else None
        acc_name = accounts_map[tx.account_id].name if tx.account_id in accounts_map else "-"
        meta = " · ".join(p for p in (cat_name, acc_name) if p)
        out_lines.append(f"{line_no}. ✓ {sign}{_fmt_rp(tx.amount)} · {tx.description} ({meta})")
    for line_no, line_text, reason in review_rows:
        out_lines.append(f"{line_no}. ⚠️ {line_text[:60]} ({reason} → Tinjauan)")
    if dropped_lines > 0:
        out_lines.append(f"ℹ️ Maks. {MAX_BATCH_LINES} baris/pesan; {dropped_lines} baris berikutnya tidak diproses.")

    today_wib = datetime.now(JAKARTA).date()
    bal_parts = []
    for aid in touched_account_ids[:4]:
        acc = accounts_map.get(aid)
        if acc:
            bal = balance(db, acc, today_wib)
            if bal is not None:
                bal_parts.append(f"{acc.name}: {_fmt_rp(bal)}")
    if bal_parts:
        out_lines.append("Saldo: " + " · ".join(bal_parts))
    return reply(chat_id, "\n".join(out_lines))


def _needs_telegram_ai_fallback(parsed: dict) -> bool:
    amount = parsed.get("amount")
    if not isinstance(amount, int) or amount <= 0:
        return True
    if parsed.get("kind") == "transfer":
        src = parsed.get("account_id")
        dst = parsed.get("to_account_id")
        if not src or not dst or src == dst:
            return True
    return False


def _match_named_account(accounts: list[Account], hint: str | None) -> Account | None:
    if not hint:
        return None
    needle = hint.strip().lower()
    if not needle:
        return None
    exact = next((a for a in accounts if a.name.strip().lower() == needle or a.code.strip().lower() == needle), None)
    if exact:
        return exact
    return next(
        (a for a in accounts if needle in a.name.strip().lower() or a.name.strip().lower() in needle),
        None,
    )


def _match_named_category(cats: list[dict], kind: str, hint: str | None) -> tuple[str | None, str | None]:
    if not hint or kind == "transfer":
        return None, None
    needle = hint.strip().lower()
    target = [c for c in cats if c["kind"] == kind and not c["archived"]]
    exact = next((c for c in target if c["name"].strip().lower() == needle), None)
    if not exact:
        exact = next(
            (c for c in target if needle in c["name"].strip().lower() or c["name"].strip().lower() in needle),
            None,
        )
    return (exact["id"], exact["name"]) if exact else (None, None)


def _maybe_enrich_telegram_text_with_ai(
    db,
    owner_id: str,
    event_id: str,
    event_text: str,
    parsed: dict,
) -> dict:
    """Invoke Antigravity fallback outside DB locks when regex cannot parse ambiguous Telegram text."""
    if not _needs_telegram_ai_fallback(parsed):
        return parsed

    accounts = list(db.scalars(select(Account).where(Account.owner_id == owner_id)).all())
    all_cats = [
        {"id": c.id, "name": c.name, "kind": c.kind, "archived": c.archived}
        for c in db.scalars(select(Category).where(Category.owner_id == owner_id)).all()
    ]
    default_account_id = get_settings(db, owner_id).get("default_account_id")
    learned_rules = list_merchant_rules(db, owner_id)
    account_names = [a.name for a in accounts]
    expense_cat_names = [c["name"] for c in all_cats if c["kind"] == "expense" and not c["archived"]]
    income_cat_names = [c["name"] for c in all_cats if c["kind"] == "income" and not c["archived"]]
    try:
        ev_date = date.fromisoformat(str(parsed.get("date") or ""))
    except ValueError:
        ev_date = datetime.now(JAKARTA).date()
    db.rollback()

    ai_res = parse_telegram_text_with_antigravity(
        event_text,
        ev_date,
        account_names=account_names,
        expense_category_names=expense_cat_names,
        income_category_names=income_cat_names,
    )
    if not ai_res:
        return parsed

    kind = ai_res.get("kind") or parsed.get("kind") or "expense"
    amount = ai_res.get("amount") if ai_res.get("amount") is not None else parsed.get("amount")
    fee = int(ai_res.get("fee") or 0) if kind == "transfer" else 0
    tx_date = ai_res.get("date") or parsed.get("date") or ev_date.isoformat()
    description = (ai_res.get("description") or parsed.get("description") or event_text)[:500]

    acc = _match_named_account(accounts, ai_res.get("account_hint"))
    if acc is None and parsed.get("account_id"):
        acc = next((a for a in accounts if a.id == parsed.get("account_id")), None)
    account_guessed = bool(parsed.get("account_guessed"))
    if acc is None and kind != "transfer" and default_account_id:
        acc = next((a for a in accounts if a.id == default_account_id), None)
        account_guessed = acc is not None
    elif ai_res.get("account_hint") and acc is not None:
        account_guessed = False

    to_acc = _match_named_account(accounts, ai_res.get("to_account_hint")) if kind == "transfer" else None
    if to_acc is None and kind == "transfer" and parsed.get("to_account_id"):
        to_acc = next((a for a in accounts if a.id == parsed.get("to_account_id")), None)
    if acc is not None and to_acc is not None and acc.id == to_acc.id:
        to_acc = None

    cat_id: str | None = None
    cat_name: str | None = None
    if kind != "transfer":
        cat_id, cat_name = _match_named_category(all_cats, kind, ai_res.get("category_hint"))
        if not cat_id:
            cat_id, cat_name = infer_category(
                all_cats,
                [],
                event_text,
                description,
                kind=kind,
                learned_rules=learned_rules,
            )

    updated = {
        **parsed,
        "kind": kind,
        "amount": amount,
        "fee": fee,
        "date": tx_date,
        "description": description,
        "account_id": acc.id if acc else None,
        "to_account_id": to_acc.id if (kind == "transfer" and to_acc) else None,
        "account_guessed": account_guessed,
        "category_id": cat_id,
        "category_name": cat_name,
        "engine": "antigravity",
    }
    lock_owner(db, owner_id)
    ev = owned(db, Evidence, owner_id, event_id)
    if ev.status == "review":
        ev.parsed = updated
    db.commit()
    return updated


def handle_webhook_update(
    update: dict,
    db,
    secret_header: str = "",
    *,
    photo_downloader=None,
) -> dict:
    expected = _effective_webhook_secret()
    if not (
        expected
        and secret_header
        and secrets.compare_digest(secret_header.encode(), expected.encode())
    ):
        raise HTTPException(403, "Webhook tidak dikenali.")
    callback = update.get("callback_query") or {}
    msg = callback.get("message") or update.get("message") or {}
    chat = msg.get("chat", {})
    sender = (callback or msg).get("from", {}).get("id")
    if chat.get("type") != "private" or sender is None or str(sender) != str(chat.get("id")):
        return {}
    chat_id = chat["id"]
    sender_str = str(sender)

    photos = msg.get("photo", [])
    text = (msg.get("text") or msg.get("caption") or "").strip()[:2000]

    # Per-user Telegram pairing flow: /start <6-char-code>
    if not callback and text.lower().startswith("/start "):
        parts = text.split(None, 1)
        if len(parts) == 2 and parts[1].strip():
            linked_user = consume_telegram_link_code(db, parts[1].strip(), sender_str)
            if linked_user is not None:
                db.commit()
                realtime_notify(linked_user.id, "profile:updated", "Akun Telegram berhasil ditautkan.")
                return reply(
                    chat_id,
                    f"✅ Akun Telegram berhasil ditautkan ke SamSaku ({linked_user.display_name}).\n"
                    "Kirim catatan seperti “kopi 35k tunai” atau foto struk untuk langsung mencatat.",
                )

    linked = db.scalar(select(User).where(User.telegram_chat_id == sender_str, User.active.is_(True)))
    env_tg_user = (os.environ.get("TELEGRAM_USER_ID") or "").strip()
    if linked is not None:
        owner_id = linked.id
    elif env_tg_user and sender_str == env_tg_user:
        owner_id = configured_owner()
    else:
        return {}

    if callback:
        return confirm(db, owner_id, callback, chat_id)

    if text.startswith("/start") or not (text or photos):
        return reply(
            chat_id,
            "Kirim “kopi 35k tunai”, beberapa baris sekaligus, atau foto struk dengan nama dompet pada keterangannya.",
        )
    if not photos:
        batch_lines, dropped_lines = _split_batch_lines(text)
        if batch_lines:
            return _handle_multiline_batch(
                db, owner_id, update, msg, chat_id, batch_lines, dropped_lines=dropped_lines
            )

    event_text = text or "Foto struk"
    event, created = ingest_with_status(
        db,
        owner_id,
        "telegram",
        EventIn(
            external_id=str(update["update_id"]),
            text=event_text,
            occurred_at=datetime.fromtimestamp(msg["date"], timezone.utc),
        ),
    )
    if not created:
        if event.status == "posted" and event.transaction_id:
            tx = db.scalar(select(Transaction).where(Transaction.owner_id == owner_id, Transaction.id == event.transaction_id))
            db.commit()
            if tx:
                return _build_saved_reply(db, owner_id, tx, chat_id, meta=event.parsed)
        if photos and event.status == "forwarded" and event.parsed.get("receipt_job"):
            receipt_ev = db.scalar(
                select(Evidence).where(
                    Evidence.owner_id == owner_id,
                    Evidence.source == "receipt",
                    Evidence.external_id == event.parsed["receipt_job"],
                )
            )
            if receipt_ev:
                if receipt_ev.status == "posted" and receipt_ev.transaction_id:
                    tx = db.scalar(
                        select(Transaction).where(
                            Transaction.owner_id == owner_id,
                            Transaction.id == receipt_ev.transaction_id,
                        )
                    )
                    db.commit()
                    if tx:
                        return _build_saved_reply(db, owner_id, tx, chat_id, meta=receipt_ev.parsed)
                if receipt_ev.status in ("linked", "ignored"):
                    db.commit()
                    return reply(chat_id, "Bukti ini sudah diproses.")
        elif event.status != "review":
            db.commit()
            return reply(chat_id, "Bukti ini sudah diproses.")

    event_id = event.id
    parsed = dict(event.parsed)
    db.commit()

    downloader = photo_downloader or download_photo
    if photos and not parsed.get("receipt_job"):
        chosen = max(
            (p for p in photos if p.get("file_size", 0) <= MAX_PHOTO),
            key=lambda p: p.get("width", 0),
            default=None,
        )
        if chosen is None:
            return reply(chat_id, "Foto terlalu besar. Kirim ulang foto di bawah 5 MiB.")
        try:
            photo_bytes = downloader(chosen["file_id"])
        except HTTPException as exc:
            lock_owner(db, owner_id)
            failed_ev = db.get(Evidence, event_id)
            if failed_ev and failed_ev.owner_id == owner_id and failed_ev.status == "review":
                failed_ev.status = "ignored"
                db.commit()
            else:
                db.rollback()
            return reply(chat_id, f"⚠️ {exc.detail} Silakan kirim ulang foto struknya.")

        photo_digest = hashlib.sha256(photo_bytes).hexdigest()
        # Check duplicate photo first under short lock; create receipt outside lock if remote storage enabled.
        lock_owner(db, owner_id)
        prior_receipt = db.scalar(
            select(Evidence)
            .where(
                Evidence.owner_id == owner_id,
                Evidence.source == "receipt",
                Evidence.digest == photo_digest,
                Evidence.status.in_(["posted", "linked", "review"]),
            )
            .limit(1)
        )
        event = owned(db, Evidence, owner_id, event_id)
        parsed = dict(event.parsed)
        if prior_receipt:
            if prior_receipt.status in ("posted", "linked") and prior_receipt.transaction_id:
                event.status = "linked"
                event.transaction_id = prior_receipt.transaction_id
                event.parsed = {**parsed, "duplicate_digest": photo_digest, "duplicate_of": prior_receipt.id}
                db.commit()
                return reply(chat_id, "⚠️ Foto struk ini sudah pernah dicatat sebelumnya (duplikat terdeteksi).")
            event.status = "forwarded"
            event.parsed = {**parsed, "duplicate_digest": photo_digest, "duplicate_of": prior_receipt.id}
            db.commit()
            return reply(chat_id, "⚠️ Foto struk yang sama sudah ada di menu Tinjauan.")
        already_job = parsed.get("receipt_job")
        db.rollback()

        if not already_job:
            try:
                job = create_receipt(db, owner_id, "telegram.jpg", photo_bytes)
                db.commit()
            except HTTPException as exc:
                db.rollback()
                return reply(chat_id, f"⚠️ {exc.detail}")
            lock_owner(db, owner_id)
            event = owned(db, Evidence, owner_id, event_id)
            parsed = dict(event.parsed)
            if not parsed.get("receipt_job"):
                parsed["receipt_job"] = job.id
                event.parsed = parsed
            db.commit()

    active_event = event
    if photos:
        caption_account_id, caption_note = _parse_photo_caption(db, owner_id, text)
        db.rollback()
        try:
            result = process_receipt(
                db,
                owner_id,
                parsed["receipt_job"],
                caption_account_id=caption_account_id,
                caption_note=caption_note,
            )
        except HTTPException as exc:
            db.rollback()
            # Always return HTTP 200 to Telegram with a friendly message to prevent infinite webhook retry storms.
            return reply(chat_id, f"⚠️ {exc.detail}")

        lock_owner(db, owner_id)
        tg_event = owned(db, Evidence, owner_id, event_id)
        tg_event.status = "forwarded"
        active_event = owned(db, Evidence, owner_id, result["evidence_id"])
        if active_event.status == "posted" and active_event.transaction_id:
            tx = db.scalar(select(Transaction).where(Transaction.owner_id == owner_id, Transaction.id == active_event.transaction_id))
            db.commit()
            if tx:
                return _build_saved_reply(db, owner_id, tx, chat_id, meta=active_event.parsed)
        if active_event.status != "review":
            db.commit()
            return reply(chat_id, "Bukti ini sudah diproses.")
        kind = result.get("kind") or "expense"
        acc_id = (
            result.get("account_id")
            or caption_account_id
            or (get_settings(db, owner_id).get("default_account_id") if kind != "transfer" else None)
        )
        parsed = {
            **parsed,
            **active_event.parsed,
            "kind": kind,
            "date": result.get("date") or parsed["date"],
            "account_id": acc_id,
            "to_account_id": result.get("to_account_id") if kind == "transfer" else None,
            "fee": int(result.get("fee") or 0) if kind == "transfer" else 0,
            "category_id": None if kind == "transfer" else result.get("category_id"),
            "category_name": None if kind == "transfer" else result.get("category_name"),
            "telegram_update": str(update["update_id"]),
            "description": result.get("merchant") or event_text,
        }
        if not parsed.get("candidates"):
            parsed["candidates"] = _find_duplicate_candidates(
                db,
                owner_id,
                kind=kind,
                account_id=acc_id,
                amount=parsed.get("amount"),
                tx_date_iso=parsed.get("date"),
                window_days=1,
            )
        active_event.parsed = parsed
        db.commit()
    else:
        parsed = _maybe_enrich_telegram_text_with_ai(db, owner_id, event_id, event_text, parsed)
        kind = parsed.get("kind") or "expense"
        candidates = _find_duplicate_candidates(
            db,
            owner_id,
            kind=kind,
            account_id=parsed.get("account_id"),
            amount=parsed.get("amount"),
            tx_date_iso=parsed.get("date"),
            window_days=0,
        )
        if candidates != (parsed.get("candidates") or []):
            lock_owner(db, owner_id)
            active_event = owned(db, Evidence, owner_id, event_id)
            parsed["candidates"] = candidates
            active_event.parsed = parsed
            db.commit()

    account = db.scalar(select(Account).where(Account.owner_id == owner_id, Account.id == parsed.get("account_id")))
    to_account = (
        db.scalar(select(Account).where(Account.owner_id == owner_id, Account.id == parsed.get("to_account_id")))
        if parsed.get("to_account_id")
        else None
    )
    kind = parsed.get("kind") or "expense"
    amount = parsed.get("amount")
    fee = int(parsed.get("fee") or 0)
    cat_name = parsed.get("category_name")
    tx_type = parsed.get("transaction_type")
    tx_date = parsed.get("date")
    engine = parsed.get("engine")
    transfer_ready = kind != "transfer" or (to_account is not None and account is not None and to_account.id != account.id)
    amount_ok = isinstance(amount, int) and 0 < amount <= MAX_TX_AMOUNT
    can_autosave = bool(amount_ok and account is not None and transfer_ready and not parsed.get("candidates"))

    if can_autosave:
        lock_owner(db, owner_id)
        active_event = owned(db, Evidence, owner_id, active_event.id)
        if active_event.status == "review":
            try:
                tx_input = TransactionIn.model_validate(_prepare_tx_payload(parsed))
                tx, tx_created = post_transaction_with_status(
                    db,
                    owner_id,
                    tx_input,
                    source=active_event.source,
                    source_ref=active_event.external_id,
                )
            except (HTTPException, ValidationError) as exc:
                db.rollback()
                reason = exc.detail if isinstance(exc, HTTPException) else "Format nominal atau tanggal transaksi tidak valid."
                return reply(chat_id, f"⚠️ Belum dapat menyimpan otomatis: {reason}\nPeriksa draf di menu Tinjauan.")
            active_event.status = "posted"
            active_event.transaction_id = tx.id
            active_event.parsed = parsed
            if active_event.source == "receipt":
                try:
                    job = get_job(db, owner_id, active_event.external_id, lock=True)
                    job.status = "done"
                    job.result = {**(job.result or {}), "transaction_id": tx.id, "decision": "posted"}
                except HTTPException:
                    pass
            db.commit()
            if tx_created:
                realtime_notify(owner_id, "telegram:posted", "Transaksi baru tercatat dari Telegram.")
            return _build_saved_reply(db, owner_id, tx, chat_id, meta=parsed)
        if active_event.transaction_id:
            tx = db.scalar(select(Transaction).where(Transaction.owner_id == owner_id, Transaction.id == active_event.transaction_id))
            db.commit()
            if tx:
                return _build_saved_reply(db, owner_id, tx, chat_id, meta=parsed)

    if created:
        realtime_notify(owner_id, "telegram:new", "Draf transaksi baru masuk dari Telegram.")
    guessed_tag = " (dompet perkiraan)" if parsed.get("account_guessed") else ""
    if kind == "transfer":
        amt_label = _fmt_rp(amount) if isinstance(amount, int) else "Periksa nominal"
        fee_label = f" (+admin {_fmt_rp(fee)})" if fee > 0 else ""
        route_label = f"{account.name if account else 'Pilih asal'} → {to_account.name if to_account else 'Pilih tujuan'}{guessed_tag}"
        header = f"⇄ Transfer {amt_label}{fee_label}\n{route_label}"
        meta_parts = [p for p in (tx_date, tx_type) if p]
    elif kind == "income":
        amt_label = f"+{_fmt_rp(amount)}" if isinstance(amount, int) else "Periksa nominal"
        header = f"{amt_label} · {account.name if account else 'Pilih dompet'}{guessed_tag}"
        meta_parts = [p for p in (tx_date, cat_name, tx_type) if p]
    else:
        amt_label = f"−{_fmt_rp(amount)}" if isinstance(amount, int) else "Periksa nominal"
        header = f"{amt_label} · {account.name if account else 'Pilih dompet'}{guessed_tag}"
        meta_parts = [p for p in (tx_date, cat_name, tx_type) if p]

    meta_line = f"\n{' · '.join(meta_parts)}" if meta_parts else ""
    engine_line = (
        "\n(Antigravity AI)"
        if engine == "antigravity"
        else ("\n(AI Vision)" if engine == "gemini" else "")
    )
    detail = f"{header}{meta_line}\n{parsed.get('description', event_text)}{engine_line}"
    buttons = [{"text": "Batalkan", "callback_data": "cancel|" + active_event.id}]
    reasons = []
    if not amount_ok:
        reasons.append("nominal belum terbaca")
    if not account:
        reasons.append("dompet asal belum terpilih")
    if kind == "transfer" and not transfer_ready:
        reasons.append("dompet asal/tujuan transfer belum lengkap atau sama")
    candidates = parsed.get("candidates") or []
    if candidates:
        c0 = candidates[0]
        reasons.append(
            f"ditemukan {len(candidates)} transaksi mirip ({c0.get('date')} · {c0.get('description') or 'Transaksi'})"
        )
    reason_line = f"Alasan: {'; '.join(reasons)}." if reasons else ""
    detail += f"\n⚠️ {reason_line} Periksa draf di menu Tinjauan."
    return reply(chat_id, detail, buttons)


def build_daily_recap(db, owner_id: str, day: date) -> dict:
    settings = get_settings(db, owner_id)
    day_summary = build_summary(db, owner_id, day, day, settings=settings, balance_as_of=day)
    start_day = settings.get("monthly_start_day", 1)
    c_start, c_next = cycle(start_day, day)
    c_end = c_next - timedelta(days=1)
    cycle_budgets = list_budgets(db, owner_id, c_start, c_end)
    warning_budgets = [b for b in cycle_budgets if b["status"] in ("warning", "over")]
    bills_data = list_recurring_bills(db, owner_id, today_date=day, period_end=c_end, include_inactive=False)
    due_bills = list_due_bills_for_insights(bills_data)
    accounts = day_summary.get("accounts") or list_accounts_with_stats(db, owner_id, day)
    pending_reviews = int(day_summary.get("reviews") or 0)
    tx_count = len(day_summary.get("transactions") or [])

    lines = [
        f"📊 Rekap Harian · {day.isoformat()}",
        f"Transaksi: {tx_count} · Masuk: +{_fmt_rp(day_summary['income'])} · Keluar: −{_fmt_rp(day_summary['expense'])}",
        f"Selisih hari ini: {'+' if day_summary['net'] > 0 else ''}{_fmt_rp(day_summary['net'])}",
    ]
    if warning_budgets:
        top_b = ", ".join(f"{b['category_name']} ({b['percent']}%)" for b in warning_budgets[:3])
        lines.append(f"⚠️ Pantauan anggaran: {top_b}")
    if due_bills:
        top_bills = ", ".join(f"{b['name']} ({_fmt_rp(b['amount'])})" for b in due_bills[:3])
        lines.append(f"⏰ Tagihan segera jatuh tempo: {top_bills}")
    bal_bits = [f"{a['name']} {_fmt_rp(a['balance'])}" for a in accounts if a["balance"] is not None][:4]
    if bal_bits:
        lines.append("Saldo: " + " · ".join(bal_bits))
    if pending_reviews > 0:
        lines.append(f"⏳ {pending_reviews} bukti menunggu di Tinjauan")

    return {
        "date": day.isoformat(),
        "income": day_summary["income"],
        "expense": day_summary["expense"],
        "net": day_summary["net"],
        "tx_count": tx_count,
        "warning_budgets": warning_budgets,
        "pending_reviews": pending_reviews,
        "text": "\n".join(lines),
    }


def maybe_send_daily_recap(
    db,
    owner_id: str,
    *,
    now_dt: datetime | None = None,
    sender=None,
    force: bool = False,
) -> dict:
    current = now_dt or datetime.now(JAKARTA)
    if current.tzinfo is None:
        current = current.replace(tzinfo=JAKARTA)
    now_wib = current.astimezone(JAKARTA)
    if not force:
        if not is_daily_recap_enabled():
            return {"sent": False, "reason": "disabled"}
        if now_wib.hour < daily_recap_hour():
            return {"sent": False, "reason": "before_schedule"}

    day = now_wib.date()
    marker_id = f"daily-recap:{day.isoformat()}"
    lock_owner(db, owner_id)
    already = db.scalar(
        select(Evidence.id)
        .where(
            Evidence.owner_id == owner_id,
            Evidence.source == "telegram_recap",
            Evidence.external_id == marker_id,
        )
        .limit(1)
    )
    db.rollback()  # Release lock BEFORE read-only summary aggregation and outbound HTTP
    if already:
        return {"sent": False, "reason": "already_sent", "date": day.isoformat()}

    recap = build_daily_recap(db, owner_id, day)
    db.rollback()

    chat_id = resolve_owner_telegram_chat_id(db, owner_id, os.environ.get("TELEGRAM_USER_ID") or "")
    if sender is not None:
        sender(chat_id or "0", recap["text"])
    else:
        if not send_telegram_message(chat_id, recap["text"], None):
            return {"sent": False, "reason": "not_configured", "date": day.isoformat()}

    lock_owner(db, owner_id)
    again = db.scalar(
        select(Evidence.id)
        .where(
            Evidence.owner_id == owner_id,
            Evidence.source == "telegram_recap",
            Evidence.external_id == marker_id,
        )
        .limit(1)
    )
    if not again:
        db.add(
            Evidence(
                owner_id=owner_id,
                source="telegram_recap",
                external_id=marker_id,
                digest=hashlib.sha256(marker_id.encode()).hexdigest(),
                occurred_at=now_wib.astimezone(timezone.utc),
                text=recap["text"],
                status="posted",
                parsed={
                    "date": day.isoformat(),
                    "tx_count": recap["tx_count"],
                    "income": recap["income"],
                    "expense": recap["expense"],
                },
            )
        )
    db.commit()
    return {"sent": True, "date": day.isoformat(), "text": recap["text"]}


def _poll_once(
    http: httpx.Client,
    api: str,
    secret: str,
    offset: int,
    session_factory=None,
    fail_counts: dict[int, int] | None = None,
    max_retries: int = 5,
    handler=None,
) -> int:
    factory = session_factory or SessionLocal
    counts = fail_counts if fail_counts is not None else {}
    handle = handler or (lambda upd, db, sec: handle_webhook_update(upd, db=db, secret_header=sec))
    res = http.get(f"{api}/getUpdates", params={"timeout": 20, "offset": offset})
    if res.status_code != 200:
        time.sleep(5)
        return offset
    updates = res.json().get("result") or []
    for upd in updates:
        upd_id = int(upd["update_id"])
        try:
            with factory() as db:
                action = handle(upd, db, secret)
            if isinstance(action, dict) and action.get("method"):
                method = action["method"]
                payload = {k: v for k, v in action.items() if k != "method"}
                http.post(f"{api}/{method}", json=payload)
                if upd.get("callback_query") and method != "answerCallbackQuery":
                    http.post(
                        f"{api}/answerCallbackQuery",
                        json={"callback_query_id": upd["callback_query"]["id"]},
                    )
            counts.pop(upd_id, None)
            offset = max(offset, upd_id + 1)
        except Exception as inner_exc:
            logger.warning("Error handling Telegram update %s: %s", upd_id, redact_secret_text(inner_exc))
            counts[upd_id] = counts.get(upd_id, 0) + 1
            if counts[upd_id] >= max_retries:
                logger.error("Dead-lettering Telegram update %s after %s failures.", upd_id, max_retries)
                counts.pop(upd_id, None)
                offset = max(offset, upd_id + 1)
            else:
                break
    return offset


def _poll_loop() -> None:
    from .scheduler import is_scheduler_enabled

    mode = telegram_poll_mode()
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    secret = _effective_webhook_secret()
    if mode == "disabled" or not token or not secret:
        return
    api = f"https://api.telegram.org/bot{token}"
    public_url = normalize_public_base_url(
        os.environ.get("RENDER_EXTERNAL_URL") or os.environ.get("PUBLIC_API_URL") or ""
    )
    with httpx.Client(timeout=30) as http:
        if mode == "webhook":
            webhook_url = f"{public_url}/v1/webhooks/telegram"
            for attempt in range(5):
                try:
                    res = http.post(
                        f"{api}/setWebhook",
                        json={
                            "url": webhook_url,
                            "secret_token": secret,
                            "allowed_updates": ["message", "callback_query"],
                        },
                    )
                    if res.status_code == 200:
                        logger.info("Telegram webhook registered to %s", webhook_url)
                        return
                    logger.warning(
                        "Telegram setWebhook returned %s (attempt %s/5): %s",
                        res.status_code,
                        attempt + 1,
                        redact_secret_text(res.text[:200]),
                    )
                except Exception as exc:
                    logger.warning(
                        "Telegram webhook registration failed (attempt %s/5): %s",
                        attempt + 1,
                        redact_secret_text(exc),
                    )
                time.sleep(min(30, 2 ** (attempt + 1)))
            return

        try:
            http.post(f"{api}/deleteWebhook", json={"drop_pending_updates": False})
            logger.info("Telegram long-polling active.")
        except Exception as exc:
            logger.warning("Failed to clear Telegram webhook for polling: %s", redact_secret_text(exc))

        offset = 0
        fail_counts: dict[int, int] = {}
        while True:
            try:
                offset = _poll_once(http, api, secret, offset, fail_counts=fail_counts)
                # Avoid duplicate daily recap race when in-process asyncio scheduler is already running.
                if is_daily_recap_enabled() and not is_scheduler_enabled():
                    try:
                        with SessionLocal() as db:
                            maybe_send_daily_recap(db, configured_owner())
                    except Exception as recap_exc:
                        logger.warning("Daily recap check failed: %s", redact_secret_text(recap_exc))
            except Exception as exc:
                logger.debug("Telegram poll loop pause: %s", redact_secret_text(exc))
                time.sleep(4)


def start_telegram_poller_if_enabled() -> None:
    if telegram_poll_mode() != "disabled":
        t = threading.Thread(target=_poll_loop, daemon=True, name="telegram-poller")
        t.start()
