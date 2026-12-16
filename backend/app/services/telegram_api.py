"""Telegram Bot API configuration, secret redaction, formatting, and outbound HTTP helpers."""
import hashlib
import logging
import os
import re
from datetime import date, datetime, timedelta
from urllib.parse import quote

import httpx
from fastapi import HTTPException
from sqlalchemy import select

from ..core.config import JAKARTA, is_test_env
from ..core.http_client import get_http_client
from ..models import Account, Category, Transaction
from .accounts import balance
from .calculations import cycle
from .settings import get_settings
from .categories import ancestor_ids
from .common import rows
from .summary import list_budgets

MAX_PHOTO = 5 * 1024 * 1024
MAX_TX_AMOUNT = 9_000_000_000_000_000
logger = logging.getLogger("samsaku.telegram")
_BOT_TOKEN_RX = re.compile(r"(https?://api\.telegram\.org/(?:file/)?bot)[^/\s\"']+", re.I)


def redact_secret_text(value: object) -> str:
    """Mask Telegram bot tokens in any log message or httpx exception string."""
    text = str(value)
    text = _BOT_TOKEN_RX.sub(r"\1[REDACTED]", text)
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    if token and len(token) >= 10:
        text = text.replace(token, "[REDACTED]")
    return text


def _fmt_rp(amount: int) -> str:
    prefix = "−Rp" if amount < 0 else "Rp"
    return prefix + f"{abs(amount):,}".replace(",", ".")


def _effective_webhook_secret() -> str:
    explicit = (os.environ.get("TELEGRAM_WEBHOOK_SECRET") or "").strip()
    if explicit:
        return explicit
    bot_token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    if bot_token:
        return hashlib.sha256(bot_token.encode()).hexdigest()[:32]
    return ""


def _truthy_env(name: str) -> bool | None:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return None
    val = raw.strip().lower()
    if val in {"1", "true", "yes", "on"}:
        return True
    if val in {"0", "false", "no", "off"}:
        return False
    return None


def normalize_public_base_url(raw: str) -> str:
    """Normalize PUBLIC_API_URL / RENDER_EXTERNAL_URL, stripping trailing '/' and accidental '/v1'."""
    url = (raw or "").strip().rstrip("/")
    if url.lower().endswith("/v1"):
        url = url[:-3].rstrip("/")
    return url


def telegram_poll_mode() -> str:
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    if not token or is_test_env():
        return "disabled"
    public_url = normalize_public_base_url(
        os.environ.get("RENDER_EXTERNAL_URL") or os.environ.get("PUBLIC_API_URL") or ""
    )
    has_https_webhook = public_url.startswith("https://")
    poll_flag = _truthy_env("SAMSAKU_TELEGRAM_POLL")
    if has_https_webhook:
        return "webhook"
    if poll_flag is True:
        return "poll"
    return "disabled"


def is_daily_recap_enabled() -> bool:
    return _truthy_env("SAMSAKU_TELEGRAM_DAILY_RECAP") is True


def daily_recap_hour() -> int:
    raw = (os.environ.get("SAMSAKU_TELEGRAM_RECAP_HOUR") or "21").strip()
    try:
        return max(0, min(23, int(raw)))
    except ValueError:
        return 21


def reply(chat_id, text: str, buttons=None, rows: list[list[dict]] | None = None) -> dict:
    result: dict = {"method": "sendMessage", "chat_id": chat_id, "text": text}
    if rows:
        result["reply_markup"] = {"inline_keyboard": rows}
    elif buttons:
        result["reply_markup"] = {"inline_keyboard": [buttons]}
    return result


def send_telegram_message(chat_id: str, text: str, rows: list[list[dict]] | None = None) -> bool:
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    target_chat = (chat_id or os.environ.get("TELEGRAM_USER_ID") or "").strip()
    if not token or not target_chat:
        return False
    payload: dict = {"chat_id": target_chat, "text": text}
    if rows:
        payload["reply_markup"] = {"inline_keyboard": rows}
    try:
        res = get_http_client().post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json=payload,
            timeout=15,
        )
        res.raise_for_status()
        return True
    except httpx.HTTPError as exc:
        raise RuntimeError(redact_secret_text(exc)) from None


def send_telegram_document(chat_id: str, filename: str, content: bytes, caption: str) -> bool:
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    target_chat = (chat_id or os.environ.get("TELEGRAM_USER_ID") or "").strip()
    if not token or not target_chat:
        return False
    try:
        res = get_http_client().post(
            f"https://api.telegram.org/bot{token}/sendDocument",
            data={"chat_id": target_chat, "caption": caption},
            files={"document": (filename, content, "application/octet-stream")},
            timeout=30,
        )
        res.raise_for_status()
        return True
    except httpx.HTTPError as exc:
        raise RuntimeError(redact_secret_text(exc)) from None


