"""Lightweight in-process asyncio scheduler for recurring bills, Telegram reminders, daily recap, and job cleanup."""
import asyncio
import hashlib
import logging
import os
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.auth import configured_owner
from ..core.config import JAKARTA, is_test_env
from ..core.db import SessionLocal, lock_owner
from ..core.http_client import get_http_client
from ..core.realtime import notify as realtime_notify
from ..models import Account, Category, Evidence, FileJob, RecurringBill, RecurringBillLog, job_now
from ..schemas import RecurringBillPayIn
from .backup_export import encrypt_owner_snapshot
from .bills import pay_recurring_bill
from .jobs import purge_remote_file
from .settings import get_settings
from .telegram import is_daily_recap_enabled, maybe_send_daily_recap

logger = logging.getLogger("samsaku.scheduler")


def _fmt_rp(amount: int) -> str:
    prefix = "−Rp" if amount < 0 else "Rp"
    return prefix + f"{abs(amount):,}".replace(",", ".")


def is_scheduler_enabled() -> bool:
    if is_test_env():
        return False
    raw = (os.environ.get("SAMSAKU_SCHEDULER_ENABLED") or "1").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def scheduler_interval_seconds() -> int:
    raw = (os.environ.get("SAMSAKU_SCHEDULER_INTERVAL_SECONDS") or "900").strip()
    try:
        return max(60, int(raw))
    except ValueError:
        return 900


def send_telegram_message(chat_id: str, text: str, rows: list[list[dict]] | None = None) -> bool:
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    target_chat = (chat_id or os.environ.get("TELEGRAM_USER_ID") or "").strip()
    if not token or not target_chat:
        return False
    payload: dict = {"chat_id": target_chat, "text": text}
    if rows:
        payload["reply_markup"] = {"inline_keyboard": rows}
    res = get_http_client().post(
        f"https://api.telegram.org/bot{token}/sendMessage",
        json=payload,
        timeout=15,
    )
    res.raise_for_status()
    return True


def format_bill_reminder_text(
    bill: RecurringBill,
    *,
    days_until: int,
    account_name: str | None = None,
    category_name: str | None = None,
) -> str:
    due_iso = bill.next_due_date.isoformat()
    if days_until < 0:
        header = f"⚠️ Tagihan Terlewat {abs(days_until)} hari · {due_iso}"
    elif days_until == 0:
        header = f"⏰ Pengingat Tagihan · Jatuh Tempo Hari Ini ({due_iso})"
    elif days_until == 1:
        header = f"⏰ Pengingat Tagihan · Besok ({due_iso})"
    else:
        header = f"⏰ Pengingat Tagihan · H-{days_until} ({due_iso})"

    inst_suffix = (
        f" (Cicilan {bill.paid_installments + 1}/{bill.total_installments})"
        if bill.kind == "installment" and bill.total_installments
        else ""
    )
    lines = [header, f"{bill.name}{inst_suffix} · {_fmt_rp(bill.amount)}"]
    meta = []
    if account_name:
        meta.append(f"Dompet: {account_name}")
    if category_name:
        meta.append(f"Kategori: {category_name}")
    if meta:
        lines.append(" · ".join(meta))
    if bill.note:
        lines.append(bill.note)
    return "\n".join(lines)


def _bill_reminder_buttons(bill_id: str, due_date: date) -> list[list[dict]]:
    due_iso = due_date.isoformat()
    prefix = bill_id[:24]
    return [
        [
            {"text": "✓ Tandai Lunas", "callback_data": f"bpay|{prefix}|{due_iso}"},
            {"text": "Lewati", "callback_data": f"bskip|{prefix}|{due_iso}"},
        ]
    ]


