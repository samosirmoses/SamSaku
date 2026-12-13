"""Self-service AES-256-GCM encrypted ledger snapshot (export, verify, restore) & full multi-sheet Excel archive."""
from collections import defaultdict
from datetime import date, datetime, timezone
import gzip
from io import BytesIO
import json
import os
import threading
import zlib
from uuid import NAMESPACE_OID, uuid5

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from fastapi import HTTPException
from openpyxl import Workbook
from sqlalchemy import Date, DateTime, delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..core.db import lock_owner
from ..models import (
    Account,
    Alias,
    Allocation,
    AssetValuation,
    Budget,
    BudgetMonth,
    Category,
    Entry,
    Evidence,
    FileJob,
    Goal,
    ImportEntry,
    Merchant,
    MonthPlan,
    RecurringBill,
    RecurringBillLog,
    Reserve,
    ReserveMovement,
    Scheme,
    Split,
    Transaction,
    UserSettings,
)
from .accounts import list_accounts_with_stats
from .common import columns, rows
from .reports import safe_cell

BACKUP_MAGIC = b"SAMSAKU1"
KDF_ITERATIONS = 200_000
RESTORE_CONFIRMATION_PHRASE = "PULIHKAN DATA"
BACKUP_LOCK_TIMEOUT_SECONDS = 0.5
# Upper bound for the decompressed JSON of one snapshot. Guards the 384 MB API container
# against a tiny "gzip bomb" upload that would otherwise inflate to gigabytes.
MAX_SNAPSHOT_JSON_BYTES = 64 * 1024 * 1024
_BACKUP_SEMAPHORE = threading.BoundedSemaphore(1)

# Ordered parent -> child for FK-safe restore.
_RESTORE_TABLES: list[tuple[str, type]] = [
    ("accounts", Account),
    ("categories", Category),
    ("merchants", Merchant),
    ("merchant_aliases", Alias),
    ("user_settings", UserSettings),
    ("budgets", Budget),
    ("budget_months", BudgetMonth),
    ("month_plans", MonthPlan),
    ("goals", Goal),
    ("schemes", Scheme),
    ("scheme_applications", Allocation),
    ("transactions", Transaction),
    ("account_entries", Entry),
    ("transaction_allocations", Split),
    ("reserves", Reserve),
    ("reserve_movements", ReserveMovement),
    ("recurring_bills", RecurringBill),
    ("recurring_bill_logs", RecurringBillLog),
    ("asset_valuations", AssetValuation),
    ("source_events", Evidence),
    ("file_jobs", FileJob),
    ("import_entries", ImportEntry),
]


def _json_value(val):
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    return val


def _serialize_rows(items, *, exclude: set[str] | None = None) -> list[dict]:
    skip = exclude or set()
    return [{k: _json_value(v) for k, v in columns(obj).items() if k not in skip} for obj in items]


def _derive_key(passphrase: str, salt: bytes) -> bytes:
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=KDF_ITERATIONS,
    )
    return kdf.derive(passphrase.encode("utf-8"))