def download_photo(file_id: str) -> bytes:
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    if not token:
        raise HTTPException(503, "Token bot belum diatur.")
    try:
        http = get_http_client()
        api = f"https://api.telegram.org/bot{token}"
        info = http.post(api + "/getFile", json={"file_id": file_id}, timeout=20)
        info.raise_for_status()
        descriptor = info.json()["result"]
        if descriptor.get("file_size", 0) > MAX_PHOTO:
            raise HTTPException(413, "Ukuran foto melebihi 5 MiB.")
        file_path = quote(descriptor["file_path"], safe="/")
        with http.stream("GET", f"https://api.telegram.org/file/bot{token}/{file_path}", timeout=20) as response:
            response.raise_for_status()
            data = bytearray()
            for chunk in response.iter_bytes(65536):
                data.extend(chunk)
                if len(data) > MAX_PHOTO:
                    raise HTTPException(413, "Ukuran foto melebihi 5 MiB.")
            return bytes(data)
    except HTTPException:
        raise
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(503, "Foto Telegram belum bisa diambil.") from None


def _parse_photo_caption(db, owner_id: str, caption: str) -> tuple[str | None, str | None]:
    """Split optional Telegram photo caption into matched wallet id and remaining note text."""
    clean = (caption or "").strip()
    if not clean or clean.lower() == "foto struk":
        return None, None
    accounts = list(db.scalars(select(Account).where(Account.owner_id == owner_id)).all())
    matched = None
    remaining = clean
    for acc in sorted(accounts, key=lambda a: max(len(a.name), len(a.code)), reverse=True):
        for token in (acc.name, acc.code):
            if token and re.search(rf"(?<!\w){re.escape(token)}(?!\w)", remaining, re.I):
                matched = acc
                remaining = re.sub(rf"(?<!\w){re.escape(token)}(?!\w)", " ", remaining, count=1, flags=re.I)
                break
        if matched:
            break
    note = re.sub(r"^[\s\-:,/]+|[\s\-:,/]+$", "", re.sub(r"\s+", " ", remaining)).strip()
    return (matched.id if matched else None), (note or None)


def _prepare_tx_payload(parsed: dict) -> dict:
    kind = parsed.get("kind") or "expense"
    payload = {
        "date": parsed.get("date"),
        "kind": kind,
        "account_id": parsed.get("account_id"),
        "amount": parsed.get("amount"),
        "description": parsed.get("description") or parsed.get("merchant") or "",
    }
    if kind == "transfer":
        payload["to_account_id"] = parsed.get("to_account_id")
        payload["fee"] = int(parsed.get("fee") or 0)
        payload["category_id"] = None
    else:
        payload["category_id"] = parsed.get("category_id")
        payload["to_account_id"] = None
        payload["fee"] = 0
    return payload


def _find_duplicate_candidates(
    db,
    owner_id: str,
    *,
    kind: str,
    account_id: str | None,
    amount: int | None,
    tx_date_iso: str | None,
    window_days: int = 0,
) -> list[dict]:
    if not amount or not tx_date_iso:
        return []
    try:
        day = date.fromisoformat(str(tx_date_iso))
    except ValueError:
        return []
    stmt = select(Transaction).where(
        Transaction.owner_id == owner_id,
        Transaction.kind == kind,
        Transaction.amount == amount,
    )
    if window_days <= 0:
        stmt = stmt.where(Transaction.date == day)
    else:
        stmt = stmt.where(Transaction.date.between(day - timedelta(days=window_days), day + timedelta(days=window_days)))
    if account_id:
        stmt = stmt.where(Transaction.account_id == account_id)
    matches = db.scalars(stmt.limit(10)).all()
    return [
        {"id": x.id, "date": x.date.isoformat(), "description": x.description, "amount": x.amount}
        for x in matches
    ]