def process_recurring_bills_tick(
    db: Session,
    owner_id: str,
    *,
    now_dt: datetime | None = None,
    sender=None,
) -> dict:
    """Execute due auto-post bills and send idempotent Telegram reminders (never holding locks over HTTP)."""
    current = now_dt or datetime.now(JAKARTA)
    if current.tzinfo is None:
        current = current.replace(tzinfo=JAKARTA)
    now_wib = current.astimezone(JAKARTA)
    today_wib = now_wib.date()
    now_utc = now_wib.astimezone(timezone.utc)

    active_bills = list(
        db.scalars(
            select(RecurringBill)
            .where(RecurringBill.owner_id == owner_id, RecurringBill.active.is_(True))
            .order_by(RecurringBill.next_due_date)
        ).all()
    )
    if not active_bills:
        return {"auto_posted": [], "reminded": []}

    settings = get_settings(db, owner_id)
    accounts_map = {a.id: a for a in db.scalars(select(Account).where(Account.owner_id == owner_id)).all()}
    categories_map = {c.id: c for c in db.scalars(select(Category).where(Category.owner_id == owner_id)).all()}
    chat_id = (os.environ.get("TELEGRAM_USER_ID") or "").strip()

    auto_posted: list[str] = []
    reminded: list[str] = []

    def _deliver(text: str, buttons: list[list[dict]] | None = None) -> bool:
        if sender is not None:
            sender(chat_id or "0", text, buttons)
            return True
        return send_telegram_message(chat_id, text, buttons)

    # 1. Process due auto-post bills (short per-bill lock)
    for bill in active_bills:
        if not bill.auto_post or bill.next_due_date > today_wib:
            continue
        acc_id = bill.account_id or settings.get("default_account_id")
        acc = accounts_map.get(acc_id) if acc_id else None
        if not acc:
            continue
        due_date = bill.next_due_date
        pay_date = due_date
        if acc.opening_date and pay_date < acc.opening_date:
            pay_date = max(today_wib, acc.opening_date)
        try:
            res = pay_recurring_bill(
                db,
                owner_id,
                bill.id,
                RecurringBillPayIn(account_id=acc.id, date=pay_date),
                expected_due_date=due_date,
            )
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.warning("Auto-post failed for bill %s: %s", bill.id, exc)
            continue

        if res.get("already_processed"):
            continue
        auto_posted.append(bill.id)
        realtime_notify(owner_id, "bill:autopost", f"Auto-debit tercatat: {bill.name}")
        try:
            done_note = "\n🎉 Cicilan lunas seluruhnya!" if res.get("completed") else ""
            notice = f"✓ Auto-debit tercatat · {bill.name}\n−{_fmt_rp(res['amount'])} · {acc.name} ({pay_date.isoformat()}){done_note}"
            _deliver(notice, None)
        except Exception as notify_exc:
            logger.warning("Telegram notice failed for auto-posted bill %s: %s", bill.id, notify_exc)

    # 2. Send Telegram reminders for non-auto-post bills within remind window
    for bill in active_bills:
        if bill.auto_post:
            continue
        window_end = today_wib + timedelta(days=bill.remind_days_before)
        if bill.next_due_date > window_end:
            continue
        due_date = bill.next_due_date

        lock_owner(db, owner_id)
        fresh = db.get(RecurringBill, bill.id)
        if not fresh or fresh.owner_id != owner_id or not fresh.active or fresh.next_due_date != due_date:
            db.rollback()
            continue
        log = db.scalar(
            select(RecurringBillLog).where(
                RecurringBillLog.owner_id == owner_id,
                RecurringBillLog.bill_id == fresh.id,
                RecurringBillLog.due_date == due_date,
            )
        )
        if log and log.status in ("paid", "skipped"):
            db.rollback()
            continue

        should_remind = False
        if log is None or log.reminded_at is None:
            should_remind = True
        else:
            reminded_ts = log.reminded_at
            if reminded_ts.tzinfo is None:
                reminded_ts = reminded_ts.replace(tzinfo=timezone.utc)
            reminded_wib_date = reminded_ts.astimezone(JAKARTA).date()
            if reminded_wib_date < today_wib and today_wib >= due_date:
                should_remind = True

        days_until = (due_date - today_wib).days
        acc_name = accounts_map[fresh.account_id].name if fresh.account_id in accounts_map else None
        cat_name = categories_map[fresh.category_id].name if fresh.category_id in categories_map else None
        reminder_text = format_bill_reminder_text(
            fresh,
            days_until=days_until,
            account_name=acc_name,
            category_name=cat_name,
        )
        buttons = _bill_reminder_buttons(fresh.id, due_date)
        db.rollback()  # Never hold advisory lock during outbound Telegram HTTP I/O

        if not should_remind:
            continue

        try:
            sent = _deliver(reminder_text, buttons)
        except Exception as send_exc:
            logger.warning("Telegram reminder delivery failed for bill %s: %s", fresh.id, send_exc)
            continue

        if not sent:
            continue

        lock_owner(db, owner_id)
        again = db.scalar(
            select(RecurringBillLog).where(
                RecurringBillLog.owner_id == owner_id,
                RecurringBillLog.bill_id == fresh.id,
                RecurringBillLog.due_date == due_date,
            )
        )
        if again:
            if again.status not in ("paid", "skipped"):
                again.reminded_at = now_utc
        else:
            db.add(
                RecurringBillLog(
                    owner_id=owner_id,
                    bill_id=fresh.id,
                    due_date=due_date,
                    status="reminded",
                    reminded_at=now_utc,
                )
            )
        db.commit()
        reminded.append(fresh.id)

    return {"auto_posted": auto_posted, "reminded": reminded}