def export_owner_snapshot(db: Session, owner_id: str) -> dict:
    """Export complete owner ledger tables into a deterministic JSON-serializable snapshot (read-only)."""
    file_jobs = list(
        db.scalars(
            select(FileJob)
            .where(FileJob.owner_id == owner_id)
            .order_by(FileJob.created_at.asc())
        ).all()
    )
    import_entries = list(
        db.scalars(
            select(ImportEntry)
            .where(ImportEntry.owner_id == owner_id)
            .order_by(ImportEntry.id.asc())
        ).all()
    )
    return {
        "format": "samsaku-ledger-snapshot",
        "version": "3.3.0",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "owner_id": owner_id,
        "data": {
            "user_settings": _serialize_rows(rows(db, UserSettings, owner_id)),
            "accounts": _serialize_rows(rows(db, Account, owner_id)),
            "categories": _serialize_rows(rows(db, Category, owner_id)),
            "merchants": _serialize_rows(rows(db, Merchant, owner_id)),
            "merchant_aliases": _serialize_rows(rows(db, Alias, owner_id)),
            "budgets": _serialize_rows(rows(db, Budget, owner_id)),
            "budget_months": _serialize_rows(rows(db, BudgetMonth, owner_id)),
            "month_plans": _serialize_rows(rows(db, MonthPlan, owner_id)),
            "goals": _serialize_rows(rows(db, Goal, owner_id)),
            "schemes": _serialize_rows(rows(db, Scheme, owner_id)),
            "scheme_applications": _serialize_rows(rows(db, Allocation, owner_id)),
            "transactions": _serialize_rows(
                db.scalars(
                    select(Transaction)
                    .where(Transaction.owner_id == owner_id)
                    .order_by(Transaction.date.asc(), Transaction.created_at.asc())
                ).all()
            ),
            "account_entries": _serialize_rows(rows(db, Entry, owner_id)),
            "transaction_allocations": _serialize_rows(rows(db, Split, owner_id)),
            "reserves": _serialize_rows(rows(db, Reserve, owner_id)),
            "reserve_movements": _serialize_rows(rows(db, ReserveMovement, owner_id)),
            "recurring_bills": _serialize_rows(rows(db, RecurringBill, owner_id)),
            "recurring_bill_logs": _serialize_rows(rows(db, RecurringBillLog, owner_id)),
            "asset_valuations": _serialize_rows(rows(db, AssetValuation, owner_id)),
            "source_events": _serialize_rows(
                db.scalars(
                    select(Evidence)
                    .where(Evidence.owner_id == owner_id)
                    .order_by(Evidence.occurred_at.asc())
                ).all()
            ),
            "file_jobs": _serialize_rows(file_jobs, exclude={"data", "object_key"}),
            "import_entries": _serialize_rows(import_entries, exclude={"id"}),
        },
    }


def encrypt_snapshot_bytes(snapshot: dict, passphrase: str) -> bytes:
    """Compress snapshot with gzip and encrypt using PBKDF2-HMAC-SHA256 + AES-256-GCM."""
    if not passphrase or len(passphrase) < 8:
        raise ValueError("Passphrase minimal 8 karakter.")
    raw = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    compressed = gzip.compress(raw, compresslevel=6)
    salt = os.urandom(16)
    nonce = os.urandom(12)
    key = _derive_key(passphrase, salt)
    ciphertext = AESGCM(key).encrypt(nonce, compressed, BACKUP_MAGIC)
    return BACKUP_MAGIC + salt + nonce + ciphertext


def encrypt_owner_snapshot(db: Session, owner_id: str, passphrase: str) -> bytes:
    if not _BACKUP_SEMAPHORE.acquire(timeout=BACKUP_LOCK_TIMEOUT_SECONDS):
        raise HTTPException(429, "Proses backup lain sedang berjalan. Coba beberapa detik lagi.")
    try:
        snapshot = export_owner_snapshot(db, owner_id)
        return encrypt_snapshot_bytes(snapshot, passphrase)
    finally:
        _BACKUP_SEMAPHORE.release()


def decrypt_owner_snapshot(blob: bytes, passphrase: str) -> dict:
    """Verify header, decrypt AES-256-GCM envelope, and return parsed snapshot dict."""
    if len(blob) < len(BACKUP_MAGIC) + 16 + 12 + 16 or not blob.startswith(BACKUP_MAGIC):
        raise ValueError("Format arsip terenkripsi SamSaku tidak dikenali.")
    offset = len(BACKUP_MAGIC)
    salt = blob[offset : offset + 16]
    nonce = blob[offset + 16 : offset + 28]
    ciphertext = blob[offset + 28 :]
    key = _derive_key(passphrase, salt)
    compressed = AESGCM(key).decrypt(nonce, ciphertext, BACKUP_MAGIC)
    return json.loads(_bounded_gunzip(compressed, MAX_SNAPSHOT_JSON_BYTES).decode("utf-8"))


def _bounded_gunzip(compressed: bytes, limit: int) -> bytes:
    """gzip-decompress at most ``limit`` bytes; reject anything larger instead of exhausting RAM."""
    inflater = zlib.decompressobj(wbits=16 + zlib.MAX_WBITS)
    try:
        raw = inflater.decompress(compressed, limit + 1)
    except zlib.error as err:
        raise ValueError("Isi arsip rusak.") from err
    if len(raw) > limit or inflater.unconsumed_tail:
        raise ValueError(f"Isi arsip melebihi batas {limit // (1024 * 1024)} MB setelah dibuka.")
    if not inflater.eof:
        raise ValueError("Isi arsip terpotong.")
    return raw