def _budget_feedback_line(db, owner_id: str, tx: Transaction, category: Category | None, start_day: int) -> str | None:
    if tx.kind != "expense" or not tx.category_id:
        return None
    c_start, c_next = cycle(start_day, tx.date)
    c_end = c_next - timedelta(days=1)
    budgets = list_budgets(db, owner_id, c_start, c_end)
    cats_by_id = {c.id: c for c in rows(db, Category, owner_id)}
    target_ids = [tx.category_id, *ancestor_ids(cats_by_id, tx.category_id)]
    matched = None
    for cid in target_ids:
        matched = next((b for b in budgets if b["category_id"] == cid), None)
        if matched:
            break
    if not matched:
        return None
    rem = int(matched["remaining"])
    pct = int(matched["percent"])
    b_name = matched["category_name"]
    if rem < 0:
        return f"⚠️ Anggaran {b_name} terlampaui {_fmt_rp(abs(rem))} ({pct}%)"
    warn = "⚠️ " if matched["status"] == "warning" else ""
    return f"{warn}Sisa anggaran {b_name}: {_fmt_rp(rem)} ({pct}%)"


def _format_saved_text(db, owner_id: str, tx: Transaction, meta: dict | None = None) -> str:
    meta = meta or {}
    settings = get_settings(db, owner_id)
    today_wib = datetime.now(JAKARTA).date()
    acc = db.scalar(select(Account).where(Account.owner_id == owner_id, Account.id == tx.account_id))
    to_acc = (
        db.scalar(select(Account).where(Account.owner_id == owner_id, Account.id == tx.to_account_id))
        if tx.to_account_id
        else None
    )
    cat = (
        db.scalar(select(Category).where(Category.owner_id == owner_id, Category.id == tx.category_id))
        if tx.category_id
        else None
    )
    tx_type = meta.get("transaction_type")
    engine = meta.get("engine")
    guessed_tag = " (dompet default)" if meta.get("account_guessed") else ""

    if tx.kind == "transfer":
        fee_label = f" (+admin {_fmt_rp(tx.fee)})" if tx.fee > 0 else ""
        route_label = f"{acc.name if acc else '-'} → {to_acc.name if to_acc else '-'}{guessed_tag}"
        header = f"✓ Tercatat · ⇄ Transfer {_fmt_rp(tx.amount)}{fee_label}\n{route_label}"
        meta_parts = [p for p in (tx.date.isoformat(), tx_type) if p]
    elif tx.kind == "income":
        header = f"✓ Tercatat · +{_fmt_rp(tx.amount)} · {acc.name if acc else '-'}{guessed_tag}"
        meta_parts = [p for p in (tx.date.isoformat(), cat.name if cat else None, tx_type) if p]
    else:
        header = f"✓ Tercatat · −{_fmt_rp(tx.amount)} · {acc.name if acc else '-'}{guessed_tag}"
        meta_parts = [p for p in (tx.date.isoformat(), cat.name if cat else None, tx_type) if p]

    lines = [header]
    if meta_parts:
        lines.append(" · ".join(meta_parts))
    if tx.description:
        lines.append(tx.description)
    if engine == "antigravity":
        lines.append("(Antigravity AI)")
    elif engine == "gemini":
        lines.append("(AI Vision)")

    budget_line = _budget_feedback_line(db, owner_id, tx, cat, settings.get("monthly_start_day", 1))
    if budget_line:
        lines.append(budget_line)

    bal_parts = []
    if acc:
        bal = balance(db, acc, today_wib)
        if bal is not None:
            bal_parts.append(f"Saldo {acc.name}: {_fmt_rp(bal)}")
    if to_acc:
        to_bal = balance(db, to_acc, today_wib)
        if to_bal is not None:
            bal_parts.append(f"{to_acc.name}: {_fmt_rp(to_bal)}")
    if bal_parts:
        lines.append(" · ".join(bal_parts))
    return "\n".join(lines)


def _saved_tx_buttons(tx: Transaction) -> list[list[dict]]:
    row = []
    if tx.kind in ("expense", "income"):
        row.append({"text": "Ganti Kategori", "callback_data": f"chcat|{tx.id}"})
    row.append({"text": "Ganti Dompet", "callback_data": f"chacc|{tx.id}"})
    row.append({"text": "Hapus", "callback_data": f"undo|{tx.id}"})
    return [row]


def _build_saved_reply(db, owner_id: str, tx: Transaction, chat_id, meta: dict | None = None) -> dict:
    return reply(chat_id, _format_saved_text(db, owner_id, tx, meta=meta), rows=_saved_tx_buttons(tx))


def _resolve_prefixed(db, model, owner_id: str, prefix: str):
    clean = (prefix or "").strip()
    if not clean:
        return None
    exact = db.scalar(select(model).where(model.owner_id == owner_id, model.id == clean))
    if exact:
        return exact
    return db.scalar(select(model).where(model.owner_id == owner_id, model.id.startswith(clean)).limit(1))