def purge_expired_file_jobs(db: Session, owner_id: str, *, limit: int = 5) -> int:
    """Clear expired or completed temporary FileJob payloads in small batches."""
    purged_count = 0
    for _ in range(limit):
        lock_owner(db, owner_id)
        old = db.scalar(
            select(FileJob)
            .where(
                FileJob.owner_id == owner_id,
                (FileJob.data.is_not(None) | FileJob.object_key.is_not(None)),
                ((FileJob.expires_at <= job_now()) | FileJob.status.in_(["done", "review"])),
            )
            .order_by(FileJob.created_at)
            .limit(1)
            .with_for_update()
        )
        if not old:
            db.rollback()
            break
        if old.expires_at <= job_now() and old.status in ("preview", "uploaded", "approved"):
            old.status, old.result = "expired", None
        old.data = None
        purge_key = old.object_key
        old_id = old.id
        db.commit()
        purged_count += 1
        if purge_key:
            try:
                purge_remote_file(purge_key)
                lock_owner(db, owner_id)
                refreshed = db.get(FileJob, old_id)
                if refreshed and refreshed.owner_id == owner_id:
                    refreshed.object_key = None
                db.commit()
            except Exception as exc:
                db.rollback()
                logger.warning("Failed to purge remote file job %s: %s", old_id, exc)
    return purged_count


def is_telegram_backup_enabled() -> bool:
    raw = (os.environ.get("SAMSAKU_TELEGRAM_BACKUP_ENABLED") or "0").strip().lower()
    return raw in {"1", "true", "yes", "on"}


def telegram_backup_interval_days() -> int:
    raw = (os.environ.get("SAMSAKU_TELEGRAM_BACKUP_DAYS") or "7").strip()
    try:
        return max(1, min(30, int(raw)))
    except ValueError:
        return 7


def connector_stale_days() -> int:
    raw = (os.environ.get("SAMSAKU_CONNECTOR_STALE_DAYS") or "7").strip()
    try:
        return max(0, min(60, int(raw)))
    except ValueError:
        return 7


def send_telegram_document(chat_id: str, filename: str, content: bytes, caption: str) -> bool:
    token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    target_chat = (chat_id or os.environ.get("TELEGRAM_USER_ID") or "").strip()
    if not token or not target_chat:
        return False
    res = get_http_client().post(
        f"https://api.telegram.org/bot{token}/sendDocument",
        data={"chat_id": target_chat, "caption": caption},
        files={"document": (filename, content, "application/octet-stream")},
        timeout=30,
    )
    res.raise_for_status()
    return True