def _decrypt_and_validate(blob: bytes, passphrase: str) -> dict:
    if not passphrase or len(passphrase) < 8:
        raise HTTPException(422, "Passphrase minimal 8 karakter.")
    try:
        snapshot = decrypt_owner_snapshot(blob, passphrase)
    except InvalidTag:
        raise HTTPException(422, "Passphrase salah atau file cadangan telah rusak.")
    except (ValueError, OSError, UnicodeDecodeError) as err:
        raise HTTPException(422, f"Arsip cadangan tidak valid: {err}") from err
    if not isinstance(snapshot, dict) or snapshot.get("format") != "samsaku-ledger-snapshot":
        raise HTTPException(422, "Format isi snapshot tidak dikenali sebagai arsip SamSaku.")
    version = str(snapshot.get("version") or "")
    if not version.startswith("3."):
        raise HTTPException(422, f"Versi snapshot tidak didukung ({version or 'kosong'}).")
    data = snapshot.get("data")
    if not isinstance(data, dict):
        raise HTTPException(422, "Struktur data snapshot tidak valid.")
    return snapshot


def verify_owner_snapshot(blob: bytes, passphrase: str) -> dict:
    """Decrypt and validate a .samsaku.enc archive without modifying the database."""
    if not _BACKUP_SEMAPHORE.acquire(timeout=BACKUP_LOCK_TIMEOUT_SECONDS):
        raise HTTPException(429, "Proses backup/pemulihan lain sedang berjalan. Coba beberapa detik lagi.")
    try:
        snapshot = _decrypt_and_validate(blob, passphrase)
    finally:
        _BACKUP_SEMAPHORE.release()

    data = snapshot["data"]
    counts = {
        table_name: len(data.get(table_name) or [])
        for table_name, _ in _RESTORE_TABLES
        if isinstance(data.get(table_name), list)
    }
    return {
        "valid": True,
        "format": snapshot["format"],
        "version": str(snapshot.get("version") or ""),
        "exported_at": snapshot.get("exported_at"),
        "counts": counts,
        "total_records": sum(counts.values()),
    }


def _coerce_row(model, row: dict, owner_id: str) -> dict:
    """Validate and coerce JSON snapshot dict into typed ORM constructor kwargs bound to owner_id."""
    if not isinstance(row, dict):
        raise HTTPException(422, f"Baris tidak valid pada tabel {model.__tablename__}.")
    result: dict = {}
    for col in model.__table__.columns:
        name = col.name
        if name == "owner_id":
            result["owner_id"] = owner_id
            continue
        if model is FileJob and name in ("data", "object_key"):
            result[name] = None
            continue
        if model is ImportEntry and name == "id":
            continue
        if name not in row:
            continue
        val = row[name]
        if val is None:
            result[name] = None
            continue
        if isinstance(col.type, DateTime):
            if isinstance(val, str):
                dt = datetime.fromisoformat(val)
                if not col.type.timezone and dt.tzinfo is not None:
                    dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
                elif col.type.timezone and dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                result[name] = dt
            else:
                result[name] = val
        elif isinstance(col.type, Date):
            result[name] = date.fromisoformat(val) if isinstance(val, str) else val
        else:
            result[name] = val
    return result


def _order_self_referential(rows_list: list[dict], parent_field: str) -> list[dict]:
    """Ensure parent rows (parent_field is None or unseen) are inserted before child rows."""
    by_id = {r.get("id"): r for r in rows_list if isinstance(r, dict) and r.get("id")}
    ordered: list[dict] = []
    emitted: set[str] = set()

    def emit(item: dict, stack: set[str]) -> None:
        item_id = item.get("id")
        if item_id in emitted:
            return
        parent_id = item.get(parent_field)
        if parent_id and parent_id in by_id and parent_id not in emitted and parent_id not in stack:
            emit(by_id[parent_id], stack | ({item_id} if item_id else set()))
        ordered.append(item)
        if item_id:
            emitted.add(item_id)

    for item in rows_list:
        if isinstance(item, dict):
            emit(item, set())
    return ordered