def maybe_send_scheduled_backup(
    db: Session,
    owner_id: str,
    *,
    now_dt: datetime | None = None,
    document_sender=None,
) -> dict:
    """Send scheduled AES-256 encrypted ledger snapshot to owner's private Telegram chat (idempotent)."""
    if not is_telegram_backup_enabled():
        return {"sent": False, "reason": "disabled"}
    passphrase = (os.environ.get("SAMSAKU_BACKUP_PASSPHRASE") or "").strip()
    if len(passphrase) < 8:
        return {"sent": False, "reason": "missing_passphrase"}

    current = now_dt or datetime.now(JAKARTA)
    if current.tzinfo is None:
        current = current.replace(tzinfo=JAKARTA)
    now_wib = current.astimezone(JAKARTA)
    now_utc = now_wib.astimezone(timezone.utc)
    day = now_wib.date()
    interval = telegram_backup_interval_days()

    lock_owner(db, owner_id)
    last_backup = db.scalar(
        select(func.max(Evidence.occurred_at)).where(
            Evidence.owner_id == owner_id,
            Evidence.source == "telegram_backup",
        )
    )
    if last_backup is not None:
        if last_backup.tzinfo is None:
            last_backup = last_backup.replace(tzinfo=timezone.utc)
        if (now_utc - last_backup) < timedelta(days=interval):
            db.rollback()
            return {"sent": False, "reason": "recent_backup"}

    blob = encrypt_owner_snapshot(db, owner_id, passphrase)
    db.rollback()  # Never hold advisory lock during outbound Telegram file upload

    filename = f"SamSaku_backup_{day.isoformat()}.samsaku.enc"
    caption = f"🔐 Backup Terenkripsi SamSaku · {day.isoformat()} (AES-256-GCM · {len(blob):,} byte)"
    chat_id = (os.environ.get("TELEGRAM_USER_ID") or "").strip()
    if document_sender is not None:
        document_sender(chat_id or "0", filename, blob, caption)
    else:
        if not send_telegram_document(chat_id, filename, blob, caption):
            return {"sent": False, "reason": "not_configured"}

    marker_id = f"backup:{day.isoformat()}"
    lock_owner(db, owner_id)
    exists = db.scalar(
        select(Evidence.id).where(
            Evidence.owner_id == owner_id,
            Evidence.source == "telegram_backup",
            Evidence.external_id == marker_id,
        )
    )
    if not exists:
        db.add(
            Evidence(
                owner_id=owner_id,
                source="telegram_backup",
                external_id=marker_id,
                digest=hashlib.sha256(blob).hexdigest(),
                occurred_at=now_utc,
                text=caption,
                status="posted",
                parsed={"date": day.isoformat(), "size_bytes": len(blob)},
            )
        )
    db.commit()
    return {"sent": True, "date": day.isoformat(), "size_bytes": len(blob)}