_UUID_FK_FIELDS: dict[str, tuple[str, ...]] = {
    "categories": ("parent_id",),
    "merchants": ("default_category_id",),
    "merchant_aliases": ("merchant_id",),
    "user_settings": ("default_account_id",),
    "budgets": ("category_id",),
    "budget_months": ("category_id",),
    "scheme_applications": ("scheme_id",),
    "transactions": ("account_id", "to_account_id", "category_id", "merchant_id", "original_id"),
    "account_entries": ("transaction_id", "account_id"),
    "transaction_allocations": ("transaction_id", "category_id"),
    "reserves": ("application_id", "scheme_id", "income_id", "account_id", "goal_id"),
    "reserve_movements": ("reserve_id", "transaction_id", "category_id"),
    "recurring_bills": ("account_id", "category_id"),
    "recurring_bill_logs": ("bill_id", "transaction_id"),
    "asset_valuations": ("account_id",),
    "source_events": ("transaction_id",),
    "import_entries": ("job_id", "record_id"),
}


def _reject_foreign_references(data: dict) -> None:
    """Every real foreign key in a snapshot must point at a row inside the same snapshot.

    Foreign keys are not owner-scoped in the schema, so without this check a hand-crafted
    snapshot could attach the restoring user's rows to another user's accounts/categories.
    """
    own_ids: set[str] = set()
    for table_name, _ in _RESTORE_TABLES:
        items = data.get(table_name)
        if isinstance(items, list):
            own_ids.update(str(r["id"]) for r in items if isinstance(r, dict) and r.get("id"))
    for table_name, model in _RESTORE_TABLES:
        items = data.get(table_name)
        fk_cols = [c.name for c in model.__table__.columns if c.foreign_keys]
        if not isinstance(items, list) or not fk_cols:
            continue
        for row in items:
            if not isinstance(row, dict):
                continue
            for fk in fk_cols:
                ref = row.get(fk)
                if ref is not None and str(ref) not in own_ids:
                    raise HTTPException(
                        422,
                        f"Snapshot merujuk data di luar arsip ({table_name}.{fk}). Data lama tetap utuh.",
                    )


def _remap_snapshot_uuids(data: dict, owner_id: str) -> dict:
    """Deterministically remap all row PKs & FKs when restoring a snapshot under a different owner_id."""
    id_map: dict[str, str] = {}

    def map_id(raw: object) -> object:
        if not isinstance(raw, str) or not raw:
            return raw
        if raw not in id_map:
            id_map[raw] = str(uuid5(NAMESPACE_OID, f"samsaku:{owner_id}:{raw}"))
        return id_map[raw]

    remapped: dict = {}
    for table_name, _ in _RESTORE_TABLES:
        raw_items = data.get(table_name)
        if not isinstance(raw_items, list):
            remapped[table_name] = raw_items
            continue
        fk_fields = _UUID_FK_FIELDS.get(table_name, ())
        next_rows: list = []
        for item in raw_items:
            if not isinstance(item, dict):
                next_rows.append(item)
                continue
            row_copy = dict(item)
            if table_name != "import_entries" and "id" in row_copy and row_copy["id"] is not None:
                row_copy["id"] = map_id(row_copy["id"])
            for fk in fk_fields:
                if fk in row_copy and row_copy[fk] is not None:
                    row_copy[fk] = map_id(row_copy[fk])
            if table_name == "reserves" and isinstance(row_copy.get("category_ids"), list):
                row_copy["category_ids"] = [map_id(cid) for cid in row_copy["category_ids"]]
            if table_name == "schemes" and isinstance(row_copy.get("rules"), list):
                new_rules = []
                for rule in row_copy["rules"]:
                    if isinstance(rule, dict):
                        rc = dict(rule)
                        if isinstance(rc.get("category_ids"), list):
                            rc["category_ids"] = [map_id(cid) for cid in rc["category_ids"]]
                        if rc.get("goal_id"):
                            rc["goal_id"] = map_id(rc["goal_id"])
                        new_rules.append(rc)
                    else:
                        new_rules.append(rule)
                row_copy["rules"] = new_rules
            next_rows.append(row_copy)
        remapped[table_name] = next_rows
    return remapped


def restore_owner_snapshot(
    db: Session,
    owner_id: str,
    blob: bytes,
    passphrase: str,
    confirmation: str,
) -> dict:
    """Atomically replace owner ledger records with a decrypted .samsaku.enc snapshot."""
    if confirmation.strip() != RESTORE_CONFIRMATION_PHRASE:
        raise HTTPException(
            422,
            f'Ketik tepat "{RESTORE_CONFIRMATION_PHRASE}" untuk mengonfirmasi pemulihan buku kas.',
        )

    # Decrypt and validate BEFORE acquiring lock_owner so PBKDF2/gzip never blocks other writers.
    if not _BACKUP_SEMAPHORE.acquire(timeout=BACKUP_LOCK_TIMEOUT_SECONDS):
        raise HTTPException(429, "Proses backup/pemulihan lain sedang berjalan. Coba beberapa detik lagi.")
    try:
        snapshot = _decrypt_and_validate(blob, passphrase)
    finally:
        _BACKUP_SEMAPHORE.release()

    raw_data = snapshot["data"]
    snapshot_owner = str(snapshot.get("owner_id") or "")
    data = _remap_snapshot_uuids(raw_data, owner_id) if snapshot_owner and snapshot_owner != owner_id else raw_data
    _reject_foreign_references(data)
    lock_owner(db, owner_id)
    restored_counts: dict[str, int] = {}

    try:
        # 1. Clear existing owner tables in reverse FK order (breaking self-FKs first).
        db.execute(delete(ImportEntry).where(ImportEntry.owner_id == owner_id))
        db.execute(delete(FileJob).where(FileJob.owner_id == owner_id))
        db.execute(delete(Evidence).where(Evidence.owner_id == owner_id))
        db.execute(delete(AssetValuation).where(AssetValuation.owner_id == owner_id))
        db.execute(delete(RecurringBillLog).where(RecurringBillLog.owner_id == owner_id))
        db.execute(delete(RecurringBill).where(RecurringBill.owner_id == owner_id))
        db.execute(delete(ReserveMovement).where(ReserveMovement.owner_id == owner_id))
        db.execute(delete(Reserve).where(Reserve.owner_id == owner_id))
        db.execute(delete(Split).where(Split.owner_id == owner_id))
        db.execute(delete(Entry).where(Entry.owner_id == owner_id))
        db.execute(update(Transaction).where(Transaction.owner_id == owner_id).values(original_id=None))
        db.execute(delete(Transaction).where(Transaction.owner_id == owner_id))
        db.execute(delete(Allocation).where(Allocation.owner_id == owner_id))
        db.execute(delete(Scheme).where(Scheme.owner_id == owner_id))
        db.execute(delete(Goal).where(Goal.owner_id == owner_id))
        db.execute(delete(BudgetMonth).where(BudgetMonth.owner_id == owner_id))
        db.execute(delete(MonthPlan).where(MonthPlan.owner_id == owner_id))
        db.execute(delete(Budget).where(Budget.owner_id == owner_id))
        db.execute(delete(UserSettings).where(UserSettings.owner_id == owner_id))
        db.execute(delete(Alias).where(Alias.owner_id == owner_id))
        db.execute(delete(Merchant).where(Merchant.owner_id == owner_id))
        db.execute(update(Category).where(Category.owner_id == owner_id).values(parent_id=None))
        db.execute(delete(Category).where(Category.owner_id == owner_id))
        db.execute(delete(Account).where(Account.owner_id == owner_id))
        db.flush()

        # 2. Insert snapshot tables in strict topological FK order.
        for table_name, model in _RESTORE_TABLES:
            raw_items = data.get(table_name)
            if not raw_items:
                restored_counts[table_name] = 0
                continue
            if not isinstance(raw_items, list):
                raise HTTPException(422, f"Daftar data pada tabel {table_name} tidak valid.")
            items_to_insert = raw_items
            if table_name == "categories":
                items_to_insert = _order_self_referential(raw_items, "parent_id")
            elif table_name == "transactions":
                items_to_insert = _order_self_referential(raw_items, "original_id")
            for raw_row in items_to_insert:
                kwargs = _coerce_row(model, raw_row, owner_id)
                db.add(model(**kwargs))
            db.flush()
            restored_counts[table_name] = len(items_to_insert)

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as err:
        db.rollback()
        raise HTTPException(
            422,
            "Snapshot gagal dipulihkan karena relasi atau constraint data tidak konsisten. Data lama tetap utuh.",
        ) from err
    except Exception as err:
        db.rollback()
        raise HTTPException(422, f"Gagal memulihkan snapshot: {err}") from err

    return {
        "restored": True,
        "version": str(snapshot.get("version") or ""),
        "exported_at": snapshot.get("exported_at"),
        "counts": restored_counts,
        "total_records": sum(restored_counts.values()),
    }