def maybe_send_connector_health_alert(
    db: Session,
    owner_id: str,
    *,
    now_dt: datetime | None = None,
    sender=None,
) -> dict:
    """Alert owner at most once per ISO week if a previously active BCA/GoPay connector goes silent."""
    stale_limit = connector_stale_days()
    if stale_limit <= 0:
        return {"sent": False, "reason": "disabled"}

    current = now_dt or datetime.now(JAKARTA)
    if current.tzinfo is None:
        current = current.replace(tzinfo=JAKARTA)
    now_wib = current.astimezone(JAKARTA)
    now_utc = now_wib.astimezone(timezone.utc)
    iso_year, iso_week, _ = now_wib.date().isocalendar()
    marker_id = f"health:{iso_year}-W{iso_week:02d}"

    latest = dict(
        db.execute(
            select(Evidence.source, func.max(Evidence.received_at))
            .where(Evidence.owner_id == owner_id, Evidence.source.in_(["bca", "gopay"]))
            .group_by(Evidence.source)
        ).all()
    )
    stale_sources: list[tuple[str, int]] = []
    for src, ts in latest.items():
        if ts is None:
            continue
        ts_utc = ts.replace(tzinfo=timezone.utc) if ts.tzinfo is None else ts.astimezone(timezone.utc)
        age_days = int((now_utc - ts_utc).total_seconds() // 86400)
        if age_days >= stale_limit:
            stale_sources.append((src.upper(), age_days))
    if not stale_sources:
        return {"sent": False, "reason": "healthy"}

    lock_owner(db, owner_id)
    already = db.scalar(
        select(Evidence.id).where(
            Evidence.owner_id == owner_id,
            Evidence.source == "telegram_health",
            Evidence.external_id == marker_id,
        )
    )
    db.rollback()
    if already:
        return {"sent": False, "reason": "already_alerted"}

    details = " · ".join(f"{name} ({days} hari pasif)" for name, days in sorted(stale_sources))
    text = f"🩺 Pantauan Konektor SamSaku\n{details}\nPeriksa skrip Gmail / aplikasi Android jika Anda mengharapkan mutasi otomatis."
    chat_id = (os.environ.get("TELEGRAM_USER_ID") or "").strip()
    if sender is not None:
        sender(chat_id or "0", text, None)
    else:
        if not send_telegram_message(chat_id, text, None):
            return {"sent": False, "reason": "not_configured"}

    lock_owner(db, owner_id)
    again = db.scalar(
        select(Evidence.id).where(
            Evidence.owner_id == owner_id,
            Evidence.source == "telegram_health",
            Evidence.external_id == marker_id,
        )
    )
    if not again:
        db.add(
            Evidence(
                owner_id=owner_id,
                source="telegram_health",
                external_id=marker_id,
                digest=hashlib.sha256(marker_id.encode()).hexdigest(),
                occurred_at=now_utc,
                text=text,
                status="posted",
                parsed={"stale": [{"source": s, "days": d} for s, d in stale_sources]},
            )
        )
    db.commit()
    return {"sent": True, "stale": [s for s, _ in stale_sources]}


def run_scheduled_cycle(
    db: Session,
    owner_id: str,
    *,
    now_dt: datetime | None = None,
    sender=None,
    document_sender=None,
) -> dict:
    """Single idempotent scheduler pass: auto-post bills, Telegram reminders, daily recap, backups, health alert, file cleanup."""
    bills_result = process_recurring_bills_tick(db, owner_id, now_dt=now_dt, sender=sender)

    recap_result: dict = {"sent": False, "reason": "disabled"}
    if is_daily_recap_enabled():
        recap_sender = (lambda cid, txt: sender(cid, txt, None)) if sender is not None else None
        try:
            recap_result = maybe_send_daily_recap(db, owner_id, now_dt=now_dt, sender=recap_sender)
        except Exception as exc:
            db.rollback()
            logger.warning("Scheduled daily recap failed: %s", exc)
            recap_result = {"sent": False, "reason": "error"}

    backup_result: dict = {"sent": False, "reason": "disabled"}
    if is_telegram_backup_enabled():
        try:
            backup_result = maybe_send_scheduled_backup(
                db, owner_id, now_dt=now_dt, document_sender=document_sender
            )
        except Exception as exc:
            db.rollback()
            logger.warning("Scheduled Telegram backup failed: %s", exc)
            backup_result = {"sent": False, "reason": "error"}

    health_result: dict = {"sent": False, "reason": "skipped"}
    try:
        health_result = maybe_send_connector_health_alert(db, owner_id, now_dt=now_dt, sender=sender)
    except Exception as exc:
        db.rollback()
        logger.warning("Scheduled connector health check failed: %s", exc)
        health_result = {"sent": False, "reason": "error"}

    purged = 0
    try:
        purged = purge_expired_file_jobs(db, owner_id)
    except Exception as exc:
        db.rollback()
        logger.warning("Scheduled file-job cleanup failed: %s", exc)

    return {
        "auto_posted": bills_result["auto_posted"],
        "reminded": bills_result["reminded"],
        "recap": recap_result,
        "backup": backup_result,
        "connector_health": health_result,
        "purged_jobs": purged,
    }


def _run_once_safe() -> None:
    try:
        with SessionLocal() as db:
            run_scheduled_cycle(db, configured_owner())
    except Exception as exc:
        logger.warning("In-process scheduler cycle error: %s", exc)


async def _scheduler_loop(stop_event: asyncio.Event, interval_seconds: int) -> None:
    logger.info("SamSaku in-process scheduler started (interval=%ss).", interval_seconds)
    try:
        await asyncio.wait_for(stop_event.wait(), timeout=20)
        return
    except asyncio.TimeoutError:
        pass

    while not stop_event.is_set():
        await asyncio.to_thread(_run_once_safe)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval_seconds)
        except asyncio.TimeoutError:
            continue


def start_scheduler_if_enabled() -> tuple[asyncio.Task | None, asyncio.Event | None]:
    if not is_scheduler_enabled():
        return None, None
    stop_event = asyncio.Event()
    task = asyncio.create_task(_scheduler_loop(stop_event, scheduler_interval_seconds()), name="samsaku-scheduler")
    return task, stop_event


async def stop_scheduler(task: asyncio.Task | None, stop_event: asyncio.Event | None) -> None:
    if stop_event is not None:
        stop_event.set()
    if task is not None:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