def _safe_row(values: list) -> list:
    return [safe_cell(v) if isinstance(v, str) else v for v in values]


def export_owner_workbook_xlsx(db: Session, owner_id: str) -> bytes:
    """Stream complete owner ledger archive to a low-RAM write-only .xlsx workbook (including splits & merchants)."""
    if not _BACKUP_SEMAPHORE.acquire(timeout=BACKUP_LOCK_TIMEOUT_SECONDS):
        raise HTTPException(429, "Proses ekspor lain sedang berjalan. Coba beberapa detik lagi.")
    try:
        today_wib = datetime.now(JAKARTA).date()
        accounts_stats = list_accounts_with_stats(db, owner_id, today_wib)
        acc_names = {a["id"]: a["name"] for a in accounts_stats}
        cats = list(rows(db, Category, owner_id))
        cat_names = {c.id: c.name for c in cats}

        wb = Workbook(write_only=True)

        ws_acc = wb.create_sheet("Dompet")
        ws_acc.append(["Kode", "Nama", "Jenis", "Tanggal Saldo Awal", "Saldo Awal", "Saldo Buku", "Nilai Pasar", "Tercadang"])
        for a in accounts_stats:
            ws_acc.append(
                _safe_row(
                    [
                        a["code"],
                        a["name"],
                        a["kind"],
                        a["opening_date"] or "",
                        a["opening_balance"] if a["opening_balance"] is not None else "",
                        a["balance"] if a["balance"] is not None else "",
                        a["market_value"] if a.get("market_value") is not None else "",
                        a["reserved"] or 0,
                    ]
                )
            )

        ws_cat = wb.create_sheet("Kategori")
        ws_cat.append(["Kode", "Nama", "Jenis", "Induk", "Diarsipkan"])
        for c in cats:
            ws_cat.append(_safe_row([c.code, c.name, c.kind, cat_names.get(c.parent_id, "") if c.parent_id else "", "Ya" if c.archived else "Tidak"]))

        # Batch-load split rows as lightweight tuples (O(1) query, low RAM).
        splits_by_tx: dict[str, list[tuple[str | None, int, str]]] = defaultdict(list)
        for tx_id, cat_id, amt, role in db.execute(
            select(Split.transaction_id, Split.category_id, Split.amount, Split.role).where(
                Split.owner_id == owner_id
            )
        ).all():
            splits_by_tx[tx_id].append((cat_id, int(amt), role))

        ws_tx = wb.create_sheet("Transaksi")
        ws_tx.append(["Tanggal", "Jenis", "Dompet Asal", "Dompet Tujuan", "Kategori", "Nominal", "Biaya Admin", "Keterangan", "Sumber"])
        split_archive_rows: list[list] = []
        tx_stream = db.scalars(
            select(Transaction)
            .where(Transaction.owner_id == owner_id)
            .order_by(Transaction.date.desc(), Transaction.created_at.desc())
            .execution_options(yield_per=500)
        )
        for t in tx_stream:
            tx_splits = [sp for sp in splits_by_tx.get(t.id, []) if sp[2] != "fee"]
            if t.category_id:
                cat_label = cat_names.get(t.category_id, "")
            elif len(tx_splits) > 1:
                cat_label = "; ".join(
                    f"{cat_names.get(cid, 'Belum dikategorikan')} ({abs(amt):,})".replace(",", ".")
                    for cid, amt, _role in tx_splits
                )
            elif len(tx_splits) == 1 and tx_splits[0][0]:
                cat_label = cat_names.get(tx_splits[0][0], "")
            else:
                cat_label = ""

            ws_tx.append(
                _safe_row(
                    [
                        t.date.isoformat(),
                        t.kind,
                        acc_names.get(t.account_id, ""),
                        acc_names.get(t.to_account_id, "") if t.to_account_id else "",
                        cat_label,
                        int(t.amount),
                        int(t.fee),
                        t.description or "",
                        t.source,
                    ]
                )
            )
            if len(tx_splits) > 1:
                for cid, amt, role in tx_splits:
                    split_archive_rows.append(
                        [
                            t.id,
                            t.date.isoformat(),
                            t.description or "",
                            cat_names.get(cid, "Belum dikategorikan") if cid else "Belum dikategorikan",
                            amt,
                            role,
                        ]
                    )

        ws_bud = wb.create_sheet("Anggaran")
        ws_bud.append(["Kategori", "Batas Bulanan"])
        for b in rows(db, Budget, owner_id):
            ws_bud.append(_safe_row([cat_names.get(b.category_id, ""), int(b.amount)]))

        ws_bill = wb.create_sheet("Tagihan_Rutin")
        ws_bill.append(["Nama", "Jenis", "Nominal", "Frekuensi", "Jatuh Tempo Berikutnya", "Dompet", "Kategori", "Terbayar", "Total Tenor", "Auto-Post", "Aktif"])
        for rb in rows(db, RecurringBill, owner_id):
            ws_bill.append(
                _safe_row(
                    [
                        rb.name,
                        rb.kind,
                        int(rb.amount),
                        rb.frequency,
                        rb.next_due_date.isoformat(),
                        acc_names.get(rb.account_id, "") if rb.account_id else "",
                        cat_names.get(rb.category_id, "") if rb.category_id else "",
                        int(rb.paid_installments),
                        int(rb.total_installments) if rb.total_installments is not None else "",
                        "Ya" if rb.auto_post else "Tidak",
                        "Ya" if rb.active else "Tidak",
                    ]
                )
            )

        ws_goal = wb.create_sheet("Target_Tabungan")
        ws_goal.append(["Nama", "Target Nominal", "Tanggal Target"])
        for g in rows(db, Goal, owner_id):
            ws_goal.append(_safe_row([g.name, int(g.target), g.target_date.isoformat() if g.target_date else ""]))

        ws_val = wb.create_sheet("Valuasi_Aset")
        ws_val.append(["Tanggal", "Akun Aset", "Nilai Pasar", "Catatan"])
        vals = list(
            db.scalars(
                select(AssetValuation)
                .where(AssetValuation.owner_id == owner_id)
                .order_by(AssetValuation.valued_at.desc(), AssetValuation.created_at.desc())
            ).all()
        )
        for v in vals:
            ws_val.append(_safe_row([v.valued_at.isoformat(), acc_names.get(v.account_id, ""), int(v.market_value), v.note or ""]))

        ws_splits = wb.create_sheet("Rincian_Split")
        ws_splits.append(["ID Transaksi", "Tanggal", "Keterangan", "Kategori", "Nominal", "Peran"])
        for row_vals in split_archive_rows:
            ws_splits.append(_safe_row(row_vals))

        ws_merch = wb.create_sheet("Kamus_Merchant")
        ws_merch.append(["Kode", "Nama Merchant", "Kategori Default", "Alias"])
        aliases_by_m: dict[str, list[str]] = defaultdict(list)
        for al in rows(db, Alias, owner_id):
            aliases_by_m[al.merchant_id].append(al.name)
        for m in rows(db, Merchant, owner_id):
            ws_merch.append(
                _safe_row(
                    [
                        m.code,
                        m.name,
                        cat_names.get(m.default_category_id, "") if m.default_category_id else "",
                        ", ".join(sorted(aliases_by_m.get(m.id, []))),
                    ]
                )
            )

        buf = BytesIO()
        wb.save(buf)
        return buf.getvalue()
    finally:
        _BACKUP_SEMAPHORE.release()
